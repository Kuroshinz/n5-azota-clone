// Real browser against a disposable localhost DB, never production.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const bcrypt=require('bcryptjs');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),password='QaIssue-Fake-12345',changed='QaIssue-Fake-67890';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09483'+tag,id='qa-attempt-issue-'+tag;
   const reg=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Attempt Reader',password}});assert.equal(reg.status(),200,await reg.text());const actor=(await reg.json()).user;
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA attempt issue?',rawText:'QA',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}]};
   let r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const version=(await (await ctx.request.get(base+'/api/exams/'+id)).json()).examVersion;
   const p=await ctx.newPage();await p.goto(base+'/exam/'+id);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).waitFor();
   let ready,release;const locked=new Promise(r=>{ready=r}),hold=new Promise(r=>{release=r});
   const hash=await bcrypt.hash(changed,12);
   const writer=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actor.id},data:{passwordHash:hash}});ready();await hold;},{timeout:15000});
   await locked;
   const pending=p.evaluate(async({id,version,userId})=>{
    const read=async(url,options)=>{const r=await fetch(url,options);return {status:r.status,body:await r.json()};};
    return Promise.all([read('/api/auth/me',{cache:'no-store'}),read('/api/exams/'+id+'/attempt',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({attemptId:crypto.randomUUID(),examVersion:version,expectedUserId:userId})})]);
   },{id,version,userId:actor.id});
   try{
    let blocked=false;for(let i=0;i<55;i++){
     const [entry]=await prisma.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
     if(entry.n>=2){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
    }
    assert.ok(blocked,'profile and attempt did not both await current credential');
   }finally{release()}
   await writer;const [profile,attempt]=await pending;
   for(const out of [profile,attempt]){assert.ok([401,503].includes(out.status),JSON.stringify(out));assert.equal(out.body.success,false);}
   assert.equal(profile.body.user,undefined);assert.equal(attempt.body.attemptToken,undefined);
   assert.equal(await prisma.submission.count({where:{examId:id}}),0);
   r=await ctx.request.post(base+'/api/auth/login',{data:{identifier:phone,password:changed}});assert.equal(r.status(),200,await r.text());
   r=await ctx.request.get(base+'/api/auth/me');assert.equal(r.status(),200);assert.equal((await r.json()).user.id,actor.id);
   await p.reload();await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('Chọn A',{exact:true}).click();
   await p.getByRole('button',{name:'Nộp bài',exact:true}).click();await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   await p.waitForURL('**/result/**');const grade=await prisma.submission.findFirstOrThrow({where:{examId:id,userId:actor.id}});assert.equal(grade.score,10);
   assert.equal(await prisma.submission.count({where:{examId:id}}),1);
   const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1);
   console.log('PASS',viewport,'profile and signed attempt require current credential; fresh login resumes exam and grades once');
   await ctx.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
