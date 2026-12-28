// Production localhost only: real PDF and DOCX, synthetic teacher and bounded multipart.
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
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const pdf={name:'qa-server-fixture.pdf',mimeType:'application/pdf',buffer:pdfFixture()},docx={name:'qa-server-fixture.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await wordFixture()};
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext(),tag=String(viewport.width).padStart(5,'0'),phone='09763'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Parser Teacher',password:'QA-Parser-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id;
  for(const [kind,file] of [['pdf',pdf],['docx',docx]]){
    const endpoint=base+'/api/parser/'+kind;
    r=await guest.request.post(endpoint,{multipart:{file}});assert.equal(r.status(),401,await r.text());
    r=await guest.request.post(endpoint,{headers:{authorization:'Bearer invalid-fixture'},multipart:{file}});assert.equal(r.status(),401,await r.text());
    r=await teacher.request.post(endpoint,{headers:{'x-zenox-expected-user':'wrong-actor'},multipart:{file}});assert.equal(r.status(),409,await r.text());
    r=await teacher.request.post(endpoint,{headers:{'x-zenox-expected-user':actor},multipart:{file:{...file,buffer:Buffer.from('invalid signature')}}});assert.equal(r.status(),400,await r.text());
    r=await teacher.request.post(endpoint,{headers:{'x-zenox-expected-user':actor},multipart:{file:{...file,buffer:Buffer.alloc(Math.floor(4.2*1024*1024)+1)}}});assert.equal(r.status(),413,await r.text());
  }
  const p=await teacher.newPage();p.on('dialog',d=>d.accept());
  await p.addInitScript(()=>{
    const read=File.prototype.arrayBuffer;
    File.prototype.arrayBuffer=function(){if(this.name.startsWith('qa-server-'))return Promise.reject(new Error('QA client unavailable'));return read.call(this);};
  });
  await p.goto(base+'/teacher/create');
  const source=p.getByLabel('Văn bản nguồn của đề thi'),fileInput=p.locator('input[type=file][accept*=\".docx\"]');
  for(const [kind,file,expected] of [['pdf',pdf,'QA parser PDF fallback'],['docx',docx,'QA parser DOCX fallback']]){
    if(kind==='docx') await p.getByRole('button',{name:'Kéo thả file (PDF / Word)'}).click();
    const pending=p.waitForResponse(r=>r.url().endsWith('/api/parser/'+kind)&&r.request().method()==='POST');
    await fileInput.setInputFiles(file);r=await pending;
    assert.equal(r.request().headers()['x-zenox-expected-user'],actor);assert.equal(r.status(),200,await r.text());assert.equal(r.headers()['cache-control'],'private, no-store');
    const body=await r.json();assert.ok(body.text.includes(expected),body.text);
    await source.waitFor();assert.ok((await source.inputValue()).includes(expected));
  }
  await p.reload();await source.waitFor();assert.ok((await source.inputValue()).includes('QA parser DOCX fallback'));
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  console.log('PASS',viewport,'anonymous, invalid session, wrong actor, wrong signature and oversized upload rejected; real PDF/DOCX fallback uses bound actor, no-store, source preserved across reload');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
