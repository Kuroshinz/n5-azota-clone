// Synthetic disposable localhost only; no production database access.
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
   const tag=String(viewport.width).padStart(5,'0'),id='qa-clone-'+tag,ownerPhone='09537'+tag;
   const reg=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());};
   await reg(teacher,'09538'+tag,'QA Clone Teacher');await reg(owner,ownerPhone,'QA Clone Owner');
   await prisma.user.update({where:{phone:ownerPhone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:ownerPhone,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),settings:{showResultAfterSubmit:'hidden'},questions:[{id:1,type:'multiple_choice',content:'QA Clone?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   r=await guest.request.post(base+'/api/submissions',{data:{examId:id,attemptId:require('node:crypto').randomUUID(),studentName:'QA Guest',answers:{1:'A'}}});assert.equal(r.status(),200,await r.text());
   const sub=(await r.json()).submission;
   const startTime=new Date(Date.now()-120*60*1000).toISOString(),endTime=new Date(Date.now()-60*60*1000).toISOString();
   r=await teacher.request.put(base+'/api/exams/'+id,{data:{settings:{password:'local-pin',startTime,endTime}}});assert.equal(r.status(),200,await r.text());
   const original=await prisma.exam.findUnique({where:{id}}),grade=await prisma.submission.findUnique({where:{id:sub.id}}),sourceSettings=JSON.parse(original.settingsJson);
   assert.equal(grade.score,10);
   const page=await teacher.newPage();await page.goto(base+'/teacher/exams');
   await page.getByPlaceholder('Tìm kiếm theo tiêu đề hoặc mã đề...').fill(id);
   await page.getByRole('heading',{name:id,exact:true}).waitFor();
   await page.getByLabel('Loại đề').selectOption('public');
   const pending=page.waitForResponse(res=>res.url().endsWith('/api/exams/'+id)&&res.request().method()==='POST');
   // Simulate refresh failure after confirmed creation; the copy must be visible.
   await page.route('**/api/exams',async route=>{if(route.request().method()==='GET')await route.fulfill({status:503,contentType:'application/json',body:'{"success":false}'});else await route.continue()});
   await page.getByRole('button',{name:'Nhân bản',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   const copy=(await r.json()).exam;assert.equal(copy.isPublic,false);assert.equal(copy.submissionCount,0);
   await page.getByRole('heading',{name:copy.title,exact:true}).waitFor();await page.getByText(/Đã tạo bản sao riêng tư/).waitFor();
   assert.equal(await page.getByLabel('Loại đề').inputValue(),'all');assert.equal(await page.getByPlaceholder('Tìm kiếm theo tiêu đề hoặc mã đề...').inputValue(),copy.title);
   await page.unroute('**/api/exams');
   const copyRow=await prisma.exam.findUnique({where:{id:copy.id}}),copySettings=JSON.parse(copyRow.settingsJson);
   assert.equal(copyRow.questionsJson,original.questionsJson);assert.equal(copyRow.authorId,original.authorId);assert.equal(copySettings.pinDigest,sourceSettings.pinDigest);assert.equal(copySettings.showResultAfterSubmit,'hidden');assert.equal(copySettings.startTime,undefined);assert.equal(copySettings.endTime,undefined);
   assert.equal((await guest.request.get(base+'/api/exams/'+copy.id)).status(),403);
   assert.equal(await prisma.submission.count({where:{examId:copy.id}}),0);
   // Admin alias uses the same snapshot/visibility/schedule policy.
   r=await owner.request.post(base+'/api/admin/exams',{data:{action:'clone',examId:id}});assert.equal(r.status(),200,await r.text());
   const adminCopy=(await r.json()).exam;assert.notEqual(adminCopy.id,copy.id);assert.equal(adminCopy.isPublic,false);assert.equal(adminCopy.authorId,original.authorId);assert.equal(adminCopy.settings.startTime,undefined);
   assert.equal((await guest.request.get(base+'/api/exams/'+adminCopy.id)).status(),403);
   assert.deepEqual(await prisma.exam.findUnique({where:{id}}),original);assert.deepEqual(await prisma.submission.findUnique({where:{id:sub.id}}),grade);
   // Explicit publication still leaves the copy locked with copied PIN, never reuses source tickets.
   r=await teacher.request.put(base+'/api/exams/'+copy.id,{data:{isPublic:true,editRevision:copy.editRevision}});assert.equal(r.status(),200,await r.text());
   r=await guest.request.get(base+'/api/exams/'+copy.id);assert.equal((await r.json()).locked,true);
   r=await guest.request.post(base+'/api/auth/exam-access',{data:{id,pin:'local-pin'}});assert.equal(r.status(),200);
   const sourceTicket=(await r.json()).ticket;
   r=await guest.request.get(base+'/api/exams/'+copy.id,{headers:{'x-exam-ticket':sourceTicket}});assert.equal((await r.json()).locked,true);
   r=await guest.request.post(base+'/api/auth/exam-access',{data:{id:copy.id,pin:'local-pin'}});assert.equal(r.status(),200);
   r=await guest.request.get(base+'/api/exams/'+copy.id,{headers:{'x-exam-ticket':(await r.json()).ticket}});const paper=(await r.json()).exam;assert.equal(paper.questions.length,1);assert.equal(paper.questions[0].correctAnswer,undefined);
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'teacher and admin clone private, old schedule cleared, PIN/hidden policy retained, new ID and zero grades, confirmed copy survives list failure, source grade untouched, explicit publish locks new paper');
   await teacher.close();await owner.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
