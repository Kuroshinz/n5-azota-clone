// Disposable classroom database only, never production.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const bcrypt=require('bcryptjs');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
const route='/api/qa/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_classroom');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
const password='LocalFake-12345',newPassword='LocalReset-67890';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),phone='09475'+String(viewport.width).padStart(5,'0');
   const reg=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Classroom Credential',password}});assert.equal(reg.status(),200,await reg.text());const actor=(await reg.json()).user;
   const p=await ctx.newPage();await p.goto(base+'/qa/classroom');
   const fill=()=>p.getByLabel('Tên lớp',{exact:true}).fill('QA credential safe class');
   const click=()=>p.getByRole('button',{name:'Tạo lớp',exact:true}).click();
   const response=()=>p.waitForResponse(r=>r.url().endsWith(route)&&r.request().method()==='POST'&&r.request().postDataJSON().action==='create_class');
   await fill();
   let ready,release;const locked=new Promise(r=>{ready=r}),hold=new Promise(r=>{release=r});
   const hash=await bcrypt.hash(newPassword,12);
   const writer=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actor.id},data:{passwordHash:hash}});ready();await hold;},{timeout:15000});
   await locked;let pending=response();
   try{
    await click();let blocked=false;
    for(let i=0;i<55;i++){
     const [entry]=await prisma.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
     if(entry.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
    }
    assert.ok(blocked,'classroom mutation did not wait for current actor');
   }finally{release()}
   await writer;let r=await pending;assert.equal(r.status(),401,await r.text());assert.equal((await r.json()).code,'AUTH_SESSION_INVALID');
   assert.deepEqual(await prisma.$queryRaw`SELECT id FROM qa_classrooms WHERE owner_id=${actor.id}`,[]);
   const login=await ctx.request.post(base+'/api/auth/login',{data:{identifier:phone,password:newPassword}});assert.equal(login.status(),200,await login.text());
   await p.reload();await fill();pending=response();await click();r=await pending;assert.equal(r.status(),200,await r.text());
   await p.getByText('Đã tạo lớp.',{exact:true}).waitFor();
   assert.equal((await prisma.$queryRaw`SELECT id FROM qa_classrooms WHERE owner_id=${actor.id}`).length,1);
   const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1);
   console.log('PASS',viewport,'class creation denied after in-flight reset; new session creates one class');
   await ctx.close();
  }
 }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
