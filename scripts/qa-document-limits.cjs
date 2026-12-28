// Production localhost only: document limits, safe synthetic teacher and tiny fixtures.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const JSZip=require('jszip');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
function pdfFixture(){
  const stream='BT /F1 12 Tf 20 110 Td (QA parser PDF fallback) Tj ET';
  const objs=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream',
  ];
  let out='%PDF-1.4\n',offsets=[0];
  for(let i=0;i<objs.length;i++){offsets.push(Buffer.byteLength(out));out+=(i+1)+' 0 obj\n'+objs[i]+'\nendobj\n';}
  const xref=Buffer.byteLength(out);out+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return Buffer.from(out);
}
async function wordFixture(){
  const zip=new JSZip();
  zip.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml','<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Câu 1: QA parser DOCX fallback?</w:t></w:r></w:p><w:p><w:r><w:t>*A. Đúng</w:t></w:r></w:p><w:p><w:r><w:t>B. Sai</w:t></w:r></w:p></w:body></w:document>');
  return zip.generateAsync({type:'nodebuffer'});
}

function manyPagesPdf(){
  const count=301, kids=Array.from({length:count},(_,i)=>(i+3)+' 0 R').join(' ');
  const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids ['+kids+'] /Count '+count+' >>',
    ...Array.from({length:count},()=> '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] >>')];
  let out='%PDF-1.4\n',offsets=[0];
  for(let i=0;i<objs.length;i++){offsets.push(Buffer.byteLength(out));out+=(i+1)+' 0 obj\n'+objs[i]+'\nendobj\n';}
  const xref=Buffer.byteLength(out);out+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return Buffer.from(out);
}
async function declaredOversize(){
  const original=await wordFixture(),zip=await JSZip.loadAsync(original);
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
  let p=bytes.readUInt32LE(bytes.length-22+16);
  while(bytes.readUInt32LE(p)===0x02014b50){
    if(bytes.subarray(p+46,p+46+bytes.readUInt16LE(p+28)).toString()==='word/document.xml'){
      // Only the header claim is large; fixture itself is tiny and harmless.
      bytes.writeUInt32LE(4*1024*1024+1,p+24);
      bytes.writeUInt32LE(4*1024*1024+1,bytes.readUInt32LE(p+42)+22);
      return bytes;
    }
    p+=46+bytes.readUInt16LE(p+28)+bytes.readUInt16LE(p+30)+bytes.readUInt16LE(p+32);
  }
  throw Error('Fixture central entry missing');
}
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const valid={name:'valid.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await wordFixture()};
 const invalid=[['docx',{...valid,name:'too-large.docx',buffer:await declaredOversize()},'giải nén'],
 ['pdf',{name:'too-many.pdf',mimeType:'application/pdf',buffer:manyPagesPdf()},'300 trang']];
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09765'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Document Teacher',password:'QA-Document-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id;
  for(const [kind,file,message] of invalid){
    r=await teacher.request.post(base+'/api/parser/'+kind,{headers:{'x-zenox-expected-user':actor},multipart:{file}});
    assert.equal(r.status(),413,await r.text());assert.equal(r.headers()['cache-control'],'private, no-store');assert.ok((await r.json()).error.includes(message));
  }
  const p=await teacher.newPage();
  let alerts=[],fallbacks=0;
  p.on('dialog',async d=>{if(d.type()==='alert')alerts.push(d.message());await d.accept();});
  p.on('request',r=>{if(r.url().includes('/api/parser/')&&r.method()==='POST')fallbacks++;});
  await p.goto(base+'/teacher/create');
  const source=p.getByLabel('Văn bản nguồn của đề thi'),fileInput=p.locator('input[type=file][accept*=\".docx\"]');
  // A genuine local Word import works before and after failed reads.
  await fileInput.setInputFiles(valid);await source.waitFor();
  assert.ok((await source.inputValue()).includes('QA parser DOCX fallback'));
  const retained=await source.inputValue();
  for(const [kind,file,message] of [...invalid,['txt',{name:'too-large.txt',mimeType:'text/plain',buffer:Buffer.alloc(8*1024*1024+1,65)},'8 triệu ký tự']]){
    await p.getByRole('button',{name:'Kéo thả file (PDF / Word)'}).click();
    const before=alerts.length;await fileInput.setInputFiles(file);
    await p.waitForFunction(()=>!document.querySelector('input[type=file][accept*=\".docx\"]')?.disabled);
    for(let i=0;i<100&&alerts.length===before;i++)await p.waitForTimeout(100);
    assert.equal(alerts.length,before+1);assert.ok(alerts.at(-1).includes(message),alerts.at(-1));
    await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
    assert.equal(await source.inputValue(),retained);
  }
  assert.equal(fallbacks,0,'policy failures must not upload');
  await p.reload();await source.waitFor();assert.equal(await source.inputValue(),retained);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  console.log('PASS',viewport,'DOCX declared expansion, PDF page and TXT text limits, real local Word, no fallback, preserved source and no exam writes');
  await teacher.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
