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
   await p.reload();await p.getByRole('button',{name:'Kiểm tra lại yêu cầu tạo lớp'}).waitFor();assert.equal(await p.getByLabel('Tên lớp',{exact:true}).inputValue(),'QA credential safe class');assert.ok(await p.getByLabel('Tên lớp',{exact:true}).isDisabled());pending=response();await p.getByRole('button',{name:'Kiểm tra lại yêu cầu tạo lớp'}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   await p.getByText('Đã tạo lớp.',{exact:true}).waitFor();
   assert.equal((await prisma.$queryRaw`SELECT id FROM qa_classrooms WHERE owner_id=${actor.id}`).length,1);
   // Race the live class refresh against a second credential reset. The
   // snapshot must not reveal private class/member/assignment payloads.
   const again='LocalReset-98765',againHash=await bcrypt.hash(again,12);
   let readReady,readRelease;
   const readLocked=new Promise(r=>{readReady=r}),readHold=new Promise(r=>{readRelease=r});
   const secondWriter=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actor.id},data:{passwordHash:againHash}});readReady();await readHold;},{timeout:15000});
   await readLocked;
   const waitRead=()=>p.waitForResponse(res=>res.url().endsWith(route)&&res.request().method()==='GET');
   pending=waitRead();
   try{
    await p.getByRole('button',{name:'Làm mới danh sách'}).click();let blocked=false;
    for(let i=0;i<55;i++){
     const [entry]=await prisma.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
     if(entry.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
    }
    assert.ok(blocked,'classroom read did not wait for current actor');
   }finally{readRelease()}
   await secondWriter;r=await pending;assert.ok([401,503].includes(r.status()),await r.text());
   const refused=await r.json();assert.equal(refused.success,false);
   for(const k of ['classes','members','owned','assigned','rows','review'])assert.equal(refused[k],undefined);
   await p.getByRole('alert').filter({hasText:refused.error}).waitFor();
   assert.equal(await p.getByLabel('Mã lớp để chia sẻ').count(),0);
   assert.equal(await p.getByRole('heading',{name:'Lớp tôi quản lý'}).count(),0);
   await p.getByRole('button',{name:'Tải lại dữ liệu'}).waitFor();
   const secondLogin=await ctx.request.post(base+'/api/auth/login',{data:{identifier:phone,password:again}});assert.equal(secondLogin.status(),200,await secondLogin.text());
   pending=waitRead();await p.getByRole('button',{name:'Tải lại dữ liệu'}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   assert.equal((await r.json()).classes.length,1);
   await p.getByLabel('Mã lớp để chia sẻ').waitFor();

   // Switch cookies while the old workspace is visible. A delayed refresh must
   // prevent both an ordinary click and form submission via Enter/requestSubmit.
   const other=await browser.newContext({viewport,serviceWorkers:'block'});
   const otherReg=await other.request.post(base+'/api/auth/register',{data:{phone:'09474'+String(viewport.width).padStart(5,'0'),fullName:'QA Classroom Other',password}});assert.equal(otherReg.status(),200,await otherReg.text());
   const otherActor=(await otherReg.json()).user;
   const ownCookie=(await ctx.cookies(base)).find(c=>c.name==='azota_token'),otherCookie=(await other.cookies(base)).find(c=>c.name==='azota_token');assert.ok(ownCookie&&otherCookie);
   await p.getByLabel('Tên lớp',{exact:true}).fill('Old actor unsent class');
   await ctx.addCookies([otherCookie]);
   let captured,finish;const capturedGet=new Promise(r=>{captured=r}),holdGet=new Promise(r=>{finish=r});
   let posts=0;const delayed=async r=>{if(r.request().method()==='GET'){const actual=await r.fetch();captured();await holdGet;await r.fulfill({response:actual});}else{posts++;await r.continue();}};
   await p.route('**'+route,delayed);pending=waitRead();
   try{
    await p.getByRole('button',{name:'Làm mới danh sách'}).click();await capturedGet;
    assert.ok(await p.getByRole('button',{name:'Tạo lớp',exact:true}).isDisabled());
    await p.getByLabel('Tên lớp',{exact:true}).evaluate(el=>el.form.requestSubmit());
    assert.equal(posts,0);
   }finally{finish();}
   r=await pending;assert.equal(r.status(),200);assert.equal((await r.json()).actorId,otherActor.id);
   await p.getByLabel('Mã lớp để chia sẻ').waitFor({state:'hidden'});assert.equal(await p.getByLabel('Tên lớp',{exact:true}).inputValue(),'');
   await p.unroute('**'+route,delayed);
   assert.equal((await prisma.$queryRaw`SELECT id FROM qa_classrooms WHERE owner_id=${otherActor.id}`).length,0);
   await ctx.addCookies([ownCookie]);pending=waitRead();await p.getByRole('button',{name:'Làm mới danh sách'}).click();r=await pending;assert.equal(r.status(),200);
   await p.getByLabel('Mã lớp để chia sẻ').waitFor();
   await other.close();

   const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1);
   console.log('PASS',viewport,'class creation and private workspace read denied after in-flight reset, stale class data hidden; new session restores one class, delayed switched-account refresh blocks stale actions');
   await ctx.close();
  }
 }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
