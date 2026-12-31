// Disposable PostgreSQL only; verify real API + browser navigation from exam library.
const assert=require('node:assert/strict'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/classroom';
const db=new URL(process.env.DATABASE_URL);assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/zenox_qa_classroom');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const teacher=await browser.newContext({viewport:{width:1280,height:800}}),student=await browser.newContext({viewport:{width:390,height:844}});
 async function post(ctx,path,data){const r=await ctx.request.post(base+path,{data});assert.equal(r.status(),200,await r.text());return r.json();}
 await post(teacher,'/api/auth/register',{phone:'0964400041',fullName:'QA Shuffle teacher',password:'QA-Shuffle-12345'});
 await post(student,'/api/auth/register',{phone:'0964400042',fullName:'QA Shuffle student',password:'QA-Shuffle-12345'});
 await post(teacher,route,{action:'set_role',role:'teacher'});await post(student,route,{action:'set_role',role:'student'});
 const cls=await post(teacher,route,{action:'create_class',name:'QA shuffle class'});
 const id='qa-shuffle-paper',questions=Array.from({length:5},(_,i)=>({id:i+1,type:'multiple_choice',content:'Shuffle '+i,rawText:'QA',score:2,options:[{key:'A',content:'A choice'},{key:'B',content:'B choice'},{key:'C',content:'C choice'},{key:'D',content:'D choice'}],correctAnswer:'A'}));
 await post(teacher,'/api/exams',{publish:true,exam:{id,title:'QA shuffle paper',durationMinutes:20,totalQuestions:questions.length,isPublic:false,createdAt:new Date().toISOString(),questions,settings:{shuffleQuestions:true,shuffleOptions:true,enableProctoring:false,maxViolations:3,showResultAfterSubmit:'score_and_answers'}}});
 const page=await teacher.newPage();await page.goto(base+'/teacher/exams');const row=page.locator('div.group').filter({has:page.getByRole('heading',{name:'QA shuffle paper',exact:true})});
 await row.getByRole('link',{name:'Giao cho lớp'}).click();await page.getByLabel('Đề của tôi').waitFor();assert.equal(await page.getByLabel('Đề của tôi').inputValue(),id);
 assert.ok(await page.getByRole('button',{name:'Giao đề',exact:true}).isDisabled());
 const ws=await (await teacher.request.get(base+route)).json();assert.equal(ws.exams.find(e=>e.id===id).eligibility.ok,true);
 const req=await post(student,route,{action:'request_join',joinCode:ws.classes.find(c=>c.id===cls.id).join_code});await post(teacher,route,{action:'approve_join',requestId:req.requestId});await page.reload();
 await page.getByLabel('Đề của tôi').waitFor();await page.getByLabel('Thời lượng mỗi lượt').fill('30');await page.getByRole('group',{name:'Loại bài giao'}).getByRole('button',{name:/Ôn tập/}).click();await page.getByRole('button',{name:'7 ngày',exact:true}).click();
 await page.getByRole('button',{name:'Giao bài ôn tập',exact:true}).click();await page.getByText('Đã giao đề và lưu phiên bản cố định.',{exact:true}).waitFor();
 const assignment=(await (await teacher.request.get(base+route)).json()).owned.find(a=>a.title==='QA shuffle paper');
 assert.equal(assignment.duration_minutes,30);assert.equal(assignment.attempt_limit,null);assert.equal(assignment.shuffle_questions,true);assert.equal(assignment.shuffle_options,true);
 assert.equal((await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam.durationMinutes,20);
 await page.getByRole('navigation',{name:'Menu lớp học'}).getByRole('button',{name:'Bài giao và sổ điểm',exact:true}).click();await page.getByLabel('Lọc bài giao').selectOption('closed');assert.equal(await page.getByRole('button',{name:'Theo dõi ôn tập'}).count(),0);await page.getByLabel('Lọc bài giao').selectOption('open');await page.getByRole('button',{name:'Theo dõi ôn tập'}).waitFor();
 const first=(await post(student,route,{action:'start',assignmentId:assignment.id})).attempt;
 const same=(await post(student,route,{action:'start',assignmentId:assignment.id})).attempt;
 assert.equal(first.id,same.id);assert.deepEqual(first.questions,same.questions);
 assert.deepEqual(first.questions.map(q=>q.id).sort((a,b)=>a-b),questions.map(q=>q.id));
 assert.ok(first.questions.every(q=>q.correctAnswer===undefined&&q.options.map(o=>o.key).sort().join('')==='ABCD'));
 const answers=Object.fromEntries(questions.map(q=>[q.id,'A']));const result=await post(student,route,{action:'submit',attemptId:first.id,answers});assert.equal(result.result.score,10);
 const review=(await post(student,route,{action:'review',assignmentId:assignment.id})).review;assert.deepEqual(review.questions.map(q=>[q.id,q.options]),first.questions.map(q=>[q.id,q.options]));
 const second=(await post(student,route,{action:'start',assignmentId:assignment.id,retakeFrom:first.id})).attempt;assert.notEqual(first.id,second.id);
 assert.equal((await post(student,route,{action:'submit',attemptId:second.id,answers})).result.score,10);
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 console.log('PASS shuffled source assigned directly from exam library, fixed order on resume/review, per-assignment duration, unlimited retakes, grade preservation and mobile fit');
 await teacher.close();await student.close();
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
