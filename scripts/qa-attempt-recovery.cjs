// Disposable local DB, fake exam/guest only. Lose the response after a real local commit.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);
assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-recover-'+tag,name='QA Recovery '+tag;
   let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09685'+tag,fullName:'QA Recovery Teacher',password:'LocalFake-98765'}});
   assert.equal(r.status(),200,await r.text());
   const settings={startTime:new Date(Date.now()-60000).toISOString(),endTime:new Date(Date.now()+600000).toISOString(),showResultAfterSubmit:'score_and_answers'};
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,settings,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'Recover QA?',score:10,options:[{key:'A',content:'Recover A'},{key:'B',content:'Recover B'}],correctAnswer:'A'}]};
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const p=await guest.newPage();await p.goto(base+'/exam/'+id);
   await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);
   await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('Recover A',{exact:true}).click();
   let officialId;
   await p.route('**/api/submissions',async route=>{
    if(route.request().method()!=='POST')return route.continue();
    const committed=await route.fetch();assert.equal(committed.status(),200,await committed.text());
    officialId=(await committed.json()).submission.id;
    return route.fulfill({status:503,json:{success:false,error:'QA lost acknowledgement'}});
   });
   await p.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const lost=p.waitForResponse(res=>res.url().endsWith('/api/submissions')&&res.request().method()==='POST');
   await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();assert.equal((await lost).status(),503);
   await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).waitFor();
   const rawBefore=await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>sessionStorage.getItem(k))[0]);
   assert.equal(JSON.parse(rawBefore).submitted,true);assert.deepEqual(JSON.parse(rawBefore).answers,{1:'A'});
   const confirmed=async()=> (await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions;
   assert.equal((await confirmed()).length,1);assert.equal((await confirmed())[0].id,officialId);
   // Close the paper before reload, so an ordinary start/retake is unavailable.
   r=await teacher.request.put(base+'/api/exams/'+id,{data:{settings:{...settings,endTime:new Date(Date.now()-1000).toISOString()}}});assert.equal(r.status(),200,await r.text());
   await p.unroute('**/api/submissions');await p.reload();
   await p.getByText('Đã hết hạn nộp bài.',{exact:true}).waitFor();
   await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);
   assert.ok(await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).isDisabled());
   const recovery=p.waitForResponse(res=>res.url().endsWith('/api/submissions/recover')&&res.request().method()==='POST');
   await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).click();r=await recovery;assert.equal(r.status(),200,await r.text());
   assert.deepEqual(await r.json(),{success:true,submissionId:officialId});
   await p.waitForURL('**/result/'+officialId);
   assert.equal((await confirmed()).length,1);
   assert.equal(await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>sessionStorage.getItem(k))[0]),rawBefore);
   console.log('PASS',viewport,'lost response after commit, closed exam recovery, one grade and original signed draft preserved');
   await teacher.close();await guest.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
