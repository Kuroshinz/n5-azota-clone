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
   const tag=String(viewport.width).padStart(5,'0'),prefix='QA submission delete '+tag,phone='09570'+tag;
   const register=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());return (await r.json()).user};
   await register(owner,phone,'QA submission deletion owner');await prisma.user.update({where:{phone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:phone,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());
   await register(student,'09571'+tag,prefix+' student');
   const examId='qa-submission-delete-'+tag;
   const exam={id:examId,title:prefix+' exam',totalQuestions:1,durationMinutes:20,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   r=await owner.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const submit=async answer=>{const r=await student.request.post(base+'/api/submissions',{data:{examId,attemptId:require('node:crypto').randomUUID(),answers:{1:answer}}});assert.equal(r.status(),200,await r.text());return (await r.json()).submission};
   const target=await submit('A'),sibling=await submit('B');
   const row=id=>prisma.submission.findUnique({where:{id}});
   const siblingBefore=await row(sibling.id);
   await prisma.submission.update({where:{id:target.id},data:{studentName:prefix+' target'}});
   const list=async()=>{const r=await owner.request.get(base+'/api/admin/submissions?q='+encodeURIComponent(prefix));assert.equal(r.status(),200,await r.text());const l=(await r.json()).submissions;assert.ok(l.every(x=>!('answersJson' in x)));return l};
   const old=(await list()).find(x=>x.id===target.id).editRevision;assert.match(old,/^[a-f0-9]{64}$/);
   const api=base+'/api/admin/submissions?id='+encodeURIComponent(target.id);
   assert.equal((await guest.request.delete(api,{headers:{'x-submission-edit-revision':old}})).status(),401);
   assert.equal((await student.request.delete(api,{headers:{'x-submission-edit-revision':old}})).status(),403);
   assert.equal((await owner.request.delete(api)).status(),409);
   const page=await owner.newPage();await page.goto(base+'/admin');await page.getByRole('button',{name:/^Bài nộp/}).first().click();
   const search=page.getByPlaceholder('Tìm theo Tên thí sinh, Số điện thoại hoặc Tên đề thi...');
   await search.fill(prefix+' target');let pending=page.waitForResponse(r=>r.request().method()==='GET'&&r.url().includes('/api/admin/submissions?')&&new URL(r.url()).searchParams.get('q')===prefix+' target');await search.press('Enter');assert.equal((await pending).status(),200);
   const action=page.getByTitle('Xóa bài nộp',{exact:true}).filter({visible:true});
   await action.waitFor();
   const revised=await prisma.submission.update({where:{id:target.id},data:{score:7}});
   const response=()=>page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url()===api);
   const confirm=score=>page.once('dialog',async d=>{assert.match(d.message(),/Xóa vĩnh viễn bài nộp/);assert.ok(d.message().includes(prefix+' target'));assert.ok(d.message().includes('Điểm: '+score+'/'));await d.accept()});
   pending=response();confirm(10);await action.click();r=await pending;assert.equal(r.status(),409,await r.text());assert.equal(r.request().headers()['x-submission-edit-revision'],old);
   assert.deepEqual(await row(target.id),revised);assert.deepEqual(await row(sibling.id),siblingBefore);
   await page.getByText('7 / 10 đ',{exact:true}).filter({visible:true}).waitFor();
   const fresh=(await list()).find(x=>x.id===target.id).editRevision;assert.notEqual(fresh,old);
   pending=response();confirm(7);await action.click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal(r.request().headers()['x-submission-edit-revision'],fresh);
   await action.waitFor({state:'hidden'});assert.equal(await row(target.id),null);assert.deepEqual(await row(sibling.id),siblingBefore);
   assert.equal((await guest.request.get(base+'/api/submissions/'+sibling.id)).status(),403);
   assert.equal((await student.request.get(base+'/api/submissions/'+sibling.id)).status(),200);
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'missing and stale confirmation refused; current confirmation deletes only target, sibling result preserved and private, no overflow');
   await owner.close();await student.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
