// Disposable localhost database only.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT || 3107);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try {
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport}),student=await browser.newContext({viewport});
   const tag=viewport.width;
   for(const [ctx,prefix,name] of [[teacher,'09671','QA Schedule Teacher'],[student,'09672','QA Schedule Student']]){
    const r=await ctx.request.post(base+'/api/auth/register',{data:{phone:prefix+String(tag).padStart(5,'0'),fullName:name,password:'FakeQA-987654'}});
    assert.equal(r.status(),200,await r.text());
   }
   const id='qa-schedule-'+tag;
   const question={id:1,type:'multiple_choice',rawText:'QA',content:'Câu hỏi về thời hạn?',score:10,options:[{key:'A',content:'Phương án A'},{key:'B',content:'Phương án B'}],correctAnswer:'A'};
   const initial={startTime:new Date(Date.now()+120000).toISOString(),endTime:new Date(Date.now()+180000).toISOString()};
   const create=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,isPublic:true,durationMinutes:20,totalQuestions:1,questions:[question],settings:initial,createdAt:new Date().toISOString()}}});
   assert.equal(create.status(),200,await create.text());
   const open=async(ms)=> {
    const r=await teacher.request.put(base+'/api/exams/'+id,{data:{settings:{startTime:new Date(Date.now()-120000).toISOString(),endTime:new Date(Date.now()+ms).toISOString()}}});
    assert.equal(r.status(),200,await r.text());
   };
   const page=await student.newPage();
   await page.goto(base+'/exam/'+id);
   await page.getByText('Chưa đến giờ mở đề thi.',{exact:true}).waitFor();
   assert.ok(await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).isDisabled());
   assert.equal((await (await student.request.get(base+'/api/exams/'+id)).json()).exam.questions.length,0);
   const print=await student.newPage();
   await print.goto(base+'/exam/'+id+'/print');
   await print.getByText('Không tìm thấy thông tin đề thi để in!').waitFor();
   await print.close();
   await open(180000);
   await page.getByRole('button',{name:'Kiểm tra lại giờ mở đề'}).click();
   const lease=page.waitForResponse(r=>r.url().endsWith('/attempt')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   const issued=await lease;assert.equal(issued.status(),200,await issued.text());
   const data=await issued.json();
   assert.ok(data.deadline-data.serverNow<=180000);
   await page.getByText('Phương án A',{exact:true}).click();
   await page.reload();
   await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await page.getByText('Phương án A',{exact:true}).waitFor();
   // Teacher shortened the window while the student was working.
   await open(-30000);
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const rejected=page.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   const r=await rejected;assert.equal(r.status(),409,await r.text());
   assert.equal((await r.json()).code,'EXAM_ENDED');
   assert.equal(r.request().postDataJSON().attemptToken,data.attemptToken);
   await page.getByRole('button',{name:'Tải bản nháp',exact:true}).waitFor();
   await page.reload();
   await page.getByText('Đã hết hạn nộp bài.',{exact:true}).waitFor();
   const download=page.waitForEvent('download');
   await page.getByRole('button',{name:'Tải bản nháp đã lưu'}).click();
   const exported=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
   assert.deepEqual(exported.answers,{1:'A'});
   assert.equal(exported.attemptId,r.request().postDataJSON().attemptId);
   const count=(await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions.length;
   assert.equal(count,0);
   const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
   assert.ok(dims[0]<=dims[1]+1,'Schedule lobby overflow '+dims);
   // New context avoids the prior attempt. Let the short official window auto-submit.
   const fresh=await browser.newContext({viewport});
   const reg=await fresh.request.post(base+'/api/auth/register',{data:{phone:'09673'+String(tag).padStart(5,'0'),fullName:'QA Auto Student',password:'FakeQA-987654'}});
   assert.equal(reg.status(),200,await reg.text());
   await open(12000);
   const auto=await fresh.newPage();
   await auto.goto(base+'/exam/'+id);
   await auto.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await auto.getByText('Phương án A',{exact:true}).click();
   const accepted=await auto.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   assert.equal(accepted.status(),200,await accepted.text());
   assert.equal((await accepted.json()).submission.score,10);
   await auto.waitForURL('**/result/**');
   const retry=await fresh.request.post(base+'/api/submissions',{data:accepted.request().postDataJSON()});
   assert.equal(retry.status(),200,await retry.text());
   assert.equal((await retry.json()).submission.score,10);
   console.log('PASS',viewport,'scheduled access, print, timer lease, reload, late refusal, draft export, auto-submit, dedupe');
   await fresh.close();await teacher.close();await student.close();
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
