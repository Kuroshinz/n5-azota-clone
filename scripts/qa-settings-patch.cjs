// Disposable localhost only; verifies hidden official result stays hidden after partial settings edit.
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
   const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),student=await browser.newContext({viewport,serviceWorkers:'block'});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-settings-patch-'+tag;
   for(const [ctx,phone,fullName] of [[teacher,'09690'+tag,'QA Settings Teacher'],[student,'09699'+tag,'QA Settings Student']]){
    const reg=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password:'LocalFake-98765'}});
    assert.equal(reg.status(),200,await reg.text());
   }
   const settings={startTime:new Date(Date.now()-60000).toISOString(),endTime:new Date(Date.now()+600000).toISOString(),showResultAfterSubmit:'hidden',shuffleQuestions:false,shuffleOptions:false,enableProctoring:false,maxViolations:3};
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),settings,questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'Settings QA?',score:10,options:[{key:'A',content:'Patch A'},{key:'B',content:'Patch B'}],correctAnswer:'A'}]};
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const p=await student.newPage();await p.goto(base+'/exam/'+id);
   await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('Patch A',{exact:true}).click();
   await p.getByRole('button',{name:'Nộp bài',exact:true}).click();
   let pending=p.waitForResponse(res=>res.url().endsWith('/api/submissions')&&res.request().method()==='POST');
   await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   const sub=(await r.json()).submission;assert.equal(sub.score,null);assert.deepEqual(sub.answers,{});
   await p.waitForURL('**/result/**');await p.getByText('Kết quả được ẩn',{exact:true}).waitFor();
   const get=async()=>(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
   const patch=async data=>teacher.request.put(base+'/api/exams/'+id,{data:{settings:data}});
   r=await patch({shuffleOptions:true});assert.equal(r.status(),200,await r.text());
   const saved=await get();assert.equal(saved.settings.showResultAfterSubmit,'hidden');assert.equal(saved.settings.startTime,settings.startTime);assert.equal(saved.settings.endTime,settings.endTime);
   for(const invalid of [{showResultAfterSubmit:'typo'},{startTime:new Date(Date.now()+660000).toISOString()},{enableProctoring:'false'},{startTime:'2026-02-30T08:00:00+07:00'},{startTime:'2026-04-31T08:00:00Z'},{endTime:'2099-12-31T24:00:00Z'}]){
    r=await patch(invalid);assert.equal(r.status(),400,await r.text());assert.equal((await get()).editRevision,saved.editRevision);
   }
   // Legacy full POST and raw import cannot roll an invalid calendar date forward.
   r=await teacher.request.post(base+'/api/exams',{data:{exam:{...saved,settings:{...saved.settings,startTime:'2026-02-29T08:00Z'}}}});
   assert.equal(r.status(),400,await r.text());assert.equal((await get()).editRevision,saved.editRevision);
   const count=(await (await teacher.request.get(base+'/api/exams')).json()).exams.length;
   r=await teacher.request.post(base+'/api/exams',{data:{rawText:'Câu 1: QA?\nA. Yes\nB. No\nĐáp án: A',settings:{endTime:'2026-04-31T08:00+07:00'}}});
   assert.equal(r.status(),400,await r.text());assert.equal((await (await teacher.request.get(base+'/api/exams')).json()).exams.length,count);
   await p.reload();await p.getByText('Kết quả được ẩn',{exact:true}).waitFor();
   const t=await teacher.newPage();await t.goto(base+'/teacher/exams');
   const card=t.locator('div.group').filter({has:t.getByRole('heading',{name:id,exact:true})});
   await card.getByRole('button',{name:'Cấu hình đề thi'}).click();
   const modal=t.getByRole('dialog',{name:'Cấu hình đề thi'});await modal.waitFor();
   assert.ok(await modal.getByLabel('Bắt đầu mở đề').inputValue());
   await modal.getByLabel('Bắt đầu mở đề').fill('');
   pending=t.waitForResponse(res=>res.url().endsWith('/api/exams/'+id)&&res.request().method()==='PUT');
   await modal.getByRole('button',{name:'Lưu cấu hình'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());
   assert.equal(r.request().postDataJSON().settings.startTime,'');
   await modal.waitFor({state:'hidden'});
   const cleared=await get();assert.equal(cleared.settings.startTime,'');assert.equal(cleared.settings.endTime,settings.endTime);assert.equal(cleared.settings.showResultAfterSubmit,'hidden');
   const records=(await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions;
   assert.equal(records.length,1);assert.equal(records[0].score,10);
   await p.reload();await p.getByText('Kết quả được ẩn',{exact:true}).waitFor();
   for(const page of [p,t]){const [sw,vw]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=vw+1);}
   console.log('PASS',viewport,'partial settings retain hidden official result and schedule; invalid calendar/clock and patch no revision change; teacher UI explicitly clears one bound, recorded grade unchanged');
   await teacher.close();await student.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
