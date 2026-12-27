// QA-only disposable database. Keep pasted text and allow correction before submit.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/qa/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_classroom');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),student=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-class-answer-bound-'+tag;
  for(const [ctx,phone] of [[teacher,'09394'+tag],[student,'09395'+tag]]){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Class Answer Boundary',password:'QA-Class-12345'}});assert.equal(r.status(),200,await r.text());}
  const action=async(ctx,data)=>{const r=await ctx.request.post(base+route,{data});assert.equal(r.status(),200,await r.text());return r.json();};
  const classId=(await action(teacher,{action:'create_class',name:'QA class answer '+tag})).id;
  const workspace=await (await teacher.request.get(base+route)).json(),joinCode=workspace.classes.find(c=>c.id===classId).join_code;
  const requestId=(await action(student,{action:'request_join',joinCode})).requestId;await action(teacher,{action:'approve_join',requestId});
  const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'short_answer',rawText:'QA',content:'QA short classroom',score:10,options:[],acceptedAnswers:['12']}]};
  let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
  const assignmentId=(await action(teacher,{action:'assign',classId,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()})).id;
  const p=await student.newPage();await p.goto(base+'/qa/classroom');const card=p.locator('article').filter({has:p.getByText(id,{exact:true})});
  const wait=kind=>p.waitForResponse(r=>r.url().endsWith(route)&&r.request().method()==='POST'&&r.request().postDataJSON().action===kind);
  let pending=wait('start');await card.getByRole('button',{name:'Bắt đầu bài giao'}).click();r=await pending;assert.equal(r.status(),200,await r.text());const attempt=(await r.json()).attempt;
  const key='zenox:qa-classroom:'+attempt.actorId+':'+attempt.id,read=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const input=p.getByRole('textbox',{name:'Trả lời câu 1',exact:true}),submit=p.getByRole('button',{name:'Nộp bài giao',exact:true}),warning=p.getByText('Bài giao có câu trả lời vượt giới hạn',{exact:false}),huge='á'.repeat(2001);
  await input.fill(huge);await warning.waitFor();assert.equal(await input.inputValue(),huge);assert.equal(await input.getAttribute('aria-invalid'),'true');assert.equal(await submit.isDisabled(),true);
  const saved=await read();assert.deepEqual(saved.answers,{1:huge});assert.equal(saved.pending,false);
  const download=p.waitForEvent('download');await p.getByRole('button',{name:'Tải bản nháp',exact:true}).click();assert.deepEqual(JSON.parse(await fs.readFile(await(await download).path(),'utf8')).answers,{1:huge});
  r=await student.request.post(base+route,{data:{action:'submit',attemptId:attempt.id,answers:{1:huge}}});assert.equal(r.status(),400,await r.text());
  await p.reload();await card.getByRole('button',{name:'Tiếp tục làm bài'}).click();await warning.waitFor();assert.equal(await input.inputValue(),huge);assert.deepEqual(await read(),saved);
  await p.getByRole('button',{name:'Bỏ chọn câu trả lời'}).click();assert.deepEqual((await read()).answers,{});assert.equal(await input.inputValue(),'');
  await input.fill('12');await warning.waitFor({state:'hidden'});const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  pending=wait('submit');await submit.click();r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:'12'});await p.getByText('Đã nộp bài: 10/10 điểm',{exact:true}).waitFor();
  const grade=await action(teacher,{action:'gradebook',assignmentId});assert.equal(grade.rows.length,1);assert.equal(grade.rows[0].score,10);
  console.log('PASS',viewport,'classroom oversized paste preserved in draft/export/reload, clear and correct before exact single grade');
  await teacher.close();await student.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
