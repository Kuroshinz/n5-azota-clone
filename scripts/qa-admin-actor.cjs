// Disposable localhost DB and two synthetic owners.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),password='QA-admin-actor-12345';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const a=await browser.newContext({viewport,serviceWorkers:'block'}),b=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
 async function owner(ctx,phone,fullName){
  const reg=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password}});assert.equal(reg.status(),200,await reg.text());const user=(await reg.json()).user;
  await prisma.user.update({where:{id:user.id},data:{role:'OWNER'}});
  const login=await ctx.request.post(base+'/api/auth/login',{data:{identifier:phone,password}});assert.equal(login.status(),200,await login.text());
  return {user,cookie:(await ctx.cookies(base)).find(c=>c.name==='azota_token')};
 }
 const A=await owner(a,'09809'+tag,'QA Admin A'),B=await owner(b,'09810'+tag,'QA Admin B');
 const p=await a.newPage(),blocked=p.getByRole('heading',{name:'Phiên quản trị đã thay đổi'}),fresh=()=>a.addCookies([A.cookie]),switchToB=()=>a.addCookies([B.cookie]);
 const tabs=()=>p.getByRole('button',{name:/^Người dùng/}).first();
 const create=async(phone)=>{
  await p.getByRole('button',{name:'+ Thêm người dùng mới',exact:true}).click();
  await p.getByPlaceholder('Ví dụ: Thầy Trần Quang Huy').fill('QA Admin Actor Created');await p.getByPlaceholder('Ví dụ: 0912345678').fill(phone);
  await p.getByPlaceholder('Tối thiểu 8 ký tự').fill(password);
 };
 const newPhone='09811'+tag;
 await p.goto(base+'/admin');await tabs().click();await create(newPhone);await switchToB();
 let pending=p.waitForResponse(r=>r.url().endsWith('/api/admin/users')&&r.request().method()==='POST');
 await p.getByRole('button',{name:'Tạo người dùng',exact:true}).click();let r=await pending;assert.equal(r.status(),409);assert.equal(r.request().headers()['x-zenox-expected-user'],A.user.id);
 await blocked.waitFor();assert.equal(await prisma.user.count({where:{phone:newPhone}}),0);
 await fresh();await p.reload();await tabs().click();await create(newPhone);
 pending=p.waitForResponse(r=>r.url().endsWith('/api/admin/users')&&r.request().method()==='POST');await p.getByRole('button',{name:'Tạo người dùng',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());
 const created=(await r.json()).user;assert.equal(await prisma.user.count({where:{phone:newPhone}}),1);
 const headers={'x-zenox-expected-user':A.user.id};
 for(const path of ['stats','users','exams','submissions','system']){
  r=await b.request.get(base+'/api/admin/'+path,{headers});assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'ACCOUNT_IDENTITY_CHANGED');
 }
 r=await b.request.post(base+'/api/admin/recovery-code',{headers,data:{targetId:created.id,currentPassword:password}});assert.equal(r.status(),409,await r.text());
 const [record]=await prisma.$queryRaw`SELECT count(*)::int AS n FROM public.account_recovery_codes WHERE user_id=${created.id}`;assert.equal(record.n,0);
 // Successful real UI data export with current owner, then stale tab is refused.
 await p.getByRole('button',{name:'Khu vực chủ sở hữu'}).click();
 const exportBtn=p.getByRole('button',{name:'Xuất dữ liệu (JSON)'});await exportBtn.waitFor();
 let downloads=[];p.on('download',d=>downloads.push(d));
 let file=p.waitForEvent('download');await exportBtn.click();await file;assert.equal(downloads.length,1);
 await switchToB();pending=p.waitForResponse(r=>r.url().endsWith('/api/admin/system')&&r.request().method()==='POST');await exportBtn.click();r=await pending;assert.equal(r.status(),409);await blocked.waitFor();assert.equal(downloads.length,1);
 const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
 console.log('PASS',viewport,'two valid owners: stale create/read/recovery/export rejected, fresh create and export succeed');await a.close();await b.close();
}}finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
