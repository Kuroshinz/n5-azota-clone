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
   const owner=await browser.newContext({viewport}),created=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),prefix='QA create '+tag,phone='09580'+tag,pass='LocalFake-98765';
   let r=await owner.request.post(base+'/api/auth/register',{data:{phone,fullName:prefix+' owner',password:pass}});assert.equal(r.status(),200,await r.text());
   await prisma.user.update({where:{phone},data:{role:'OWNER'}});
   r=await owner.request.post(base+'/api/auth/login',{data:{identifier:phone,password:pass}});assert.equal(r.status(),200,await r.text());
   const page=await owner.newPage();await page.goto(base+'/admin');await page.getByRole('button',{name:/^Người dùng/}).first().click();
   const add=page.getByRole('button',{name:'+ Thêm người dùng mới',exact:true});
   const fill=async (n,number,email,role)=>{await add.click();await page.getByPlaceholder('Ví dụ: Thầy Trần Quang Huy').fill(n);await page.getByPlaceholder('Ví dụ: 0912345678').fill(number);await page.getByPlaceholder('giaovien@truong.edu.vn').fill(email);await page.getByPlaceholder('Tối thiểu 8 ký tự').fill(pass);await page.locator('form').filter({has:page.getByPlaceholder('Ví dụ: Thầy Trần Quang Huy')}).locator('select').selectOption(role)};
   const clickCreate=async()=>{const pending=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/admin/users'));await page.getByRole('button',{name:'Tạo người dùng',exact:true}).click();return pending};
   const newPhone='09581'+tag,email='qa-create-'+tag+'@example.test';
   await fill(prefix+' admin',newPhone,email,'ADMIN');r=await clickCreate();assert.equal(r.status(),200,await r.text());const user=(await r.json()).user;assert.equal(user.role,'ADMIN');assert.ok(!('passwordHash' in user));
   await page.getByRole('heading',{name:'Thêm tài khoản người dùng mới'}).waitFor({state:'hidden'});
   r=await created.request.post(base+'/api/auth/login',{data:{identifier:newPhone,password:pass}});assert.equal(r.status(),200,await r.text());
   await fill(prefix+' duplicate',newPhone,'different-'+email,'USER');r=await clickCreate();assert.equal(r.status(),409,await r.text());await page.getByRole('alert').filter({hasText:'đã được sử dụng'}).waitFor();
   assert.equal(await prisma.user.count({where:{phone:newPhone}}),1);await page.getByRole('button',{name:'Hủy',exact:true}).click();
   const forbiddenPhone='09582'+tag;
   await fill(prefix+' forbidden',forbiddenPhone,'forbidden-'+email,'ADMIN');
   await prisma.user.update({where:{phone},data:{role:'ADMIN'}});
   r=await clickCreate();assert.equal(r.status(),403,await r.text());await page.getByRole('alert').filter({hasText:'Chủ sở hữu'}).waitFor();assert.equal(await page.getByPlaceholder('Tối thiểu 8 ký tự').inputValue(),'');assert.equal(await prisma.user.count({where:{phone:forbiddenPhone}}),0);
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'authorized creation and login, duplicate conflict without extra account, demoted owner cannot create admin, password cleared, no overflow');
   await owner.close();await created.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
