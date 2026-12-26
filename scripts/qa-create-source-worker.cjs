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
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone:'09377'+tag,fullName:'QA Create Source Worker',password:'QA-Worker-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id,p=await ctx.newPage();
  await p.addInitScript(()=>{
    const Native=window.Worker;window.qaParse={created:0,terminated:0,hold:true,held:0,fail:false};
    window.Worker=class extends Native{
      constructor(url,options){super(url,options);this.qa=options?.name==='zenox-question-parser';if(this.qa)window.qaParse.created++;}
      postMessage(...args){if(this.qa&&window.qaParse.hold){window.qaParse.held++;return;}if(this.qa&&window.qaParse.fail){queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{kind:'failure'}})));return;}return super.postMessage(...args);}
      terminate(){if(this.qa)window.qaParse.terminated++;return super.terminate();}
    };
  });
  await p.goto(base+'/teacher/create');
  await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
  const source=p.getByLabel('Văn bản nguồn của đề thi'),save=p.getByRole('button',{name:'Xuất bản đề',exact:true});
  const small='Câu 1: QA small\nA. No\n*B. Yes',large='Câu 1: QA large\n*A. Yes\nB. No\nLời giải: '+'test text '.repeat(7000);
  await source.fill(small);await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).waitFor();
  await source.fill(large);await p.waitForFunction(()=>window.qaParse.held===1);assert.equal(await save.isDisabled(),true);
  await p.getByText(/Đang phân tích câu hỏi trong tiến trình riêng/).waitFor();
  await source.fill(small);assert.equal(await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).innerText(),'B');
  await p.waitForFunction(()=>window.qaParse.terminated===1);
  await p.evaluate(()=>{window.qaParse.hold=false;window.qaParse.fail=true;});
  await source.fill(large);await p.getByRole('button',{name:'Phân tích lại nội dung'}).waitFor();assert.equal(await save.isDisabled(),true);
  assert.equal(await source.inputValue(),large);assert.equal(await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).count(),0);
  await p.evaluate(()=>window.qaParse.fail=false);
  await p.getByRole('button',{name:'Phân tích lại nội dung'}).click();
  await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).waitFor();
  assert.equal(await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).innerText(),'A');
  assert.deepEqual(await p.evaluate(()=>[window.qaParse.created,window.qaParse.terminated]),[3,3]);
  assert.equal(await source.inputValue(),large);assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  await source.fill(small);await p.reload();await source.waitFor();assert.equal(await source.inputValue(),small);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'large source parse worker held then cancelled by new source; failed parse disables publication, retry restores exact correct options, no save');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
