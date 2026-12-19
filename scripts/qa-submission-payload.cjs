// Only disposable local database; malformed request fails safely and preserves a retryable draft.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   const tag=viewport.width,id='qa-payload-'+tag,name='QA Payload '+tag;
   let res=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09692'+String(tag).padStart(5,'0'),fullName:'QA Payload Teacher',password:'FakeQA-987654'}});
   assert.equal(res.status(),200,await res.text());
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA payload?',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}]};
   res=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(res.status(),200,await res.text());
   const page=await guest.newPage();
   const enter=async()=> {
    await page.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);
    await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
    await page.getByText('Chọn A',{exact:true}).waitFor();
   };
   await page.goto(base+'/exam/'+id);await enter();await page.getByText('Chọn A',{exact:true}).click();
   let original;
   await page.route('**/api/submissions',async route=>{
    if(route.request().method()!=='POST')return route.continue();
    original=route.request().postDataJSON();
    await route.continue({postData:JSON.stringify({...original,attemptId:'invalid'})});
   });
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   let pending=page.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   const denied=await pending;assert.equal(denied.status(),400,await denied.text());assert.equal((await denied.json()).code,'INVALID_SUBMISSION_PAYLOAD');
   await page.getByText('Mã lượt thi không hợp lệ. Hãy giữ bản nháp.',{exact:true}).waitFor();
   const download=page.waitForEvent('download');await page.getByRole('button',{name:'Tải bản nháp',exact:true}).click();
   const saved=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
   assert.deepEqual(saved.answers,{1:'A'});assert.equal(saved.attemptId,original.attemptId);
   assert.equal((await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions.length,0);
   const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1,'Payload screen overflow '+dims);
   await page.unroute('**/api/submissions');await page.reload();await enter();
   pending=page.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Thử nộp lại'}).click();
   const ok=await pending;assert.equal(ok.status(),200,await ok.text());assert.equal((await ok.json()).submission.score,10);
   assert.equal(ok.request().postDataJSON().attemptId,saved.attemptId);
   await page.waitForURL('**/result/**');
   assert.equal((await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions.length,1);
   console.log('PASS',viewport,'malformed attempt rejected, no grade, export and reload restore original attempt and grade');
   await teacher.close();await guest.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
