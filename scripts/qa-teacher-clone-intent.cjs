// Synthetic disposable localhost only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const {randomUUID}=require('node:crypto');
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
   const ctx=await browser.newContext({viewport}),tag=String(viewport.width).padStart(5,'0'),phone='09755'+tag,id='qa-clone-intent-'+tag;
   let r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Intent Teacher',password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());
   const actor=await prisma.user.findUnique({where:{phone}}),key='zenox:clone-intent:1:'+actor.id;
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA Intent?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const original=await prisma.exam.findUnique({where:{id}});
   const page=await ctx.newPage();await page.goto(base+'/teacher/exams');
   const search=page.getByPlaceholder('Tìm kiếm theo tiêu đề hoặc mã đề...');await search.fill(id);
   await page.getByRole('heading',{name:id,exact:true}).waitFor();
   const clone=page.getByRole('button',{name:'Nhân bản',exact:true});
   let first,requests=0,firstBody,firstRevision;
   await page.route('**/api/exams/'+id,async route=>{
    if(route.request().method()!=='POST')return route.continue();
    requests++;firstBody=route.request().postDataJSON();firstRevision=route.request().headers()['x-exam-edit-revision'];
    const response=await route.fetch();assert.equal(response.status(),200,await response.text());first=await response.json();
    await route.abort('failed');
   });
   const failed=page.waitForEvent('requestfailed',{predicate:req=>req.url().endsWith('/api/exams/'+id)&&req.method()==='POST'});
   await clone.evaluate(el=>{el.click();el.click()});
   await failed;await page.getByText('Chưa xác nhận được bản sao. Thử xác nhận lại cùng yêu cầu.').waitFor();
   assert.equal(requests,1);assert.equal(first.alreadyCloned,false);
   const count=()=>prisma.exam.count({where:{authorId:actor.id,title:id+' (Bản sao)'}});
   assert.equal(await count(),1);
   const copyRow=await prisma.exam.findUnique({where:{id:first.exam.id}});
   const frozen=await page.evaluate(key=>sessionStorage.getItem(key),key);
   assert.equal(JSON.parse(frozen).requestId,firstBody.requestId);assert.equal(JSON.parse(frozen).revision,firstRevision);
   await page.unrouteAll({behavior:'wait'});await page.reload();
   await page.getByText('Chưa xác nhận được bản sao. Yêu cầu cũ được giữ để tránh tạo trùng.').waitFor();
   assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),key),frozen);
   const confirmed=page.waitForResponse(res=>res.url().endsWith('/api/exams/'+id)&&res.request().method()==='POST');
   await page.getByRole('button',{name:'Thử xác nhận bản sao'}).click();r=await confirmed;
   assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON(),firstBody);
   const retry=await r.json();assert.equal(retry.alreadyCloned,true);assert.equal(retry.exam.id,first.exam.id);
   await page.getByText(/Đã xác nhận bản sao:/).waitFor();
   assert.equal(await count(),1);assert.deepEqual(await prisma.exam.findUnique({where:{id:first.exam.id}}),copyRow);
   assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),key),null);
   const requestId=randomUUID(),data={action:'clone',requestId},headers={'x-exam-edit-revision':firstRevision,'x-zenox-expected-user':actor.id};
   const results=await Promise.all([ctx.request.post(base+'/api/exams/'+id,{data,headers}),ctx.request.post(base+'/api/exams/'+id,{data,headers})]);
   for(const response of results)assert.equal(response.status(),200,await response.text());
   const both=await Promise.all(results.map(response=>response.json()));
   assert.equal(both[0].exam.id,both[1].exam.id);assert.notEqual(both[0].exam.id,first.exam.id);
   assert.deepEqual(both.map(x=>x.alreadyCloned).sort(),[false,true]);assert.equal(await count(),2);
   assert.deepEqual(await prisma.exam.findUnique({where:{id}}),original);
   assert.equal(await prisma.submission.count({where:{examId:{in:[first.exam.id,both[0].exam.id]}}}),0);
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'double-click only one POST; lost response reload confirms same clone; concurrent retries share new destination; source untouched and zero submissions');
   await ctx.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(error=>{console.error(error);process.exitCode=1});
