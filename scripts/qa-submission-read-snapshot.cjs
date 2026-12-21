// Actual browser and API, disposable localhost database only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const bcrypt=require('bcryptjs');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),password='QaRead-Fake-12345',changed='QaRead-Fake-67890';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09481'+tag,id='qa-grade-read-'+tag,gradeId=id+'-submission';
   const reg=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Grade Reader',password}});assert.equal(reg.status(),200,await reg.text());const actor=(await reg.json()).user;
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA paper read?',rawText:'QA answer key',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}]};
   let r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   await prisma.submission.create({data:{id:gradeId,examId:id,userId:actor.id,studentName:'QA Grade Reader',answersJson:'{"1":"A"}',proctoringReportJson:'{}',score:10,totalScore:10}});
   const p=await ctx.newPage();
   await p.goto(base+'/exam/'+id+'/result/'+gradeId);
   await p.getByText('10.00',{exact:true}).first().waitFor();
   let ready,release;const locked=new Promise(r=>{ready=r}),hold=new Promise(r=>{release=r});
   const hash=await bcrypt.hash(changed,12);
   const writer=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actor.id},data:{passwordHash:hash}});ready();await hold;},{timeout:15000});
   await locked;
   // Use a fetch whose body is consumed by the page, not Playwright's response
   // inspection of a 503 body the result component intentionally does not read.
   const pending=p.evaluate(async grade=>{const response=await fetch('/api/submissions/'+grade,{cache:'no-store'});return {status:response.status,body:await response.json()};},gradeId);
   try{
    let blocked=false;
    for(let i=0;i<55;i++){
     const [entry]=await prisma.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
     if(entry.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
    }
    assert.ok(blocked,'result did not wait for current actor');
   }finally{release()}
   await writer;const raced=await pending;assert.ok([401,503].includes(raced.status),JSON.stringify(raced));const data=raced.body;assert.equal(data.success,false);assert.equal(data.submission,undefined);assert.equal(data.exam,undefined);
   await p.reload();
   await p.getByRole('heading',{name:/Chưa tải được kết quả|Không tìm thấy bài làm/}).waitFor();
   assert.equal(await p.getByText('10.00',{exact:true}).count(),0);
   assert.equal((await ctx.request.get(base+'/api/submissions/'+gradeId)).status(),403);
   r=await ctx.request.post(base+'/api/auth/login',{data:{identifier:phone,password:changed}});assert.equal(r.status(),200,await r.text());
   await p.reload();await p.getByText('10.00',{exact:true}).first().waitFor();
   r=await ctx.request.get(base+'/api/submissions/'+gradeId);assert.equal(r.status(),200);assert.equal((await r.json()).submission.score,10);
   const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1);
   console.log('PASS',viewport,'result read waits for credential, refuses reset session, fresh login recovers existing score');
   await ctx.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
