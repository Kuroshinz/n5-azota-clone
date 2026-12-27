// Actual local PostgreSQL and production classroom UI. Synthetic network delay and clock pause only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/qa/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_classroom');assert.equal(url.search,'');assert.equal(url.hash,'');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),student=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-class-monotonic-clock-'+tag;
  for(const [ctx,phone] of [[teacher,'09401'+tag],[student,'09402'+tag]]){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Class Clock',password:'QA-Clock-12345'}});assert.equal(r.status(),200,await r.text());}
  const action=async(ctx,data)=>{const r=await ctx.request.post(base+route,{data});assert.equal(r.status(),200,await r.text());return r.json();};
  const classId=(await action(teacher,{action:'create_class',name:'QA Clock '+tag})).id;
  const workspace=await (await teacher.request.get(base+route)).json();assert.ok(Number.isSafeInteger(workspace.serverNow));const joinCode=workspace.classes.find(c=>c.id===classId).join_code;
  const requestId=(await action(student,{action:'request_join',joinCode})).requestId;await action(teacher,{action:'approve_join',requestId});
  const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA classroom clock',score:10,options:[{key:'A',content:'Clock A'},{key:'B',content:'Clock B'}],correctAnswer:'A'};
  let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[question]}}});assert.equal(r.status(),200,await r.text());
  const assignmentId=(await action(teacher,{action:'assign',classId,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+120000).toISOString()})).id;
  const p=await student.newPage();await p.goto(base+'/qa/classroom');
  let attempt,reads=0;
  await p.route('**/api/qa/classroom',async intercepted=>{
    const req=intercepted.request();
    if(req.method()==='GET'){reads++;return intercepted.continue();}
    if(req.postDataJSON().action==='start'){
      const actual=await intercepted.fetch();assert.equal(actual.status(),200,await actual.text());attempt=(await actual.json()).attempt;
      await sleep(3200);return intercepted.fulfill({response:actual});
    }return intercepted.continue();
  });
  // Allow the initial workspace clock to arrive before the deliberately slow grant.
  await p.getByRole('button',{name:'Bắt đầu bài giao'}).click();await p.getByRole('radio',{name:'A. Clock A'}).check();
  const countdown=p.getByText(/^Còn \d+:\d{2}$/);
  const remaining=async()=>{const m=(await countdown.textContent()).match(/Còn (\d+):(\d{2})/);return Number(m[1])*60+Number(m[2]);};
  const granted=Math.ceil((Date.parse(attempt.deadline)-attempt.serverNow)/1000);
  const initial=await remaining();assert.ok(granted-initial>=2,'response delay must consume granted time');
  // Simulate a platform where monotonic time pauses during sleep, as well as
  // an unrelated local wall-clock change. Visibility/focus fetches DB time.
  await p.evaluate(()=>{const original=performance.now.bind(performance),frozen=original();Object.defineProperty(performance,'now',{value:()=>frozen,configurable:true});const wall=Date.now.bind(Date);Date.now=()=>wall()+86400000;});
  const before=await remaining();await sleep(3500);
  const oldReads=reads,clock=p.waitForResponse(r=>r.url().endsWith(route)&&r.request().method()==='GET');
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));r=await clock;assert.equal(r.status(),200,await r.text());assert.ok(reads>oldReads);
  for(let i=0;i<25&&before-await remaining()<2;i++)await sleep(150);
  assert.ok(before-await remaining()>=2,'server refresh must catch paused monotonic clock');assert.ok(await p.getByRole('radio',{name:'A. Clock A'}).isChecked());
  // Current paper/deadline and stored answer stay pinned, and wall clock
  // offset cannot force immediate expiry.
  const key='zenox:qa-classroom:'+attempt.actorId+':'+attempt.id;
  const draft=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.equal(draft.version,attempt.version);assert.deepEqual(draft.answers,{1:'A'});assert.ok(await remaining()>0);
  const result=p.waitForResponse(r=>r.url().endsWith(route)&&r.request().method()==='POST'&&r.request().postDataJSON().action==='submit');
  await p.getByRole('button',{name:'Nộp bài giao',exact:true}).click();r=await result;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().attemptId,attempt.id);await p.getByText('Đã nộp bài: 10/10 điểm',{exact:true}).waitFor();
  const grades=await action(teacher,{action:'gradebook',assignmentId});assert.equal(grades.rows.length,1);assert.equal(grades.rows[0].score,10);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'class countdown consumes delayed grant and refreshes after paused monotonic clock, ignores wall-clock jumps and preserves exact attempt and grade');
  await teacher.close();await student.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
