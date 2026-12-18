// Strictly disposable local QA. Simulates one corrupt historical answers JSON record.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3109);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/zenox_qa_delete');
const prisma=new PrismaClient();
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const owner=await browser.newContext({viewport}),teacher=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-legacy-answers-'+tag,name='QA Answers '+tag,phone='09697'+tag;
   const register=async(ctx,phone,fullName)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password:'FakeLocal-12345'}});assert.equal(r.status(),200,await r.text());};
   await register(owner,phone,'QA Owner');await prisma.user.update({where:{phone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:phone,password:'FakeLocal-12345'}});assert.equal(r.status(),200,await r.text());
   await register(teacher,'09698'+tag,'QA Legacy Teacher');
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA telemetry?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const data={examId:id,attemptId:require('node:crypto').randomUUID(),studentName:name,answers:{1:'A'},proctoringReport:{outScreenCount:0,fullscreenExitCount:0,totalOutDurationSeconds:0,events:[]}};
   r=await guest.request.post(base+'/api/submissions',{data});assert.equal(r.status(),200,await r.text());const sub=(await r.json()).submission;
   await prisma.submission.update({where:{id:sub.id},data:{answersJson:'{bad json'}});
   r=await guest.request.post(base+'/api/submissions',{data});assert.equal(r.status(),200,await r.text());const retry=(await r.json()).submission;assert.equal(retry.id,sub.id);assert.equal(retry.score,10);assert.equal(retry.answersUnavailable,true);
   const list=await teacher.request.get(base+'/api/submissions?examId='+id);assert.equal(list.status(),200,await list.text());assert.equal((await list.json()).submissions.find(s=>s.id===sub.id).answersUnavailable,true);
   const detail=await owner.request.get(base+'/api/admin/submissions?id='+sub.id);assert.equal(detail.status(),200,await detail.text());const old=(await detail.json()).submission;assert.equal(old.score,10);assert.equal(old.answersUnavailable,true);
   const stats=await owner.request.get(base+'/api/admin/stats');assert.equal(stats.status(),200,await stats.text());
   const p=await owner.newPage();await p.goto(base+'/admin');await p.getByRole('button',{name:/Bài nộp/}).first().click();
   await p.getByText(name,{exact:false}).filter({visible:true}).first().waitFor();
   
   await p.locator('button[title^="Xem chi tiết bài làm"]:visible').first().click();
   await p.getByText('Chưa đọc được dữ liệu câu trả lời đã lưu. Điểm đã ghi nhận không thay đổi.',{exact:true}).waitFor();
   const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Admin overflow '+sw+' '+w);
   assert.equal((await prisma.submission.findUnique({where:{id:sub.id}})).answersJson,'{bad json');
   const learner=await guest.newPage();await learner.goto(base+'/exam/'+id+'/result/'+sub.id);await learner.getByText('10.00',{exact:true}).first().waitFor();await learner.getByText('Chưa đọc được dữ liệu câu trả lời đã lưu. Điểm đã ghi nhận không thay đổi. Hãy liên hệ giáo viên để kiểm tra.',{exact:true}).waitFor();assert.equal(await learner.getByText('Câu đúng',{exact:true}).count(),0);
   const gradebook=await teacher.newPage();await gradebook.goto(base+'/teacher/submissions/'+id);await gradebook.getByText(name,{exact:false}).first().click();await gradebook.getByText('Chưa đọc được dữ liệu câu trả lời đã lưu. Điểm đã ghi nhận không thay đổi.',{exact:true}).waitFor();assert.equal(await gradebook.getByText('Chưa trả lời',{exact:true}).count(),0);
   for(const testPage of [learner,gradebook]){const [sw,w]=await testPage.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Answer corruption screen overflow '+sw+' '+w);}
   console.log('PASS',viewport,'historical corrupt answers flagged on learner, teacher and admin; score unchanged, retry same ID and stored data unchanged');
   await owner.close();await teacher.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
