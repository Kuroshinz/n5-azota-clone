// Production localhost only: document limits, safe synthetic teacher and tiny fixtures.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const JSZip=require('jszip');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
async function wordFixture(){
  const zip=new JSZip();
  zip.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml','<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Câu 1: QA parser DOCX fallback?</w:t></w:r></w:p><w:p><w:r><w:t>*A. Đúng</w:t></w:r></w:p><w:p><w:r><w:t>B. Sai</w:t></w:r></w:p></w:body></w:document>');
  return zip.generateAsync({type:'nodebuffer'});
}


(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const valid={name:'qa-word-worker.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await wordFixture()};
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09767'+tag;
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Worker Teacher',password:'QA-Worker-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id;
  const p=await ctx.newPage();let fallbacks=0,alerts=[];
  p.on('dialog',async d=>{if(d.type()==='alert')alerts.push(d.message());await d.accept();});
  p.on('request',r=>{if(r.url().includes('/api/parser/')&&r.method()==='POST')fallbacks++;});
  await p.addInitScript(()=>{
    const Native=window.Worker;
    window.qaDocxWorker={created:0,terminated:0,hold:false,held:0};
    window.Worker=class extends Native{
      constructor(url,options){super(url,options);this.qaWord=options?.name==='zenox-docx-import';if(this.qaWord)window.qaDocxWorker.created++;}
      postMessage(...args){if(this.qaWord&&window.qaDocxWorker.hold){window.qaDocxWorker.held++;return;}return super.postMessage(...args);}
      terminate(){if(this.qaWord)window.qaDocxWorker.terminated++;return super.terminate();}
    };
  });
  await p.goto(base+'/teacher/create');
  const file=p.locator('input[type=file][accept*=\".docx\"]'),source=p.getByLabel('Văn bản nguồn của đề thi'),upload=p.getByRole('button',{name:'Kéo thả file (PDF / Word)'});
  await file.setInputFiles(valid);await source.waitFor();
  assert.ok((await source.inputValue()).includes('QA parser DOCX fallback'));
  assert.deepEqual(await p.evaluate(()=>[window.qaDocxWorker.created,window.qaDocxWorker.terminated]),[1,1]);
  const retained=await source.inputValue();
  await upload.click();await p.evaluate(()=>window.qaDocxWorker.hold=true);
  await file.setInputFiles(valid);
  await p.waitForFunction(()=>window.qaDocxWorker.held===1);
  await p.getByRole('button',{name:'Hủy đọc tệp · Giữ bản nháp'}).click();
  assert.deepEqual(await p.evaluate(()=>[window.qaDocxWorker.created,window.qaDocxWorker.terminated]),[2,2]);
  assert.equal(await source.inputValue(),retained);
  await p.evaluate(()=>window.qaDocxWorker.hold=false);
  await upload.click();await file.setInputFiles(valid);await source.waitFor();
  assert.deepEqual(await p.evaluate(()=>[window.qaDocxWorker.created,window.qaDocxWorker.terminated]),[3,3]);
  assert.equal(await source.inputValue(),retained);assert.equal(alerts.length,0);assert.equal(fallbacks,0);
  await p.reload();await source.waitFor();assert.equal(await source.inputValue(),retained);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  // Existing-paper import also uses the same single-use worker and never saves automatically.
  const id='qa-word-worker-'+tag,q={id:1,type:'multiple_choice',score:10,content:'QA existing',rawText:'QA existing',options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'};
  r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[q]}}});assert.equal(r.status(),200,await r.text());
  const original=await prisma.exam.findUnique({where:{id}});
  await p.goto(base+'/teacher/edit/'+id);
  await p.getByTitle('Nạp lại hoặc bổ sung câu hỏi từ file Word, PDF hoặc TXT').click();
  const dlg=p.getByRole('dialog',{name:'Nạp câu hỏi từ tệp'});
  await dlg.locator('input[type=file][accept*=\".docx\"]').setInputFiles(valid);
  await dlg.getByRole('button',{name:'Nạp 1 câu hỏi vào đề',exact:true}).waitFor();
  assert.deepEqual(await p.evaluate(()=>[window.qaDocxWorker.created,window.qaDocxWorker.terminated]),[1,1]);
  await dlg.getByRole('button',{name:'Nạp 1 câu hỏi vào đề',exact:true}).click();await dlg.waitFor({state:'hidden'});
  assert.deepEqual(await prisma.exam.findUnique({where:{id}}),original);
  console.log('PASS',viewport,'real dedicated Word worker created and terminated on success/cancel, next import and draft reload, edit appends without server save; no fallback');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
