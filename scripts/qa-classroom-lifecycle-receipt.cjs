// Real localhost and isolated disposable class DB only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/qa/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_classroom');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),student=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  for(const [ctx,phone] of [[teacher,'09404'+tag],[student,'09405'+tag]]){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Lifecycle',password:'QA-Lifecycle-12345'}});assert.equal(r.status(),200,await r.text());}
  const action=async(ctx,data)=>{const r=await ctx.request.post(base+route,{data});assert.equal(r.status(),200,await r.text());return r.json();};
  const classId=(await action(teacher,{action:'create_class',name:'QA Lifecycle '+tag})).id;
  const workspace=await (await teacher.request.get(base+route)).json(),joinCode=workspace.classes.find(c=>c.id===classId).join_code;
  const requestId=(await action(student,{action:'request_join',joinCode})).requestId;await action(teacher,{action:'approve_join',requestId});
  async function create(suffix){
    const id='qa-class-lifecycle-'+suffix+'-'+tag,question={id:1,type:'multiple_choice',rawText:'QA',content:'QA lifecycle '+suffix,score:10,options:[{key:'A',content:'Lifecycle A'},{key:'B',content:'Lifecycle B'}],correctAnswer:'A'};
    const r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[question]}}});assert.equal(r.status(),200,await r.text());
    const assignmentId=(await action(teacher,{action:'assign',classId,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()})).id;
    const attempt=(await action(student,{action:'start',assignmentId})).attempt;return {id,assignmentId,attempt};
  }
  const intended=await create('intended'),other=await create('other');
  const t=await teacher.newPage();await t.goto(base+'/qa/classroom');
  const card=t.locator('li').filter({has:t.getByText(intended.id,{exact:true})}).filter({has:t.getByRole('button',{name:'Xem sổ điểm'})});
  await card.getByRole('button',{name:'Xem sổ điểm'}).click();await card.getByRole('button',{name:'Gia hạn lượt thi'}).waitFor();
  let stage='foreign',actualReceipt;
  await t.route('**/api/qa/classroom',async intercepted=>{
    if(intercepted.request().method()!=='POST')return intercepted.continue();
    const data=intercepted.request().postDataJSON();
    if(data.action==='extend_attempt'&&stage==='foreign'){
      assert.equal(data.assignmentId,intended.assignmentId);assert.equal(data.attemptId,intended.attempt.id);
      const reply=await action(teacher,{action:'extend_attempt',assignmentId:other.assignmentId,attemptId:other.attempt.id,minutes:data.minutes});return intercepted.fulfill({status:200,json:reply});
    }
    if(data.action==='extend_attempt'&&stage==='outage'){
      const real=await intercepted.fetch();assert.equal(real.status(),200,await real.text());actualReceipt=await real.json();return intercepted.fulfill({response:real});
    }
    if(data.action==='gradebook'&&stage==='outage')return intercepted.fulfill({status:503,json:{success:false,error:'QA blocked read after commit'}});
    return intercepted.continue();
  });
  const extend=async()=>{t.once('dialog',d=>d.accept());await card.getByRole('button',{name:'Gia hạn lượt thi'}).click();};
  await extend();await t.getByText('Mã xác nhận thao tác không khớp với bài giao. Hãy làm mới danh sách và mở lại sổ điểm.',{exact:true}).waitFor();
  assert.equal(await card.getByText('Sổ điểm bài giao',{exact:true}).count(),0);
  let rows=(await action(teacher,{action:'gradebook',assignmentId:intended.assignmentId})).rows;assert.equal(rows[0].extended_minutes,null);assert.equal(rows[0].score,null);
  stage='real';await card.getByRole('button',{name:'Xem sổ điểm'}).click();await card.getByRole('button',{name:'Gia hạn lượt thi'}).waitFor();
  stage='outage';await extend();await t.getByText('Đã nhận xác nhận thao tác nhưng chưa xác minh được sổ điểm. Hãy mở lại sổ điểm.',{exact:true}).waitFor();
  assert.equal(actualReceipt.receipt.assignmentId,intended.assignmentId);assert.equal(actualReceipt.receipt.attemptId,intended.attempt.id);
  assert.equal(await card.getByText('Sổ điểm bài giao',{exact:true}).count(),0);
  stage='real';await card.getByRole('button',{name:'Xem sổ điểm'}).click();await card.getByText(/Đã gia hạn 15 phút/).waitFor();
  assert.equal(await card.getByRole('button',{name:'Gia hạn lượt thi'}).count(),0);
  rows=(await action(teacher,{action:'gradebook',assignmentId:intended.assignmentId})).rows;assert.equal(rows[0].extended_minutes,15);assert.equal(rows[0].deadline,actualReceipt.deadline);assert.equal(rows[0].score,null);
  const repeat=await action(teacher,{action:'extend_attempt',assignmentId:intended.assignmentId,attemptId:intended.attempt.id,minutes:15});assert.deepEqual(repeat,actualReceipt);
  const conflict=await teacher.request.post(base+route,{data:{action:'extend_attempt',assignmentId:intended.assignmentId,attemptId:intended.attempt.id,minutes:30}});assert.equal(conflict.status(),409,await conflict.text());
  const grade=await action(student,{action:'submit',attemptId:intended.attempt.id,answers:{1:'A'}});assert.equal(grade.result.score,10);
  const [sw,w]=await t.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'foreign extension response rejected, exact commit followed by failed gradebook read hides stale rows, reopened ledger confirms one extension and intact grade');
  await teacher.close();await student.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
