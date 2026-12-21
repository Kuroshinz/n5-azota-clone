// Real production localhost with disposable records only.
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
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09476'+tag;
   const reg=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Admin Read',password}});assert.equal(reg.status(),200,await reg.text());const actor=(await reg.json()).user;
   await prisma.user.update({where:{id:actor.id},data:{role:'ADMIN'}});
   const marker='qa-read-private-'+tag;
   const target=await prisma.user.create({data:{phone:'09477'+tag,fullName:marker,role:'USER',passwordHash:'fake'}});
   const login=async pw=>{const r=await ctx.request.post(base+'/api/auth/login',{data:{identifier:phone,password:pw}});assert.equal(r.status(),200,await r.text())};
   await login(password);
   const p=await ctx.newPage();await p.goto(base+'/admin');
   const list=()=>p.waitForResponse(r=>r.url().includes('/api/admin/users?')&&r.request().method()==='GET');
   let pending=list();await p.getByRole('button',{name:/^Người dùng/}).click();let r=await pending;assert.equal(r.status(),200,await r.text());
   await p.getByPlaceholder('Tìm kiếm theo Tên, Số điện thoại hoặc Email...').fill(marker);
   pending=list();await p.getByRole('button',{name:'Tìm kiếm',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   assert.equal((await r.json()).users[0].id,target.id);
   await p.getByText(marker,{exact:true}).filter({visible:true}).first().waitFor();
   let ready,release;const locked=new Promise(r=>{ready=r}),hold=new Promise(r=>{release=r});
   const hash=await bcrypt.hash(changed,12);
   const writer=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actor.id},data:{passwordHash:hash}});ready();await hold;},{timeout:15000});
   await locked;pending=list();
   try{
    await p.getByRole('button',{name:'Tìm kiếm',exact:true}).click();let blocked=false;
    for(let i=0;i<55;i++){
     const [entry]=await prisma.$queryRaw`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
     if(entry.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
    }
    assert.ok(blocked,'admin read did not wait for current actor');
   }finally{release()}
   await writer;r=await pending;assert.ok([401,503].includes(r.status()),await r.text());
   const data=await r.json();assert.equal(data.success,false);assert.equal(data.users,undefined);
   await p.getByText('Tải dữ liệu thất bại. Hãy thử lại.',{exact:true}).waitFor();
   assert.equal(await p.getByText(marker,{exact:true}).filter({visible:true}).count(),0);
   await login(changed);await p.reload();pending=list();await p.getByRole('button',{name:/^Người dùng/}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   await p.getByPlaceholder('Tìm kiếm theo Tên, Số điện thoại hoặc Email...').fill(marker);
   pending=list();await p.getByRole('button',{name:'Tìm kiếm',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).users[0].id,target.id);
   await p.getByText(marker,{exact:true}).filter({visible:true}).first().waitFor();
   const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1);
   console.log('PASS',viewport,'in-flight reset blocks private user list, stale list is cleared, fresh login reopens list');
   await ctx.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
