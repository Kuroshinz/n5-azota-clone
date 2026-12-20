// Disposable PostgreSQL, localhost and synthetic accounts only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const admin=await browser.newContext({viewport}),teacher=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-authority-'+tag,phone='09590'+tag,teacherPhone='09591'+tag,pass='LocalFake-98765';
   const reg=async(ctx,p,n)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone:p,fullName:n,password:pass}});assert.equal(r.status(),200,await r.text());return (await r.json()).user};
   const actor=await reg(admin,phone,'QA actor '+tag);await reg(teacher,teacherPhone,'QA teacher '+tag);
   await prisma.user.update({where:{id:actor.id},data:{role:'ADMIN'}});
   let r=await admin.request.post(base+'/api/auth/login',{data:{identifier:phone,password:pass}});assert.equal(r.status(),200,await r.text());
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const previous=await prisma.exam.findUnique({where:{id}});
   const page=await admin.newPage();await page.goto(base+'/admin');await page.getByRole('button',{name:/^Đề thi/}).first().click();
   const publish=page.getByRole('button',{name:'Công khai đề '+id,exact:true}).filter({visible:true});await publish.waitFor();
   const response=()=>page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/api/admin/exams'));
   let started,release;const ready=new Promise(r=>{started=r}),hold=new Promise(r=>{release=r});
   const writing=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actor.id},data:{role:'USER'}});started();await hold;},{timeout:15000});
   await ready;
   let wait=response();page.once('dialog',d=>d.accept());
   try{
     await publish.click();
     // Wait for the real application transaction to block on the synthetic
     // actor row. Its preflight read observed the prior committed ADMIN role.
     let blocked=false;
     for(let i=0;i<60;i++){
       const [entry]=await prisma.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FROM users%FOR SHARE%'`;
       if(entry.n>0){blocked=true;break;}
       await new Promise(r=>setTimeout(r,100));
     }
     assert.ok(blocked,'application did not reach current authority lock');
   }finally{release();}
   await writing;r=await wait;assert.equal(r.status(),403,await r.text());assert.equal((await r.json()).code,'EXAM_MUTATION_FORBIDDEN');assert.deepEqual(await prisma.exam.findUnique({where:{id}}),previous);
   // Demotion blocks all cross-author routes; normal teacher ownership remains.
   for(const [method,path,data] of [['put','/api/exams/'+id,{title:'No'}],['post','/api/exams/'+id,{action:'clone'}],['delete','/api/exams/'+id,undefined]]){
     const res=await admin.request[method](base+path,data?{data}:{});assert.equal(res.status(),403,await res.text());
   }
   r=await teacher.request.put(base+'/api/exams/'+id,{data:{title:id+' revised'}});assert.equal(r.status(),200,await r.text());
   await prisma.user.update({where:{id:actor.id},data:{role:'ADMIN'}});
   await page.reload();await page.getByRole('button',{name:/^Đề thi/}).first().click();
   const revised=page.getByRole('button',{name:'Công khai đề '+id+' revised',exact:true}).filter({visible:true});await revised.waitFor();
   wait=response();page.once('dialog',d=>d.accept());await revised.click();r=await wait;assert.equal(r.status(),200,await r.text());assert.equal((await prisma.exam.findUnique({where:{id}})).isPublic,true);
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'publication waited for actor demotion and was forbidden; cross-author override refused; owner edit and authorized fresh publication work; no overflow');
   await admin.close();await teacher.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
