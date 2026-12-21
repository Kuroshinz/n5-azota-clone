// Actual production localhost app + disposable PostgreSQL. Synthetic identities exclusively.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const bcrypt=require('bcryptjs');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
const oldPassword='FakeLocal-12345',newPassword='NewFakeLocal-67890';
async function duringReset(actorId,action){
 const passwordHash=await bcrypt.hash(newPassword,12);
 let ready,release;const locked=new Promise(r=>{ready=r}),hold=new Promise(r=>{release=r});
 const writing=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actorId},data:{passwordHash}});ready();await hold;},{timeout:15000});
 await locked;
 try{
  await action();
  let blocked=false;
  for(let i=0;i<55;i++){
   const [entry]=await prisma.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FROM users%FOR SHARE%'`;
   if(entry.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
  }
  assert.ok(blocked,'request did not wait for credential lock');
 }finally{release()}
 await writing;
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const student=await browser.newContext({viewport,serviceWorkers:'block'}),teacher=await browser.newContext({viewport,serviceWorkers:'block'}),admin=await browser.newContext({viewport,serviceWorkers:'block'});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-session-mutation-'+tag,studentPhone='09471'+tag,adminPhone='09472'+tag;
   const reg=async(ctx,phone,fullName)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password:oldPassword}});assert.equal(r.status(),200,await r.text());return (await r.json()).user};
   const login=async(ctx,phone,password)=>{const r=await ctx.request.post(base+'/api/auth/login',{data:{identifier:phone,password}});assert.equal(r.status(),200,await r.text())};
   const learner=await reg(student,studentPhone,'QA Credential Student');await reg(teacher,'09473'+tag,'QA Credential Teacher');const actor=await reg(admin,adminPhone,'QA Credential Admin');
   await prisma.user.update({where:{id:actor.id},data:{role:'ADMIN'}});await login(admin,adminPhone,oldPassword);
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),settings:{showResultAfterSubmit:'hidden'},questions:[{id:1,type:'multiple_choice',content:'QA credential?',rawText:'QA',score:10,options:[{key:'A',content:'Credential A'},{key:'B',content:'Credential B'}],correctAnswer:'A'}]};
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const page=await student.newPage();await page.goto(base+'/exam/'+id);await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await page.getByText('Credential A',{exact:true}).click();
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const submissionWait=()=>page.waitForResponse(res=>res.url().endsWith('/api/submissions')&&res.request().method()==='POST');
   let pending=submissionWait();await duringReset(learner.id,()=>page.getByRole('button',{name:'Xác nhận nộp bài'}).click());
   r=await pending;assert.equal(r.status(),401,await r.text());assert.equal((await r.json()).code,'AUTH_SESSION_INVALID');
   const submitted=r.request().postDataJSON();assert.equal(submitted.expectedUserId,learner.id);assert.deepEqual(submitted.answers,{1:'A'});
   const draft=await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
   assert.equal(draft.attemptId,submitted.attemptId);assert.deepEqual(draft.answers,{1:'A'});assert.equal(await prisma.submission.count({where:{examId:id}}),0);
   await page.getByText(/Phiên đăng nhập không còn hợp lệ/).waitFor();await login(student,studentPhone,newPassword);
   pending=submissionWait();await page.getByRole('button',{name:'Thử nộp lại'}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   const receipt=await r.json();assert.equal(receipt.submission.score,null);assert.deepEqual(receipt.submission.answers,{});assert.equal(r.request().postDataJSON().attemptId,submitted.attemptId);
   await page.waitForURL('**/result/**');const grades=await prisma.submission.findMany({where:{examId:id}});assert.equal(grades.length,1);assert.equal(grades[0].userId,learner.id);assert.equal(grades[0].score,10);
   // Same password reset race against a manager's real visibility action.
   const privateId=id+'-private';r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{...exam,id:privateId,title:privateId,isPublic:false}}});assert.equal(r.status(),200,await r.text());
   const before=await prisma.exam.findUnique({where:{id:privateId}});
   const p=await admin.newPage();await p.goto(base+'/admin');await p.getByRole('button',{name:/^Đề thi/}).first().click();
   const publish=p.getByRole('button',{name:'Công khai đề '+privateId,exact:true}).filter({visible:true});await publish.waitFor();
   const visibilityWait=()=>p.waitForResponse(res=>res.url().endsWith('/api/admin/exams')&&res.request().method()==='PATCH');
   pending=visibilityWait();p.once('dialog',d=>d.accept());await duringReset(actor.id,()=>publish.click());
   r=await pending;assert.equal(r.status(),401,await r.text());assert.equal((await r.json()).code,'AUTH_SESSION_INVALID');assert.deepEqual(await prisma.exam.findUnique({where:{id:privateId}}),before);
   await login(admin,adminPhone,newPassword);await p.reload();await p.getByRole('button',{name:/^Đề thi/}).first().click();
   pending=visibilityWait();p.once('dialog',d=>d.accept());await p.getByRole('button',{name:'Công khai đề '+privateId,exact:true}).filter({visible:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal((await prisma.exam.findUnique({where:{id:privateId}})).isPublic,true);
   for(const view of [p,page]){const [sw,w]=await view.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1)}
   console.log('PASS',viewport,'in-flight credential reset denied grade and publication; unchanged records; same draft attempted under fresh login, one hidden official grade; fresh manager publish works');
   await Promise.all([student,teacher,admin].map(c=>c.close()));
  }
 }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
