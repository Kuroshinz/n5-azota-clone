// Synthetic accounts, isolated disposable PostgreSQL and localhost only.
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
   const teacher=await browser.newContext({viewport}),owner=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),prefix='qa-admin-delete-'+tag,ownerPhone='09540'+tag;
   const [single,a,b,used]=['single','a','b','used'].map(x=>prefix+'-'+x);
   const reg=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text())};
   await reg(owner,ownerPhone,'QA Bulk Owner');await reg(teacher,'09541'+tag,'QA Bulk Teacher');
   await prisma.user.update({where:{phone:ownerPhone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:ownerPhone,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());
   for(const id of [single,a,b,used]){
    const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA Delete?',rawText:'PRIVATE_QA_RAW',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
    r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   }
   r=await guest.request.post(base+'/api/submissions',{data:{examId:used,attemptId:require('node:crypto').randomUUID(),studentName:'QA Guest',answers:{1:'A'}}});assert.equal(r.status(),200,await r.text());const sub=(await r.json()).submission;
   const grade=await prisma.submission.findUnique({where:{id:sub.id}});
   const row=id=>prisma.exam.findUnique({where:{id}});
   const list=async()=>{const response=await owner.request.get(base+'/api/admin/exams?q='+prefix);assert.equal(response.status(),200,await response.text());const body=await response.json();assert.equal(body.success,true);assert.ok(!JSON.stringify(body).includes('PRIVATE_QA_RAW'));return body.exams};
   const revise=async id=>{
    const get=await teacher.request.get(base+'/api/exams/'+id);assert.equal(get.status(),200,await get.text());const e=(await get.json()).exam;
    const updated=await teacher.request.put(base+'/api/exams/'+id,{data:{title:id+' revised',editRevision:e.editRevision}});assert.equal(updated.status(),200,await updated.text());
   };
   const page=await owner.newPage();await page.goto(base+'/admin');await page.getByRole('button',{name:/^Đề thi/}).first().click();
   const search=page.getByPlaceholder('Tìm theo Tiêu đề, Mã đề thi hoặc Tên giáo viên...');
   const searchBy=async term=>{await search.fill(term);await search.press('Enter')};
   const label=name=>page.getByRole('checkbox',{name:'Chọn đề '+name,exact:true}).filter({visible:true});
   const confirm=()=>page.once('dialog',d=>d.accept());
   const singleDelete=()=>page.getByTitle(viewport.width>768?'Xóa đề thi':'Xóa đề',{exact:true}).filter({visible:true});
   const responseFor=(method,action)=>page.waitForResponse(res=>res.url().includes('/api/admin/exams')&&res.request().method()===method&&(!action||res.request().postDataJSON()?.action===action));
   await searchBy(single);await label(single).waitFor();
   const listed=await list(),old=listed.find(e=>e.id===single).editRevision;assert.match(old,/^[a-f0-9]{64}$/);
   await revise(single);
   let pending=responseFor('DELETE');confirm();await singleDelete().click();r=await pending;
   assert.equal(r.status(),409,await r.text());assert.equal(r.request().headers()['x-exam-edit-revision'],old);assert.ok(await row(single));
   await label(single+' revised').waitFor();
   pending=responseFor('DELETE');confirm();await singleDelete().click();r=await pending;assert.equal(r.status(),200,await r.text());
   await label(single+' revised').waitFor({state:'hidden'});assert.equal(await row(single),null);
   await searchBy(prefix);await label(a).waitFor();await label(b).waitFor();
   await label(a).check();await label(b).check();
   const before=await list();await revise(b);
   pending=responseFor('POST','bulk_delete');confirm();await page.getByRole('button',{name:'Xóa đã chọn'}).click();r=await pending;
   assert.equal(r.status(),409,await r.text());assert.deepEqual(r.request().postDataJSON().editRevisions,[a,b].map(id=>({id,revision:before.find(e=>e.id===id).editRevision})));
   assert.ok(await row(a));assert.ok(await row(b));await label(b+' revised').waitFor();
   assert.equal(await label(a).isChecked(),false);assert.equal(await label(b+' revised').isChecked(),false);
   await label(a).check();await label(used).check();
   pending=responseFor('POST','bulk_delete');confirm();await page.getByRole('button',{name:'Xóa đã chọn'}).click();r=await pending;
   assert.equal(r.status(),409,await r.text());assert.ok(await row(a));assert.ok(await row(used));assert.deepEqual(await prisma.submission.findUnique({where:{id:sub.id}}),grade);
   await label(used).uncheck();await label(b+' revised').check();
   pending=responseFor('POST','bulk_delete');confirm();await page.getByRole('button',{name:'Xóa đã chọn'}).click();r=await pending;
   assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).count,2);
   await label(a).waitFor({state:'hidden'});assert.equal(await row(a),null);assert.equal(await row(b),null);assert.ok(await row(used));
   assert.deepEqual(await prisma.submission.findUnique({where:{id:sub.id}}),grade);
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'admin single/bulk stale confirmations refused, selection cleared on reload, current empty papers deleted together, submitted sibling blocks all and original grade retained');
   await teacher.close();await owner.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
