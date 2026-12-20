// Disposable PostgreSQL/localhost only, synthetic accounts and papers.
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
   const tag=String(viewport.width).padStart(5,'0'),prefix='qa-admin-visibility-'+tag,ownerPhone='09542'+tag;
   const [single,a,b,bad]=['single','a','b','bad'].map(x=>prefix+'-'+x);
   const reg=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text())};
   await reg(owner,ownerPhone,'QA Visibility Owner');await reg(teacher,'09543'+tag,'QA Visibility Teacher');
   await prisma.user.update({where:{phone:ownerPhone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:ownerPhone,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());
   for(const id of [single,a,b,bad]){
    const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),settings:{showResultAfterSubmit:'hidden',password:'qa-local-pin'},questions:[{id:1,type:'multiple_choice',content:'QA Publish?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
    r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   }
   // Simulate a historical invalid stored paper, never a real account.
   await prisma.exam.update({where:{id:bad},data:{questionsJson:'[]',totalQuestions:0}});
   const row=id=>prisma.exam.findUnique({where:{id}});
   const assertVisibilityOnly=(actual,previous,isPublic)=>{
    const {updatedAt,...rest}=actual;const {updatedAt:before,...expected}=previous;
    assert.ok(updatedAt>=before);assert.deepEqual(rest,{...expected,isPublic});
   };
   const singleOriginal=await row(single),badOriginal=await row(bad);
   const revise=async id=>{
    const get=await teacher.request.get(base+'/api/exams/'+id);assert.equal(get.status(),200,await get.text());
    const e=(await get.json()).exam;
    const updated=await teacher.request.put(base+'/api/exams/'+id,{data:{title:id+' revised',editRevision:e.editRevision}});assert.equal(updated.status(),200,await updated.text());
   };
   const page=await owner.newPage();await page.goto(base+'/admin');await page.getByRole('button',{name:/^Đề thi/}).first().click();
   const search=page.getByPlaceholder('Tìm theo Tiêu đề, Mã đề thi hoặc Tên giáo viên...');
   await search.fill(prefix);await search.press('Enter');
   const label=name=>page.getByRole('checkbox',{name:'Chọn đề '+name,exact:true}).filter({visible:true});
   const publish=name=>page.getByRole('button',{name:'Công khai đề '+name,exact:true}).filter({visible:true});
   const hide=name=>page.getByRole('button',{name:'Chuyển đề '+name+' sang riêng tư',exact:true}).filter({visible:true});
   const confirm=()=>page.once('dialog',d=>d.accept());
   const pending=(method,action)=>page.waitForResponse(res=>res.url().includes('/api/admin/exams')&&res.request().method()===method&&(!action||res.request().postDataJSON()?.action===action));
   await publish(single).waitFor();
   let wait=pending('PATCH');confirm();await publish(single).click();r=await wait;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().isPublic,true);assert.match(r.request().postDataJSON().editRevision,/^[a-f0-9]{64}$/);
   assertVisibilityOnly(await row(single),singleOriginal,true);assert.equal((await guest.request.get(base+'/api/exams/'+single)).status(),200);
   await hide(single).waitFor();wait=pending('PATCH');await hide(single).click();r=await wait;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().isPublic,false);assertVisibilityOnly(await row(single),singleOriginal,false);assert.equal((await guest.request.get(base+'/api/exams/'+single)).status(),403);
   await publish(single).waitFor();await revise(single);
   wait=pending('PATCH');confirm();await publish(single).click();r=await wait;assert.equal(r.status(),409,await r.text());assert.equal((await row(single)).isPublic,false);
   await publish(single+' revised').waitFor();
   await label(a).check();await label(bad).check();
   wait=pending('POST','bulk_visibility');confirm();await page.getByRole('button',{name:'Công khai tất cả'}).click();r=await wait;assert.equal(r.status(),400,await r.text());assert.equal((await row(a)).isPublic,false);assert.deepEqual(await row(bad),badOriginal);
   await label(bad).uncheck();await label(b).check();await revise(b);
   wait=pending('POST','bulk_visibility');confirm();await page.getByRole('button',{name:'Công khai tất cả'}).click();r=await wait;assert.equal(r.status(),409,await r.text());assert.equal((await row(a)).isPublic,false);assert.equal((await row(b)).isPublic,false);
   await label(b+' revised').waitFor();assert.equal(await label(a).isChecked(),false);
   const beforeA=await row(a),beforeB=await row(b);
   await label(a).check();await label(b+' revised').check();
   wait=pending('POST','bulk_visibility');confirm();await page.getByRole('button',{name:'Công khai tất cả'}).click();r=await wait;assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).count,2);
   assertVisibilityOnly(await row(a),beforeA,true);assertVisibilityOnly(await row(b),beforeB,true);
   await hide(a).waitFor();await hide(b+' revised').waitFor();
   await label(a).check();await label(b+' revised').check();
   wait=pending('POST','bulk_visibility');await page.getByRole('button',{name:'Chuyển riêng tư'}).click();r=await wait;assert.equal(r.status(),200,await r.text());
   assertVisibilityOnly(await row(a),beforeA,false);assertVisibilityOnly(await row(b),beforeB,false);assert.deepEqual(await row(bad),badOriginal);
   const updateBad=await teacher.request.put(base+'/api/exams/'+bad,{data:{isPublic:true}});assert.equal(updateBad.status(),400,await updateBad.text());
   const adminBad=await owner.request.put(base+'/api/admin/exams',{data:{examId:bad,isPublic:true}});assert.equal(adminBad.status(),400,await adminBad.text());
   assert.deepEqual(await row(bad),badOriginal);
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'admin publish/hide works, stale single/bulk refused, invalid sibling blocks all, valid bulk changes only visibility, malformed teacher/admin PUT publication refused');
   await teacher.close();await owner.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
