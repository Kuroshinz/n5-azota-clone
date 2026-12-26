// Classroom QA only: disposable local service and synthetic identities.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/qa/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_classroom');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport}),student=await browser.newContext({viewport}),tag=String(viewport.width).padStart(5,'0');
  for(const [ctx,phone] of [[teacher,'09747'+tag],[student,'09748'+tag]]){
   const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Classroom Draft Exit',password:'QA-ClassExit-12345'}});assert.equal(r.status(),200,await r.text());
  }
  const action=async(ctx,data)=>{const r=await ctx.request.post(base+route,{data});assert.equal(r.status(),200,await r.text());return r.json();};
  const classId=(await action(teacher,{action:'create_class',name:'QA Exit Class '+tag})).id;
  const workspace=await (await teacher.request.get(base+route)).json(),joinCode=workspace.classes.find(c=>c.id===classId).join_code;
  const requestId=(await action(student,{action:'request_join',joinCode})).requestId;assert.ok(requestId);
  await action(teacher,{action:'approve_join',requestId});
  const assignments=[];
  for(const suffix of ['first','second']){
   const id='qa-class-exit-'+suffix+'-'+tag;
   const exam={id,title:id,durationMinutes:20,totalQuestions:2,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA draft exit?',score:5,options:[{key:'A',content:'Exit A'},{key:'B',content:'Exit B'}],correctAnswer:'B'},{id:2,type:'true_false',rawText:'QA',content:'QA TF exit?',score:5,options:[],subItems:['a','b','c','d'].map((key,i)=>({key,content:'Exit statement '+key,correctAnswer:i%2===0}))}]};
   const r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const assigned=await action(teacher,{action:'assign',classId,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()});assignments.push({title:id,id:assigned.id});
  }
  const p=await student.newPage();await p.goto(base+'/qa/classroom');
  const card=title=>p.locator('article').filter({has:p.getByText(title,{exact:true})});
  const wait=kind=>p.waitForResponse(r=>r.url().endsWith(route)&&r.request().method()==='POST'&&r.request().postDataJSON().action===kind);
  let pending=wait('start');await card(assignments[0].title).getByRole('button',{name:'Bắt đầu bài giao'}).click();let r=await pending;assert.equal(r.status(),200,await r.text());const first=(await r.json()).attempt;
  await p.getByRole('radio',{name:'A. Exit A'}).check();
  const key=await p.evaluate(id=>Object.keys(localStorage).find(k=>k.startsWith('zenox:qa-classroom:')&&k.endsWith(id)),first.id);assert.ok(key);
  const rapid=await p.getByRole('button',{name:'Đúng',exact:true}).first().evaluate((el,k)=>{
    const choices=[...document.querySelectorAll('button')].filter(b=>['Đúng','Sai'].includes(b.textContent.trim()));
    if(choices.length!==8)throw Error('Expected eight true/false choices');
    for(const i of [0,3,4,7,1,0])choices[i].click();
    return JSON.parse(localStorage.getItem(k)).answers;
  },key);assert.deepEqual(rapid,{1:'A',2:{a:true,b:false,c:true,d:false}});
  const safe=await p.evaluate(()=>{const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;});assert.equal(safe,false);
  const failure=await p.getByRole('radio',{name:'B. Exit B'}).evaluate((el,k)=>{
    const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key===k)throw new DOMException('QA quota','QuotaExceededError');return original.call(this,key,value);};
    el.click();const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);
    return {warn:event.defaultPrevented,answers:JSON.parse(localStorage.getItem(k)).answers};
  },key);assert.equal(failure.warn,true);assert.deepEqual(failure.answers,{1:'A',2:{a:true,b:false,c:true,d:false}});
  await p.getByText('Không lưu được bản nháp trên thiết bị. Hãy tải bản nháp.',{exact:true}).waitFor();
  // Cancel all three explicit exits; none should clear the in-memory sheet or start a second attempt.
  async function refuse(locator){
   const dialog=p.waitForEvent('dialog');const click=locator.click();const d=await dialog;assert.equal(d.type(),'confirm');assert.match(d.message(),/Bài làm có thể chưa được lưu/);await d.dismiss();await click;
   assert.ok(await p.getByRole('radio',{name:'B. Exit B'}).isChecked());assert.ok(p.url().endsWith('/qa/classroom'));
  }
  await refuse(p.getByRole('button',{name:'Về danh sách'}));
  await refuse(card(assignments[1].title).getByRole('button',{name:'Bắt đầu bài giao'}));
  await refuse(p.getByRole('navigation',{name:'Vị trí hiện tại'}).getByRole('link',{name:'Zenox Exam'}));
  const currentWorkspace=await (await student.request.get(base+route)).json();
  assert.equal(currentWorkspace.assigned.find(a=>a.id===assignments[1].id).attempt_id,null);
  const download=p.waitForEvent('download');await p.getByRole('button',{name:'Tải bản nháp',exact:true}).click();
  assert.deepEqual(JSON.parse(await fs.readFile(await (await download).path(),'utf8')).answers,{1:'B',2:{a:true,b:false,c:true,d:false}});
  pending=wait('submit');await p.getByRole('button',{name:'Nộp bài giao',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:'B',2:{a:true,b:false,c:true,d:false}});
  await p.getByText('Đã nộp bài: 10/10 điểm',{exact:true}).waitFor();
  const after=await p.evaluate(()=>{const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;});assert.equal(after,false);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  const grade=await action(teacher,{action:'gradebook',assignmentId:assignments[0].id});assert.equal(grade.rows.length,1);assert.equal(grade.rows[0].score,10);
  console.log('PASS',viewport,'class true/false same-task input and draft quota: immediate exit guard, cancel list/other paper/sidebar without losing unsaved answer; export then official grade once');
  await teacher.close();await student.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
