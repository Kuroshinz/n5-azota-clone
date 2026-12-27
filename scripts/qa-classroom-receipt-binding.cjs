// QA-only schema, actual disposable database, synthetic student/teacher.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/qa/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_classroom');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),student=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  for(const [ctx,phone] of [[teacher,'09392'+tag],[student,'09393'+tag]]){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Class Binding',password:'QA-Binding-12345'}});assert.equal(r.status(),200,await r.text());}
  const action=async(ctx,data)=>{const r=await ctx.request.post(base+route,{data});assert.equal(r.status(),200,await r.text());return r.json();};
  const classId=(await action(teacher,{action:'create_class',name:'QA class bind '+tag})).id;
  const workspace=await (await teacher.request.get(base+route)).json(),joinCode=workspace.classes.find(c=>c.id===classId).join_code;
  const requestId=(await action(student,{action:'request_join',joinCode})).requestId;await action(teacher,{action:'approve_join',requestId});
  const make=async(suffix)=>{
    const id='qa-class-bind-'+suffix+'-'+tag,exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA class bind '+suffix,score:10,options:[{key:'A',content:'Bind '+suffix+' A'},{key:'B',content:'Bind '+suffix+' B'}],correctAnswer:'A'}]};
    const r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
    return {id,assignmentId:(await action(teacher,{action:'assign',classId,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()})).id};
  };
  const intended=await make('intended'),other=await make('other');
  const foreign=(await action(student,{action:'start',assignmentId:other.assignmentId})).attempt;
  const p=await student.newPage();await p.goto(base+'/qa/classroom');
  const start=p.locator('article').filter({has:p.getByText(intended.id,{exact:true})}).getByRole('button',{name:'Bắt đầu bài giao'});
  let stage='start',attempt;
  await p.route('**/api/qa/classroom',async intercepted=>{
    if(intercepted.request().method()!=='POST')return intercepted.continue();
    const data=intercepted.request().postDataJSON();
    if(stage==='start'&&data.action==='start'){assert.equal(data.assignmentId,intended.assignmentId);return intercepted.fulfill({status:200,json:{success:true,attempt:foreign}});}
    if(stage==='real'&&data.action==='start'){const actual=await intercepted.fetch();assert.equal(actual.status(),200,await actual.text());attempt=(await actual.json()).attempt;return intercepted.fulfill({response:actual});}
    if(stage==='submit'&&data.action==='submit'){assert.equal(data.attemptId,attempt.id);const receipt=await action(student,{action:'submit',attemptId:foreign.id,answers:{1:'A'}});assert.equal(receipt.receipt.attemptId,foreign.id);return intercepted.fulfill({status:200,json:receipt});}
    return intercepted.continue();
  });
  await start.click();await p.getByText('Mã xác nhận mở bài không khớp với bài giao. Bản nháp vẫn được giữ.',{exact:true}).waitFor();assert.equal(await p.getByRole('radio',{name:'A. Bind other A'}).count(),0);
  assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('zenox:qa-classroom:')).length),0);
  stage='real';await start.click();await p.getByRole('radio',{name:'A. Bind intended A'}).check();assert.ok(attempt);assert.equal(attempt.assignmentId,intended.assignmentId);
  const key='zenox:qa-classroom:'+attempt.actorId+':'+attempt.id,read=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  assert.deepEqual((await read()).answers,{1:'A'});
  stage='submit';await p.getByRole('button',{name:'Nộp bài giao',exact:true}).click();
  await p.getByText('Mã xác nhận nộp bài không khớp với lượt thi. Bản nháp vẫn được giữ; hãy thử lại.',{exact:true}).waitFor();const saved=await read();assert.deepEqual(saved.answers,{1:'A'});assert.equal(saved.pending,true);
  assert.equal(await p.getByRole('radio',{name:'A. Bind intended A'}).isDisabled(),true);
  const grade=await action(teacher,{action:'gradebook',assignmentId:intended.assignmentId});assert.equal(grade.rows[0].score,null);
  stage='real';await p.getByRole('button',{name:'Thử nộp lại bài giao',exact:true}).click();await p.getByText('Đã nộp bài: 10/10 điểm',{exact:true}).waitFor();
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),null);
  const final=await action(teacher,{action:'gradebook',assignmentId:intended.assignmentId});assert.equal(final.rows[0].score,10);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'classroom foreign start and grade receipts cannot open or delete intended draft; next real retry records exact intended grade');
  await teacher.close();await student.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
