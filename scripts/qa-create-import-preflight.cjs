// Disposable localhost: large source parsing never publishes stale questions.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone:'09379'+tag,fullName:'QA Create Import Preflight',password:'QA-Worker-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id,p=await ctx.newPage();
  await p.addInitScript(()=>{
    const Native=window.Worker;window.qaParse={created:0,terminated:0,hold:true,held:0,fail:false};
    window.Worker=class extends Native{
      constructor(url,options){super(url,options);this.qa=options?.name==='zenox-question-parser';if(this.qa)window.qaParse.created++;}
      postMessage(...args){if(this.qa&&window.qaParse.hold){window.qaParse.held++;return;}if(this.qa&&window.qaParse.fail){queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{kind:'failure'}})));return;}return super.postMessage(...args);}
      terminate(){if(this.qa)window.qaParse.terminated++;return super.terminate();}
    };
  });
  let alerts=[];p.on('dialog',async d=>{if(d.type()==='alert')alerts.push(d.message());await d.accept();});
  await p.goto(base+'/teacher/create');await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
  const source=p.getByLabel('Văn bản nguồn của đề thi'),upload=p.getByRole('button',{name:'Kéo thả file (PDF / Word)'});
  const small='Câu 1: QA prior\nA. No\n*B. Yes',large='Câu 1: QA imported\n*A. Yes\nB. No\nLời giải: '+'test text '.repeat(7000);
  const file={name:'qa-preflight.txt',mimeType:'text/plain',buffer:Buffer.from(large)};
  await source.fill(small);await upload.click();await p.locator('input[type=file][accept*=\".docx\"]').setInputFiles(file);
  await p.waitForFunction(()=>window.qaParse.held===1);
  await p.getByRole('button',{name:'Hủy đọc tệp · Giữ bản nháp'}).click();await source.waitFor();assert.equal(await source.inputValue(),small);
  assert.deepEqual(await p.evaluate(()=>[window.qaParse.created,window.qaParse.terminated]),[1,1]);
  await p.evaluate(()=>{window.qaParse.hold=false;window.qaParse.fail=true;});
  await upload.click();await p.locator('input[type=file][accept*=\".docx\"]').setInputFiles(file);
  await p.waitForFunction(()=>window.qaParse.terminated===2);
  await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();assert.equal(await source.inputValue(),small);assert.equal(alerts.length,1);
  await p.evaluate(()=>window.qaParse.fail=false);
  await upload.click();await p.locator('input[type=file][accept*=\".docx\"]').setInputFiles(file);
  await source.waitFor();assert.equal(await source.inputValue(),large);
  await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).waitFor();assert.equal(await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).innerText(),'A');
  // A successful preflight receipt must be reused, not start a second parse.
  await p.waitForTimeout(400);assert.deepEqual(await p.evaluate(()=>[window.qaParse.created,window.qaParse.terminated]),[3,3]);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  console.log('PASS',viewport,'creation file preflight cancellation and failure preserve exact old source; successful worker receipt reused without duplicate parse, no save');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
