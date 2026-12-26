// QA-only schema and synthetic accounts, no production connection.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/qa/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_classroom');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),student=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  for(const [ctx,phone] of [[teacher,'09752'+tag],[student,'09753'+tag]]){
   const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Class Receipt',password:'QA-Receipt-12345'}});assert.equal(r.status(),200,await r.text());
  }
  const action=async(ctx,data)=>{const r=await ctx.request.post(base+route,{data});assert.equal(r.status(),200,await r.text());return r.json();};
  const classId=(await action(teacher,{action:'create_class',name:'QA Receipt '+tag})).id;
  const workspace=await (await teacher.request.get(base+route)).json(),joinCode=workspace.classes.find(c=>c.id===classId).join_code;
  const requestId=(await action(student,{action:'request_join',joinCode})).requestId;assert.ok(requestId);
  await action(teacher,{action:'approve_join',requestId});
  const p=await student.newPage();
  for(const accepted of [true,false]){
   const id='qa-class-receipt-'+(accepted?'accepted':'missing')+'-'+tag;
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA pending receipt?',score:10,options:[{key:'A',content:'Receipt A'},{key:'B',content:'Receipt B'}],correctAnswer:'B'}]};
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const assignmentId=(await action(teacher,{action:'assign',classId,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+9000).toISOString()})).id;
   await p.goto(base+'/qa/classroom');
   const wait=kind=>p.waitForResponse(res=>res.url().endsWith(route)&&res.request().method()==='POST'&&res.request().postDataJSON().action===kind);
   const card=p.locator('article').filter({has:p.getByText(id,{exact:true})});
   let pending=wait('start');await card.getByRole('button',{name:'Bắt đầu bài giao'}).click();r=await pending;assert.equal(r.status(),200,await r.text());const attempt=(await r.json()).attempt;
   await p.getByRole('radio',{name:'B. Receipt B'}).check();
   const lost=async intercepted=>{
    if(intercepted.request().method()==='POST'&&intercepted.request().postDataJSON().action==='submit'){
     if(accepted){const real=await intercepted.fetch();assert.equal(real.status(),200,await real.text());assert.equal((await real.json()).alreadySubmitted,false);}
     await intercepted.abort();return;
    }await intercepted.continue();
   };
   await p.route('**/api/qa/classroom',lost);
   const failed=p.waitForEvent('requestfailed',req=>req.url().endsWith(route)&&req.method()==='POST'&&req.postDataJSON().action==='submit');
   await p.getByRole('button',{name:'Nộp bài giao',exact:true}).click();
   await failed;
   const retry=p.getByRole('button',{name:'Thử nộp lại bài giao',exact:true});await retry.waitFor();
   assert.ok(await p.getByRole('radio',{name:'B. Receipt B'}).isDisabled());
   await p.unrouteAll({behavior:'wait'});
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,Date.parse(attempt.deadline)-Date.now()+650)));
   await p.getByText('Còn 0:00',{exact:true}).waitFor();
   assert.ok(await retry.isEnabled());assert.ok(await p.getByRole('radio',{name:'A. Receipt A'}).isDisabled());
   pending=wait('submit');await retry.click();r=await pending;
   assert.deepEqual(r.request().postDataJSON().answers,{1:'B'});
   assert.equal(r.request().postDataJSON().attemptId,attempt.id);
   if(accepted){
    assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).alreadySubmitted,true);
    await p.getByText('Đã nộp bài: 10/10 điểm',{exact:true}).waitFor();
    const download=p.waitForEvent('download');await p.getByRole('button',{name:'Tải câu trả lời hiện tại',exact:true}).click();
    assert.deepEqual(JSON.parse(await fs.readFile(await (await download).path(),'utf8')).answers,{1:'B'});
   }else{
    assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'ASSIGNMENT_EXPIRED');
    await p.getByText('Lượt thi đã hết hạn. Bạn vẫn có thể tải bản nháp.',{exact:true}).waitFor();
    assert.ok(await p.getByRole('button',{name:'Nộp bài giao',exact:true}).isDisabled());
    const download=p.waitForEvent('download');await p.getByRole('button',{name:'Tải bản nháp',exact:true}).click();
    assert.deepEqual(JSON.parse(await fs.readFile(await (await download).path(),'utf8')).answers,{1:'B'});
   }
   const grade=await action(teacher,{action:'gradebook',assignmentId});assert.equal(grade.rows.length,1);assert.equal(grade.rows[0].score,accepted?10:null);
  }
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'frozen pending classroom sheet retries after deadline; existing grade confirmed, missing grade refused; both drafts retained');
  await teacher.close();await student.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
