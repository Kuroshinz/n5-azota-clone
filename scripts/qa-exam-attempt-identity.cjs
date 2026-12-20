// Disposable localhost, real API and synthetic users only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');
assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const student=await browser.newContext({viewport,serviceWorkers:'block'}),teacher=await browser.newContext({viewport,serviceWorkers:'block'}),other=await browser.newContext({viewport,serviceWorkers:'block'});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-identity-'+tag,password='FakeLocal-12345';
   const aPhone='09686'+tag,bPhone='09687'+tag;
   async function register(ctx,phone,fullName){
    const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password}});assert.equal(r.status(),200,await r.text());return (await r.json()).user;
   }
   async function login(phone){
    const r=await student.request.post(base+'/api/auth/login',{data:{identifier:phone,password}});assert.equal(r.status(),200,await r.text());
   }
   const a=await register(student,aPhone,'QA Candidate A');
   await register(other,bPhone,'QA Candidate B');await register(teacher,'09688'+tag,'QA Identity Teacher');
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'Identity QA?',score:10,options:[{key:'A',content:'Answer A'},{key:'B',content:'Answer B'}],correctAnswer:'A'}]};
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const p=await student.newPage();
   let release,observed;
   const called=new Promise(resolve=>{observed=resolve;});
   const hold=new Promise(resolve=>{release=resolve;});
   await p.route('**/api/auth/me',async route=>{observed();const response=await route.fetch();await hold;await route.fulfill({response});});
   await p.goto(base+'/exam/'+id);
   await Promise.race([called,new Promise((_,reject)=>setTimeout(()=>reject(Error('auth/me was not intercepted')),10000))]);
   const loading=p.getByRole('status').filter({hasText:'Đang tải đề thi…'});
   await loading.waitFor();assert.equal(await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).count(),0);
   release();await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).waitFor();
   // The UI still knows A, but the browser cookie has become B. Do not create a
   // lease for B or write a draft under A's identity.
   await login(bPhone);
   const startWait=()=>p.waitForResponse(res=>res.url().endsWith('/attempt')&&res.request().method()==='POST');
   let pending=startWait();await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   r=await pending;assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'ATTEMPT_IDENTITY_CHANGED');assert.equal(r.request().postDataJSON().expectedUserId,a.id);
   await p.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();
   assert.equal(await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).length),0);
   await login(aPhone);
   pending=startWait();await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());const attemptId=r.request().postDataJSON().attemptId;
   await p.getByText('Answer A',{exact:true}).click();
   await login(bPhone);
   await p.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const submitWait=()=>p.waitForResponse(res=>res.url().endsWith('/api/submissions')&&res.request().method()==='POST');
   pending=submitWait();await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   r=await pending;assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'ATTEMPT_IDENTITY_CHANGED');
   await p.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();
   const submitted=r.request().postDataJSON();assert.equal(submitted.expectedUserId,a.id);assert.equal(submitted.attemptId,attemptId);assert.deepEqual(submitted.answers,{1:'A'});
   assert.equal(await prisma.submission.count({where:{examId:id}}),0);
   const draft=await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
   assert.equal(draft.attemptId,attemptId);assert.deepEqual(draft.answers,{1:'A'});
   await login(aPhone);
   pending=submitWait();await p.getByRole('button',{name:'Thử nộp lại'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().attemptId,attemptId);
   await p.waitForURL('**/result/**');
   const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].userId,a.id);assert.equal(rows[0].score,10);
   console.log('PASS',viewport,'auth loading gate, stale start/submit denied, original draft and candidate restored, exactly one official grade');
   await student.close();await teacher.close();await other.close();
  }
 }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1;});
