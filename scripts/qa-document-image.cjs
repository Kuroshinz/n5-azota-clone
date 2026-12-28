// Real localhost only: tiny synthetic PNG, constructed Word package, bounded fallback.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict'),JSZip=require('jszip'),zlib=require('node:zlib');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
function crc32(data){let crc=0xffffffff;for(const b of data){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^(crc&1?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function chunk(name,data){const type=Buffer.from(name);const size=Buffer.alloc(4);size.writeUInt32BE(data.length);const crc=Buffer.alloc(4);crc.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([size,type,data,crc]);}
function png(padding=0){
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1,0);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;
  // The custom ancillary chunk is ignored by PNG decoders. Place a
  // chemistry-like base64 token at a 3-byte boundary, to exercise preservation.
  const privateBytes=Buffer.concat([Buffer.alloc(1),Buffer.from('AAAA/H2O/AAAAAAA','base64'),Buffer.alloc(padding)]);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('zeNo',privateBytes),chunk('IDAT',zlib.deflateSync(Buffer.from([0,20,80,160]))),chunk('IEND',Buffer.alloc(0))]);
}
async function word(image){
 const zip=new JSZip();
 zip.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
 zip.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
 zip.file('word/_rels/document.xml.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image.png"/></Relationships>');
 zip.file('word/media/image.png',image);
 zip.file('word/document.xml','<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body><w:p><w:r><w:t>Câu 1: QA H2O</w:t></w:r></w:p><w:p><w:r><w:drawing><wp:inline><wp:extent cx="9525" cy="9525"/><wp:docPr id="1" name="QA figure"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="image.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImage"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr/></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:p><w:r><w:t>*A. Đúng</w:t></w:r></w:p><w:p><w:r><w:t>B. Sai</w:t></w:r></w:p></w:body></w:document>');
 return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const image=png(),dataUrl='data:image/png;base64,'+image.toString('base64');
 assert.ok(dataUrl.includes('/H2O/'),'fixture must exercise image token');
 const docx={name:'qa-image.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await word(image)};
 const large={...docx,name:'qa-large-image.docx',buffer:await word(png(3400000))};
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09766'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Image Teacher',password:'QA-Image-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id;
  r=await teacher.request.post(base+'/api/parser/docx',{headers:{'x-zenox-expected-user':actor},multipart:{file:docx}});
  assert.equal(r.status(),200,await r.text());assert.ok((await r.json()).text.includes(dataUrl));
  r=await teacher.request.post(base+'/api/parser/docx',{headers:{'x-zenox-expected-user':actor},multipart:{file:large}});
  assert.equal(r.status(),413,await r.text());assert.equal(r.headers()['cache-control'],'private, no-store');assert.ok((await r.json()).error.includes('Kết quả phân tích'));
  const p=await teacher.newPage();p.on('dialog',d=>d.accept());
  await p.goto(base+'/teacher/create');
  await p.locator('input[type=file][accept*=\".docx\"]').setInputFiles(docx);
  const source=p.getByLabel('Văn bản nguồn của đề thi');await source.waitFor();assert.ok((await source.inputValue()).includes(dataUrl));
  await p.getByRole('button',{name:'Xem trước bài thi',exact:true}).click();
  await p.waitForFunction(url=>[...document.querySelectorAll('img')].some(img=>img.getAttribute('src')===url&&img.naturalWidth===1),dataUrl);
  await p.reload();await source.waitFor();assert.ok((await source.inputValue()).includes(dataUrl));
  // Manual image selection is separate from document import, and renders the exact bytes.
  await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
  const add=p.getByRole('button',{name:'Thêm ảnh vào câu hỏi',exact:true});
  await add.waitFor();const manual=png(8),manualUrl='data:image/png;base64,'+manual.toString('base64');
  const chooser=p.waitForEvent('filechooser');await add.click();await (await chooser).setFiles({name:'manual.png',mimeType:'image/png',buffer:manual});
  await p.getByText('Đã chèn ảnh.',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Xem trước bài thi',exact:true}).click();
  await p.waitForFunction(url=>[...document.querySelectorAll('img')].some(img=>img.getAttribute('src')===url&&img.naturalWidth===1),manualUrl);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  console.log('PASS',viewport,'real DOCX image exact bytes, visible PNG, draft reload, bounded response rejected with no-store');
  await teacher.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
