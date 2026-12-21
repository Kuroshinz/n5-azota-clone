// Actual production localhost app + disposable PostgreSQL; synthetic data only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const bcrypt=require('bcryptjs');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
const oldPassword='FakeLocal-12345',newPassword='NewFakeLocal-67890';
async function duringChange(actorId,data,action){
 let ready,release;const locked=new Promise(r=>{ready=r}),hold=new Promise(r=>{release=r});
 const writer=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actorId},data});ready();await hold;},{timeout:15000});
 await locked;
 try{
  await action();let blocked=false;
  for(let i=0;i<55;i++){
   const [entry]=await prisma.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
   if(entry.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
  }
  assert.ok(blocked,'request did not wait for current authority');
 }finally{release()}
 await writer;
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09474'+tag,email='qa-profile-'+tag+'@example.test';
   const register=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Profile Owner',password:oldPassword}});assert.equal(register.status(),200,await register.text());const actor=(await register.json()).user;
   await prisma.user.update({where:{id:actor.id},data:{role:'OWNER'}});
   const login=async(identifier,password)=>{const r=await ctx.request.post(base+'/api/auth/login',{data:{identifier,password}});assert.equal(r.status(),200,await r.text())};
   await login(phone,oldPassword);
   const p=await ctx.newPage();await p.goto(base+'/settings');
   await p.getByPlaceholder('Nhập họ và tên đầy đủ...').fill('QA Changed Profile');
   await p.getByPlaceholder('name@example.com').fill(email.toUpperCase());
   const save=()=>p.waitForResponse(r=>r.url().endsWith('/api/auth/me')&&r.request().method()==='PUT');
   let pending=save();await duringChange(actor.id,{passwordHash:await bcrypt.hash(newPassword,12)},()=>p.getByRole('button',{name:'Lưu thay đổi hồ sơ'}).click());
   let r=await pending;assert.equal(r.status(),401,await r.text());assert.equal((await r.json()).code,'AUTH_SESSION_INVALID');
   assert.equal((await prisma.user.findUnique({where:{id:actor.id}})).fullName,'QA Profile Owner');
   assert.equal((await prisma.user.findUnique({where:{id:actor.id}})).email,null);
   await p.getByText(/Phiên đăng nhập không còn hợp lệ/).waitFor();
   await login(phone,newPassword);await p.reload();
   await p.getByPlaceholder('Nhập họ và tên đầy đủ...').fill('QA Changed Profile');
   await p.getByPlaceholder('name@example.com').fill(email.toUpperCase());
   pending=save();await p.getByRole('button',{name:'Lưu thay đổi hồ sơ'}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).user.email,email);
   await p.getByText('Cập nhật hồ sơ cá nhân thành công!').waitFor();await login(email,newPassword);
   const profileDims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(profileDims[0]<=profileDims[1]+1);
   await p.goto(base+'/admin');await p.getByRole('button',{name:'Khu vực chủ sở hữu'}).click();
   const exportBtn=()=>p.getByRole('button',{name:'Xuất dữ liệu (JSON)'});
   await exportBtn().waitFor();
   const exportWait=()=>p.waitForResponse(r=>r.url().endsWith('/api/admin/system')&&r.request().method()==='POST');
   const downloads=[];p.on('download',d=>downloads.push(d));
   pending=exportWait();await duringChange(actor.id,{role:'ADMIN'},()=>exportBtn().click());r=await pending;
   assert.ok([403,503].includes(r.status()),await r.text());assert.equal((await r.json()).backup,undefined);assert.equal(downloads.length,0);
   // Current Owner can still export the same disposable fixture snapshot.
   await prisma.user.update({where:{id:actor.id},data:{role:'OWNER'}});await login(email,newPassword);await p.reload();await p.getByRole('button',{name:'Khu vực chủ sở hữu'}).click();
   pending=exportWait();const file=p.waitForEvent('download');await exportBtn().click();r=await pending;assert.equal(r.status(),200,await r.text());const data=JSON.parse(await fs.readFile(await (await file).path(),'utf8'));
   assert.equal(data.restorable,false);assert.equal(data.backup.users.find(u=>u.id===actor.id).email,email);assert.ok(!data.backup.users.some(u=>Object.hasOwn(u,'passwordHash')));
   const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1);
   console.log('PASS',viewport,'concurrent reset refuses profile update; fresh normalized email login; demoted Owner cannot download, current Owner exports fixture without hashes');
   await ctx.close();
  }
 }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
