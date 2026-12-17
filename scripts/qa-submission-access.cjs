// Local disposable PostgreSQL only. Private/PIN changes never create a grade from stale access.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3107);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   const tag=viewport.width,id='qa-access-'+tag,name='QA Guest '+tag;
   let response=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09691'+String(tag).padStart(5,'0'),fullName:'QA Access Teacher',password:'FakeQA-987654'}});
   assert.equal(response.status(),200,await response.text());
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA quyền vào đề?',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}]};
   response=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(response.status(),200,await response.text());
   const page=await guest.newPage();
   const edit=async(data)=>{
    const old=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
    const res=await teacher.request.put(base+'/api/exams/'+id,{data:{...data,editRevision:old.editRevision}});assert.equal(res.status(),200,await res.text());
   };
   const enter=async()=> {
    await page.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);
    await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
    await page.getByText('Chọn A',{exact:true}).waitFor();
   };
   await page.goto(base+'/exam/'+id);await enter();
   await page.getByText('Chọn A',{exact:true}).click();
   await edit({isPublic:false});
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   let pending=page.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   const denied=await pending;assert.equal(denied.status(),403,await denied.text());
   assert.equal((await denied.json()).code,'EXAM_ACCESS_CHANGED');
   await page.getByRole('button',{name:'Tải bản nháp',exact:true}).waitFor();
   assert.equal((await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions.length,0);
   await page.reload();
   await page.getByRole('heading',{name:'Chưa thể mở đề thi'}).waitFor();
   await page.getByLabel('Họ tên đã dùng khi làm bài').fill(name);
   const download=page.waitForEvent('download');
   await page.getByRole('button',{name:'Tải bản nháp đã lưu'}).click();
   const saved=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
   assert.deepEqual(saved.answers,{1:'A'});assert.equal(saved.examId,id);
   const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1,'Access screen overflow '+dims);
   await edit({isPublic:true});
   await page.getByRole('button',{name:'Kiểm tra lại đề thi'}).click();
   await enter();
   pending=page.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Thử nộp lại'}).click();
   const ok=await pending;assert.equal(ok.status(),200,await ok.text());
   assert.equal((await ok.json()).submission.score,10);
   assert.equal(ok.request().postDataJSON().attemptId,saved.attemptId);
   await page.waitForURL('**/result/**');
   assert.equal((await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions.length,1);
   console.log('PASS',viewport,'revoked access, no new result, draft export from blocked reload, re-open restores grade and attempt');
   await teacher.close();await guest.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
