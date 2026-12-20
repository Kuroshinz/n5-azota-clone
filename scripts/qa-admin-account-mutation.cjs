// Disposable PostgreSQL, synthetic accounts and localhost only.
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
   const owner=await browser.newContext({viewport}),targetCtx=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),prefix='qa-account-mutation-'+tag,phone='09560'+tag;
   const oldPass='LocalFake-98765',newPass='LocalFake-98766';
   const register=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:oldPass}});assert.equal(r.status(),200,await r.text());return (await r.json()).user};
   await register(owner,phone,'QA mutation owner');await prisma.user.update({where:{phone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:phone,password:oldPass}});assert.equal(r.status(),200,await r.text());
   const target=await register(targetCtx,'09561'+tag,prefix+'-target');
   const make=async(name,i)=>prisma.user.create({data:{fullName:prefix+'-'+name,phone:'0956'+i+tag,passwordHash:'QA_FAKE',role:'ADMIN'}});
   const [a,b]=await Promise.all([make('a',2),make('b',3)]);
   const row=id=>prisma.user.findUnique({where:{id}});
   const list=async()=>{const r=await owner.request.get(base+'/api/admin/users?q='+prefix);assert.equal(r.status(),200,await r.text());return (await r.json()).users};
   const page=await owner.newPage();await page.goto(base+'/admin');await page.getByRole('button',{name:/^Người dùng/}).first().click();
   const search=page.getByPlaceholder('Tìm kiếm theo Tên, Số điện thoại hoặc Email...');
   const searchBy=async term=>{await search.fill(term);const pending=page.waitForResponse(r=>r.request().method()==='GET'&&r.url().includes('/api/admin/users?')&&new URL(r.url()).searchParams.get('q')===term);await search.press('Enter');assert.equal((await pending).status(),200)};
   const label=name=>page.getByRole('checkbox',{name:'Chọn tài khoản '+name,exact:true}).filter({visible:true});
   const account=name=>label(name).locator(viewport.width>=768?'xpath=ancestor::tr':'xpath=../../..');
   const edit=name=>viewport.width>=768?account(name).getByTitle('Chỉnh sửa thông tin',{exact:true}):account(name).getByRole('button',{name:'Sửa',exact:true});
   const reset=name=>viewport.width>=768?account(name).getByTitle('Đặt lại mật khẩu',{exact:true}):account(name).getByRole('button',{name:'Đổi MK',exact:true});
   const formName=page.getByRole('textbox',{name:'Họ và tên',exact:true});
   const save=page.getByRole('button',{name:'Lưu thay đổi',exact:true});
   const response=(method,act)=>page.waitForResponse(res=>res.url().includes('/api/admin/users')&&res.request().method()===method&&(!act||res.request().postDataJSON()?.action===act));
   const confirm=()=>page.once('dialog',d=>d.accept());
   await searchBy(target.fullName);await label(target.fullName).waitFor();await edit(target.fullName).click();
   const original=(await list()).find(u=>u.id===target.id).editRevision;
   await formName.fill(prefix+'-local-draft');
   const external=await prisma.user.update({where:{id:target.id},data:{fullName:target.fullName+' external'}});
   let pending=response('PUT');await save.click();r=await pending;assert.equal(r.status(),409,await r.text());assert.equal(r.request().postDataJSON().editRevision,original);
   await page.getByText('Thay đổi chưa lưu vẫn ở đây',{exact:false}).waitFor();assert.equal(await formName.inputValue(),prefix+'-local-draft');assert.deepEqual(await row(target.id),external);
   await page.getByRole('button',{name:'Hủy',exact:true}).click();await label(external.fullName).waitFor();await edit(external.fullName).click();
   await formName.fill(target.fullName+' saved');pending=response('PUT');await save.click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).user.fullName,target.fullName+' saved');
   await label(target.fullName+' saved').waitFor();await reset(target.fullName+' saved').click();
   const pw=page.getByPlaceholder('Tối thiểu 8 ký tự');
   await pw.fill(newPass);const before=await prisma.user.update({where:{id:target.id},data:{email:'qa-'+tag+'@example.test'}});
   pending=response('PUT');await page.getByRole('button',{name:'Xác nhận đặt lại',exact:true}).click();r=await pending;assert.equal(r.status(),409,await r.text());assert.deepEqual(await row(target.id),before);
   await page.getByRole('alert').filter({hasText:'Tài khoản đã thay đổi'}).waitFor();assert.equal(await pw.inputValue(),'');
   await page.getByRole('button',{name:'Hủy',exact:true}).click();await page.getByText(before.email,{exact:true}).filter({visible:true}).waitFor();
   await reset(target.fullName+' saved').click();await pw.fill(newPass);pending=response('PUT');await page.getByRole('button',{name:'Xác nhận đặt lại',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   assert.equal((await targetCtx.request.get(base+'/api/auth/me').then(r=>r.json())).user,null);
   r=await targetCtx.request.post(base+'/api/auth/login',{data:{identifier:target.phone,password:newPass}});assert.equal(r.status(),200,await r.text());
   await searchBy(prefix);await label(a.fullName).waitFor();await label(b.fullName).waitFor();await label(a.fullName).check();await label(b.fullName).check();
   const prior=await list();const revised=await prisma.user.update({where:{id:b.id},data:{fullName:b.fullName+' revised'}});
   pending=response('POST','bulk_role');confirm();await page.getByRole('button',{name:'Chuyển thành tài khoản thường',exact:true}).click();r=await pending;assert.equal(r.status(),409,await r.text());assert.deepEqual(r.request().postDataJSON().editRevisions,[a,b].map(u=>({id:u.id,revision:prior.find(v=>v.id===u.id).editRevision})));
   assert.deepEqual(await row(a.id),a);assert.deepEqual(await row(b.id),revised);await label(revised.fullName).waitFor();assert.equal(await label(a.fullName).isChecked(),false);
   await label(a.fullName).check();await label(revised.fullName).check();
   pending=response('POST','bulk_role');confirm();await page.getByRole('button',{name:'Chuyển thành tài khoản thường',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).count,2);assert.equal((await row(a.id)).role,'USER');assert.equal((await row(b.id)).role,'USER');
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'stale profile and password changes rejected, draft retained, fresh save/reset works and session revoked, bulk role all-or-none, no overflow');
   await owner.close();await targetCtx.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
