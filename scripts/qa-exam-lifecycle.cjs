// Production-like disposable PostgreSQL only.
const assert=require('node:assert/strict'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/classroom',id='qa-exam-lifecycle';
const db=new URL(process.env.DATABASE_URL);assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/zenox_qa_classroom');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const t=await browser.newContext({viewport:{width:1280,height:800}}),s=await browser.newContext({viewport:{width:390,height:844}});
 async function post(ctx,path,data){const r=await ctx.request.post(base+path,{data});assert.equal(r.status(),200,await r.text());return await r.json();}
 const teacher=(await post(t,'/api/auth/register',{phone:'0964400031',fullName:'QA Lifecycle teacher',password:'QA-Life-12345'})).user;
 const student=(await post(s,'/api/auth/register',{phone:'0964400032',fullName:'QA Lifecycle student',password:'QA-Life-12345'})).user;
 await post(t,route,{action:'set_role',role:'teacher'});await post(s,route,{action:'set_role',role:'student'});
 const question={id:1,type:'multiple_choice',content:'Original QA?',rawText:'QA',score:10,options:[{key:'A',content:'A choice'},{key:'B',content:'B choice'}],correctAnswer:'A'};
 await post(t,'/api/exams',{publish:true,exam:{id,title:'Lifecycle QA',durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[question]}});
 const cls=await post(t,route,{action:'create_class',name:'QA independent class'});
 const ws=await (await t.request.get(base+route)).json();
 const joined=await post(s,route,{action:'request_join',joinCode:ws.classes.find(c=>c.id===cls.id).join_code});
 await post(t,route,{action:'approve_join',requestId:joined.requestId});
 const assignment=await post(t,route,{action:'assign',classId:cls.id,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+3600000).toISOString()});
 const oldResponse=await (await t.request.get(base+'/api/exams/'+id)).json(),oldPaper=oldResponse.exam;
 const attemptId=require('node:crypto').randomUUID();
 const guest=await browser.newContext();
 const entry=await guest.request.get(base+'/exam/'+id+'?retry=true',{maxRedirects:0});
 assert.equal(entry.status(),307);
 assert.equal(new URL(entry.headers().location,base).searchParams.get('redirect'),'/exam/'+id+'?retry=true');
 for(const headers of [{},{cookie:'azota_token=expired'}]){
   assert.equal((await guest.request.get(base+'/api/exams/'+id,{headers})).status(),401);
   for(const path of ['/api/exams/'+id+'/attempt','/api/submissions','/api/auth/exam-access']){
     assert.equal((await guest.request.post(base+path,{headers,data:{id,examId:id,examVersion:oldResponse.examVersion,attemptId,answers:{1:'A'}}})).status(),401,path);
   }
 }
 await guest.close();
 console.log('PASS guest and invalid-session blocks, login return URL');
 const lease=await post(s,'/api/exams/'+id+'/attempt',{attemptId,examVersion:oldResponse.examVersion,expectedUserId:student.id});
 const old=(await post(s,'/api/submissions',{examId:id,answers:{1:'A'}})).submission;assert.equal(old.score,10);
 const edited=await t.request.put(base+'/api/exams/'+id,{data:{editRevision:oldPaper.editRevision,preserveHistory:true,questions:[{...question,content:'Updated QA?',correctAnswer:'B'}]}});
 assert.equal(edited.status(),200,await edited.text());
 const latest=(await (await t.request.get(base+'/api/exams/'+id)).json()).exam;
 const stillRunning=(await post(s,'/api/submissions',{examId:id,attemptId,examVersion:oldResponse.examVersion,attemptToken:lease.attemptToken,expectedUserId:student.id,answers:{1:'A'}})).submission;assert.equal(stillRunning.score,10);
 const newer=(await post(s,'/api/submissions',{examId:id,answers:{1:'B'}})).submission;assert.equal(newer.score,10);
 const oldReview=await (await s.request.get(base+'/api/submissions/'+old.id)).json();
 const newReview=await (await s.request.get(base+'/api/submissions/'+newer.id)).json();
 assert.equal(oldReview.exam.questions[0].correctAnswer,'A');assert.equal(oldReview.submission.score,10);assert.equal(newReview.exam.questions[0].correctAnswer,'B');
 const grades=await (await t.request.get(base+'/api/submissions?examId='+id+'&includePaper=true')).json();
 assert.equal(grades.submissions.length,3);assert.ok(grades.papers[grades.submissions.find(x=>x.id===old.id).paperId]);
 const dashboard=await (await t.request.get(base+'/api/teacher/dashboard')).json();assert.equal(dashboard.actorId,teacher.id);assert.equal(dashboard.metrics.weekly,3);assert.equal(dashboard.classes[0].students,1);
 const page=await t.newPage();await page.goto(base+'/teacher/dashboard');await page.getByRole('heading',{name:'Chào, QA Lifecycle teacher'}).waitFor();
 await page.getByText('QA independent class',{exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.setViewportSize({width:1280,height:800});
 const comparison=await post(t,route,{action:'create_class',name:'QA second managed class'});
 await page.reload();await page.getByRole('link',{name:/QA second managed class/}).waitFor();
 await page.getByRole('link',{name:/QA independent class/}).click();
 await page.getByLabel('Lớp đang chọn').waitFor();assert.equal(await page.getByLabel('Lớp đang chọn').inputValue(),cls.id);
 await page.getByLabel('Lớp đang chọn').selectOption(comparison.id);assert.equal(await page.getByLabel('Lớp đang chọn').inputValue(),comparison.id);
 await page.getByLabel('Lớp đang chọn').selectOption(cls.id);
 await page.getByRole('heading',{name:'Giao đề cho lớp'}).waitFor();
 for(const width of [390,1280]){await page.setViewportSize({width,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Classroom overflow '+width);}

 const oldCount=await t.request.delete(base+'/api/exams/'+id,{headers:{'x-exam-edit-revision':latest.editRevision,'x-zenox-confirm-purge-count':'1'}});assert.equal(oldCount.status(),409,await oldCount.text());
 const denied=await s.request.delete(base+'/api/exams/'+id,{headers:{'x-exam-edit-revision':latest.editRevision,'x-zenox-confirm-purge-count':'3'}});assert.equal(denied.status(),403,await denied.text());
 await page.goto(base+'/teacher/exams');const card=page.locator('div.group').filter({has:page.getByRole('heading',{name:'Lifecycle QA',exact:true})});
 await card.waitFor();assert.equal(await page.getByRole('button',{name:'Dạng thẻ'}).getAttribute('aria-pressed'),'true');
  await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Exam cards mobile overflow');await page.setViewportSize({width:1280,height:800});
  await page.getByRole('button',{name:'Dạng danh sách'}).click();assert.equal(await page.getByRole('button',{name:'Dạng danh sách'}).getAttribute('aria-pressed'),'true');await card.waitFor();
 await page.getByRole('button',{name:'Dạng thẻ'}).click();assert.equal(await page.getByRole('button',{name:'Dạng thẻ'}).getAttribute('aria-pressed'),'true');await card.waitFor();
 await page.getByRole('button',{name:'Dạng danh sách'}).click();await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Exam list mobile overflow');await page.setViewportSize({width:1280,height:800});

 await page.goto(base+'/teacher/edit/'+id);const editor=page.locator('.zx-question-editor').first();await editor.waitFor();
 const audio=editor.getByRole('button',{name:'Thêm âm thanh (tùy chọn)'});assert.equal(await audio.getAttribute('aria-expanded'),'false');await audio.click();await editor.getByPlaceholder('Đường dẫn tệp âm thanh (HTTPS)').waitFor();await audio.click();assert.equal(await editor.getByPlaceholder('Đường dẫn tệp âm thanh (HTTPS)').count(),0);
 const content=editor.getByLabel('Nội dung câu 1');const original=await content.inputValue();await content.focus();await content.press('End');await editor.getByLabel('Chèn công thức').selectOption({label:'Phân số'});assert.ok((await content.inputValue()).includes('\\frac{a}{b}'));await editor.locator('.katex').first().waitFor();
 await content.fill(original);await page.getByLabel('Đi tới câu hỏi').selectOption({label:'Câu 1 · Trắc nghiệm'});
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Editor mobile overflow');await page.setViewportSize({width:1280,height:800});
 console.log('PASS editor optional audio, formula insertion and actual preview, mobile fit');
 await page.goto(base+'/teacher/exams');await card.waitFor();
 await card.getByRole('button',{name:'Xóa đề thi'}).click();
 const dialog=page.getByRole('dialog',{name:'Xác nhận xóa đề thi?'});await dialog.waitFor();assert.ok(await dialog.getByRole('button',{name:'Xóa vĩnh viễn'}).isDisabled());
 await dialog.getByLabel('Nhập XÓA để xác nhận').fill('XÓA');
 const pending=page.waitForResponse(r=>r.url().endsWith('/api/exams/'+id)&&r.request().method()==='DELETE');
 await dialog.getByRole('button',{name:'Xóa vĩnh viễn'}).click();const removed=await pending;assert.equal(removed.status(),200,await removed.text());await dialog.waitFor({state:'hidden'});
 assert.equal((await s.request.get(base+'/api/submissions/'+old.id)).status(),404);
 assert.equal((await t.request.get(base+'/api/exams/'+id)).status(),404);
 const started=(await post(s,route,{action:'start',assignmentId:assignment.id})).attempt;
 const result=await post(s,route,{action:'submit',attemptId:started.id,answers:{1:'A'}});assert.equal(result.result.score,10);
 const book=await post(t,route,{action:'gradebook',assignmentId:assignment.id});assert.equal(book.rows[0].score,10);
 console.log('PASS versioned historical review, revision-safe confirmed purge, dashboard and independent Classroom grade');
 const auditPath='/api/admin/exam-ip';
 for(const ctx of [s,t])assert.equal((await ctx.request.post(base+auditPath,{data:{query:''}})).status(),403);
 const admin=await browser.newContext();
 await post(admin,'/api/auth/login',{identifier:'0964400051',password:'QA-Shell-12345'});
 const events=(await post(admin,auditPath,{query:'0964400032'})).events;
 assert.deepEqual([...new Set(events.map(e=>e.kind))].sort(),['class_start','class_submit','exam_start','exam_submit']);
 assert.ok(events.every(e=>e.ip===null),'No trusted edge on localhost');
 assert.ok(events.some(e=>e.kind==='exam_submit'&&e.code));
 const fixtureDb=new (require('@prisma/client').PrismaClient)();
 try {
   await fixtureDb.$executeRaw`UPDATE public.zenox_exam_ip_events SET client_ip='2001:db8::52'::inet WHERE actor_id=${student.id} AND event_kind='class_submit'`;
   const matching=await post(admin,auditPath,{query:'2001:db8::52'});
   assert.equal(matching.events.length,1);
   assert.equal(matching.events[0].ip,'2001:db8::52');
 } finally {await fixtureDb.$disconnect();}
 const ui=await admin.newPage();
 await ui.goto(base+'/admin');
 await ui.getByRole('button',{name:/^Bài nộp( |$)/}).click();
 await ui.locator('summary').filter({hasText:'Nhật ký IP làm bài'}).click();
 await ui.getByLabel('Tìm nhật ký IP').fill('0964400032');
 await ui.getByRole('button',{name:'Tra cứu',exact:true}).click();
 await ui.locator('details').getByText('QA Lifecycle student',{exact:true}).first().waitFor();
 console.log('PASS private exam and Classroom IP history with admin-only search');
 await admin.close();await t.close();await s.close();
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
