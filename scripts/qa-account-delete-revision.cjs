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
   const owner=await browser.newContext({viewport}),student=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),prefix='qa-account-revision-'+tag,phone='09550'+tag;
   const register=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());return (await r.json()).user};
   await register(owner,phone,'QA revision owner');await prisma.user.update({where:{phone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:phone,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());
   const make=async(name,i)=>prisma.user.create({data:{fullName:prefix+'-'+name,phone:'0955'+i+tag,passwordHash:'QA_FAKE'}})
   const [single,a,b]=await Promise.all([make('single',1),make('a',2),make('b',3)]);
   const used=await register(student,'09554'+tag,prefix+'-used');
   const examId=prefix+'-exam';
   const exam={id:examId,title:examId,totalQuestions:1,durationMinutes:20,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   r=await owner.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   r=await student.request.post(base+'/api/submissions',{data:{examId,attemptId:require('node:crypto').randomUUID(),answers:{1:'A'}}});assert.equal(r.status(),200,await r.text());const sub=(await r.json()).submission;
   const grade=await prisma.submission.findUnique({where:{id:sub.id}});
   const row=id=>prisma.user.findUnique({where:{id}});
   const list=async()=>{const r=await owner.request.get(base+'/api/admin/users?q='+prefix);assert.equal(r.status(),200,await r.text());let body=await r.json();assert.ok(!JSON.stringify(body).includes('QA_FAKE'));assert.ok(body.users.every(u=>!('passwordHash' in u)&&!('updatedAt' in u)));return body.users};
   const change=async u=>prisma.user.update({where:{id:u.id},data:{fullName:u.fullName+' revised'}});
   const page=await owner.newPage();await page.goto(base+'/admin');await page.getByRole('button',{name:/^Người dùng/}).first().click();
   const search=page.getByPlaceholder('Tìm kiếm theo Tên, Số điện thoại hoặc Email...');
   const searchBy=async term=>{await search.fill(term);const pending=page.waitForResponse(r=>r.request().method()==='GET'&&r.url().includes('/api/admin/users?')&&new URL(r.url()).searchParams.get('q')===term);await search.press('Enter');assert.equal((await pending).status(),200)};
   const label=name=>page.getByRole('checkbox',{name:'Chọn tài khoản '+name,exact:true}).filter({visible:true});
   const account=name=>label(name).locator(viewport.width>=768?'xpath=ancestor::tr':'xpath=../../..');
   const action=name=>viewport.width>=768?account(name).getByTitle('Xóa tài khoản',{exact:true}):account(name).getByRole('button',{name:'Xóa',exact:true});
   const response=(method,act)=>page.waitForResponse(res=>res.url().includes('/api/admin/users')&&res.request().method()===method&&(!act||res.request().postDataJSON()?.action===act));
   const confirm=()=>page.once('dialog',d=>d.accept());
   await searchBy(single.fullName);await label(single.fullName).waitFor();const old=(await list()).find(u=>u.id===single.id).editRevision;assert.match(old,/^[a-f0-9]{64}$/);
   await change(single);
   let pending=response('DELETE');confirm();await action(single.fullName).click();r=await pending;assert.equal(r.status(),409,await r.text());assert.equal(r.request().headers()['x-account-edit-revision'],old);assert.ok(await row(single.id));
   await label(single.fullName+' revised').waitFor();pending=response('DELETE');confirm();await action(single.fullName+' revised').click();r=await pending;assert.equal(r.status(),200,await r.text());await label(single.fullName+' revised').waitFor({state:'hidden'});assert.equal(await row(single.id),null);
   await searchBy(prefix);await label(a.fullName).waitFor();await label(b.fullName).waitFor();await label(a.fullName).check();await label(b.fullName).check();
   const before=await list();await change(b);
   pending=response('POST','bulk_delete');confirm();await page.getByRole('button',{name:'Xóa đã chọn'}).click();r=await pending;assert.equal(r.status(),409,await r.text());assert.deepEqual(r.request().postDataJSON().editRevisions,[a,b].map(u=>({id:u.id,revision:before.find(v=>v.id===u.id).editRevision})));
   assert.ok(await row(a.id));assert.ok(await row(b.id));await label(b.fullName+' revised').waitFor();assert.equal(await label(a.fullName).isChecked(),false);
   await label(a.fullName).check();await label(used.fullName).check();
   pending=response('POST','bulk_delete');confirm();await page.getByRole('button',{name:'Xóa đã chọn'}).click();r=await pending;assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'USER_HAS_RECORDS');assert.ok(await row(a.id));assert.ok(await row(used.id));
   assert.deepEqual(await prisma.submission.findUnique({where:{id:sub.id}}),grade);assert.equal((await guest.request.get(base+'/api/submissions/'+sub.id)).status(),403);
   await label(used.fullName).uncheck();await label(b.fullName+' revised').check();
   pending=response('POST','bulk_delete');confirm();await page.getByRole('button',{name:'Xóa đã chọn'}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).count,2);await label(a.fullName).waitFor({state:'hidden'});
   assert.equal(await row(a.id),null);assert.equal(await row(b.id),null);assert.ok(await row(used.id));assert.deepEqual(await prisma.submission.findUnique({where:{id:sub.id}}),grade);
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'stale single/bulk account confirmations refused, fresh empty users deleted, private student grade and account retained, no overflow');
   await owner.close();await student.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
