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
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone:'09378'+tag,fullName:'QA Edit Source Worker',password:'QA-Worker-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id,p=await ctx.newPage();
  await p.addInitScript(()=>{
    const Native=window.Worker;window.qaParse={created:0,terminated:0,hold:true,held:0,fail:false};
    window.Worker=class extends Native{
      constructor(url,options){super(url,options);this.qa=options?.name==='zenox-question-parser';if(this.qa)window.qaParse.created++;}
      postMessage(...args){if(this.qa&&window.qaParse.hold){window.qaParse.held++;return;}if(this.qa&&window.qaParse.fail){queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{kind:'failure'}})));return;}return super.postMessage(...args);}
      terminate(){if(this.qa)window.qaParse.terminated++;return super.terminate();}
    };
  });
  const id='qa-edit-source-worker-'+tag,q={id:1,type:'multiple_choice',score:10,content:'QA existing',rawText:'QA existing',options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'};
  r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[q]}}});assert.equal(r.status(),200,await r.text());
  const original=await prisma.exam.findUnique({where:{id}});
  await p.goto(base+'/teacher/edit/'+id);
  await p.getByTitle('Nạp lại hoặc bổ sung câu hỏi từ file Word, PDF hoặc TXT').click();
  const dlg=p.getByRole('dialog',{name:'Nạp câu hỏi từ tệp'});
  await dlg.getByRole('button',{name:'Dán nội dung trực tiếp'}).click();
  const source=dlg.locator('textarea'),apply=dlg.getByRole('button',{name:/^Nạp(?: [0-9]+ câu hỏi)? vào đề$/});
  const small='Câu 1: QA small\nA. No\n*B. Yes',large='Câu 1: QA large\n*A. Yes\nB. No\nLời giải: '+'test text '.repeat(7000);
  await source.fill(small);assert.equal(await apply.isEnabled(),true);
  await source.fill(large);await p.waitForFunction(()=>window.qaParse.held===1);assert.equal(await apply.isDisabled(),true);
  await dlg.getByRole('button',{name:'Hủy phân tích'}).click();assert.equal(await source.inputValue(),large);assert.equal(await apply.isDisabled(),true);
  await p.waitForFunction(()=>window.qaParse.terminated===1);
  await source.fill(small);assert.equal(await apply.isEnabled(),true);
  await p.evaluate(()=>{window.qaParse.hold=false;window.qaParse.fail=true;});
  await source.fill(large);await dlg.getByRole('button',{name:'Phân tích lại nội dung'}).waitFor();assert.equal(await apply.isDisabled(),true);assert.equal(await source.inputValue(),large);
  await p.evaluate(()=>window.qaParse.fail=false);
  await dlg.getByRole('button',{name:'Phân tích lại nội dung'}).click();
  await dlg.getByText('Nhận diện thành công: 1 câu hỏi',{exact:true}).waitFor();
  assert.equal(await apply.isEnabled(),true);assert.deepEqual(await p.evaluate(()=>[window.qaParse.created,window.qaParse.terminated]),[3,3]);
  await apply.click();await dlg.waitFor({state:'hidden'});
  assert.deepEqual(await prisma.exam.findUnique({where:{id}}),original);
  assert.equal(await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).last().innerText(),'A');
  console.log('PASS',viewport,'large pasted source blocks append while pending/cancelled/failed; retry confirms current worker result and appends without server save');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
