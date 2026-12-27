// Actual localhost class API and production UI, only disposable PostgreSQL.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/qa/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_classroom');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),student=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-class-ack-timeout-'+tag;
  for(const [ctx,phone] of [[teacher,'09398'+tag],[student,'09399'+tag]]){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Class Ack',password:'QA-Timeout-12345'}});assert.equal(r.status(),200,await r.text());}
  const action=async(ctx,data)=>{const r=await ctx.request.post(base+route,{data});assert.equal(r.status(),200,await r.text());return r.json();};
  const workspace=async ctx=>(await (await ctx.request.get(base+route)).json());
  const classId=(await action(teacher,{action:'create_class',name:'QA Class Ack '+tag})).id,joinCode=(await workspace(teacher)).classes.find(c=>c.id===classId).join_code;
  const requestId=(await action(student,{action:'request_join',joinCode})).requestId;await action(teacher,{action:'approve_join',requestId});
  const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA stalled acknowledgement',score:10,options:[{key:'A',content:'Ack A'},{key:'B',content:'Ack B'}],correctAnswer:'A'};
  let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[question]}}});assert.equal(r.status(),200,await r.text());
  const t=await teacher.newPage(),s=await student.newPage();await t.goto(base+'/qa/classroom');await t.getByLabel('Đề của tôi').selectOption(id);
  const timeoutText='Chưa nhận được xác nhận từ máy chủ. Hãy giữ bản nháp và thử lại cùng yêu cầu.';
  async function stall(page,kind,button,check){
    let release,seen,done,payload,official;const held=new Promise(r=>release=r),committed=new Promise(r=>seen=r),finished=new Promise(r=>done=r);
    const interceptor=async intercepted=>{
      if(intercepted.request().method()!=='POST'||intercepted.request().postDataJSON().action!==kind)return intercepted.continue();
      try{payload=intercepted.request().postDataJSON();const actual=await intercepted.fetch();assert.equal(actual.status(),200,await actual.text());official=await actual.json();seen();await held;await intercepted.fulfill({response:actual}).catch(()=>{});}finally{done();}
    };
    await page.route('**/api/qa/classroom',interceptor);const started=Date.now();
    try{
      await button.click();await committed;
      await page.getByText(timeoutText,{exact:true}).waitFor({timeout:18000});assert.ok(Date.now()-started>=10500);
      await check({payload,official});
    }finally{release();await finished;await page.unroute('**/api/qa/classroom',interceptor);}
    return {payload,official};
  }
  const assignment=await stall(t,'assign',t.getByRole('button',{name:'Giao đề',exact:true}),async({official})=>{
    assert.equal((await workspace(teacher)).owned.length,1);assert.ok(official.id);
    assert.ok(await t.getByRole('button',{name:'Kiểm tra lại giao đề',exact:true}).isEnabled());assert.ok(await t.getByRole('button',{name:'Giao đề',exact:true}).isDisabled());
    const saved=await t.evaluate(()=>Object.keys(sessionStorage).find(k=>k.startsWith('zenox:qa-assignment-intent:1:')));assert.ok(saved);
  });
  const wait=(page,kind)=>page.waitForResponse(r=>r.url().endsWith(route)&&r.request().method()==='POST'&&r.request().postDataJSON().action===kind);
  let pending=wait(t,'assign');await t.getByRole('button',{name:'Kiểm tra lại giao đề',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).id,assignment.official.id);assert.deepEqual(r.request().postDataJSON(),assignment.payload);
  await t.getByText('Đã giao đề và lưu phiên bản cố định.',{exact:true}).waitFor();assert.equal((await workspace(teacher)).owned.length,1);
  await s.goto(base+'/qa/classroom');pending=wait(s,'start');await s.getByRole('button',{name:'Bắt đầu bài giao'}).click();r=await pending;assert.equal(r.status(),200,await r.text());const attempt=(await r.json()).attempt;
  await s.getByRole('radio',{name:'A. Ack A'}).check();const key='zenox:qa-classroom:'+attempt.actorId+':'+attempt.id;
  const submission=await stall(s,'submit',s.getByRole('button',{name:'Nộp bài giao',exact:true}),async({official})=>{
    assert.equal(official.alreadySubmitted,false);assert.deepEqual(official.result,{score:10,totalScore:10});
    const draft=await s.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.equal(draft.pending,true);assert.deepEqual(draft.answers,{1:'A'});
    assert.ok(await s.getByRole('radio',{name:'B. Ack B'}).isDisabled());assert.ok(await s.getByRole('button',{name:'Thử nộp lại bài giao',exact:true}).isEnabled());
  });
  pending=wait(s,'submit');await s.getByRole('button',{name:'Thử nộp lại bài giao',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON(),submission.payload);assert.equal((await r.json()).alreadySubmitted,true);
  await s.getByText('Đã nộp bài: 10/10 điểm',{exact:true}).waitFor();
  const grade=await action(teacher,{action:'gradebook',assignmentId:assignment.official.id});assert.equal(grade.rows.length,1);assert.equal(grade.rows[0].score,10);
  for(const p of [s,t]){const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);}
  console.log('PASS',viewport,'committed class assignment and grade acknowledgements stall; bounded wait preserves exact pending requests, retry recovers one assignment and grade');
  await teacher.close();await student.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
