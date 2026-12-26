// Production localhost only: document limits, safe synthetic teacher and tiny fixtures.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
function pdfFixture(){
  const stream='BT /F1 12 Tf 20 110 Td (Question 1: QA PDF worker?) Tj 0 -20 Td (*A. Yes) Tj 0 -20 Td (B. No) Tj ET';
  const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream'];
  let out='%PDF-1.4\n',offsets=[0];
  for(let i=0;i<objs.length;i++){offsets.push(Buffer.byteLength(out));out+=(i+1)+' 0 obj\n'+objs[i]+'\nendobj\n';}
  const xref=Buffer.byteLength(out);out+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return Buffer.from(out);
}
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 const valid={name:'qa-pdf-worker.pdf',mimeType:'application/pdf',buffer:pdfFixture()};
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09768'+tag;
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA PDF Worker Teacher',password:'QA-Worker-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id;
  const p=await ctx.newPage();let fallbacks=0,alerts=[];
  p.on('console',m=>console.log('QA browser console',m.type(),m.text().slice(0,500)));
  p.on('pageerror',e=>console.log('QA pageerror',e.message.slice(0,500)));
  p.on('requestfailed',r=>console.log('QA failed request',r.url(),r.failure()?.errorText));
  p.on('dialog',async d=>{if(d.type()==='alert')alerts.push(d.message());await d.accept();});
  p.on('request',r=>{if(r.url().includes('/api/parser/')&&r.method()==='POST')fallbacks++;});
  await p.addInitScript(()=>{
    const Native=window.Worker;
    window.qaPdfWorker={created:0,terminated:0,hold:false,held:0};
    window.Worker=class extends Native{
      constructor(url,options){super(url,options);this.qaWord=options?.name==='zenox-pdf-import';if(this.qaWord)window.qaPdfWorker.created++;}
      postMessage(...args){if(this.qaWord&&window.qaPdfWorker.hold){window.qaPdfWorker.held++;return;}return super.postMessage(...args);}
      terminate(){if(this.qaWord)window.qaPdfWorker.terminated++;return super.terminate();}
    };
  });
  await p.goto(base+'/teacher/create');
  const file=p.locator('input[type=file]'),source=p.getByLabel('Văn bản nguồn của đề thi'),upload=p.getByRole('button',{name:'Kéo thả file (PDF / Word)'});
  await file.setInputFiles(valid);await source.waitFor();
  assert.ok((await source.inputValue()).includes('QA PDF worker'));
  assert.deepEqual(await p.evaluate(()=>[window.qaPdfWorker.created,window.qaPdfWorker.terminated]),[1,1]);
  const retained=await source.inputValue();
  await upload.click();await p.evaluate(()=>window.qaPdfWorker.hold=true);
  await file.setInputFiles(valid);
  await p.waitForFunction(()=>window.qaPdfWorker.held===1);
  await p.getByRole('button',{name:'Hủy đọc tệp · Giữ bản nháp'}).click();
  assert.deepEqual(await p.evaluate(()=>[window.qaPdfWorker.created,window.qaPdfWorker.terminated]),[2,2]);
  assert.equal(await source.inputValue(),retained);
  await p.evaluate(()=>window.qaPdfWorker.hold=false);
  await upload.click();await file.setInputFiles(valid);await source.waitFor();
  assert.deepEqual(await p.evaluate(()=>[window.qaPdfWorker.created,window.qaPdfWorker.terminated]),[3,3]);
  assert.equal(await source.inputValue(),retained);assert.equal(alerts.length,0);assert.equal(fallbacks,0);
  await p.reload();await source.waitFor();assert.equal(await source.inputValue(),retained);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  // Existing-paper import also uses the same single-use worker and never saves automatically.
  const id='qa-pdf-worker-'+tag,q={id:1,type:'multiple_choice',score:10,content:'QA existing',rawText:'QA existing',options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'};
  r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[q]}}});assert.equal(r.status(),200,await r.text());
  const original=await prisma.exam.findUnique({where:{id}});
  await p.goto(base+'/teacher/edit/'+id);
  await p.getByTitle('Nạp lại hoặc bổ sung câu hỏi từ file Word, PDF hoặc TXT').click();
  const dlg=p.getByRole('dialog',{name:'Nạp câu hỏi từ tệp'});
  await dlg.locator('input[type=file]').setInputFiles(valid);
  await dlg.getByRole('button',{name:'Nạp 1 câu hỏi vào đề',exact:true}).waitFor();
  assert.deepEqual(await p.evaluate(()=>[window.qaPdfWorker.created,window.qaPdfWorker.terminated]),[1,1]);
  await dlg.getByRole('button',{name:'Nạp 1 câu hỏi vào đề',exact:true}).click();await dlg.waitFor({state:'hidden'});
  assert.deepEqual(await prisma.exam.findUnique({where:{id}}),original);
  console.log('PASS',viewport,'real dedicated PDF worker created and terminated on success/cancel, next import and draft reload, edit appends without server save; no fallback');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
