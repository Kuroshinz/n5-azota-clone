// Run only against a disposable localhost PostgreSQL instance.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const port = Number(process.env.QA_PORT || 3107);
assert.ok(Number.isInteger(port) && port >=1024 && port <=65535);
const base='http://127.0.0.1:'+port;

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH || undefined,headless:true,args:['--no-sandbox']});
 try {
  for (const viewport of [{width:1280,height:800},{width:390,height:844}]) {
   const teacher=await browser.newContext({viewport});
   const student=await browser.newContext({viewport});
   const fresh=await browser.newContext({viewport});
   const tag=viewport.width;
   const reg=async(ctx,name,prefix)=>{
    const res=await ctx.request.post(base+'/api/auth/register',{data:{fullName:name,phone:prefix+String(tag).padStart(5,'0'),password:'FakeQA-987654'}});
    assert.equal(res.status(),200,await res.text());
   };
   await reg(teacher,'QA Version Teacher '+tag,'09611');
   await reg(student,'QA Version Student '+tag,'09622');
   await reg(fresh,'QA Fresh Student '+tag,'09633');
   const id='qa-version-'+tag;
   const question={id:1,type:'multiple_choice',rawText:'QA',content:'Phiên bản đề?',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'};
   const created=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,questions:[question],isPublic:true,createdAt:new Date().toISOString()}}});
   assert.equal(created.status(),200,await created.text());
   const first=(await (await student.request.get(base+'/api/exams/'+id)).json());
   assert.match(first.examVersion,/^[a-f0-9]{64}$/);
   assert.equal(first.exam.questions[0].correctAnswer,undefined);
   const page=await student.newPage();
   await page.goto(base+'/exam/'+id);
   await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await page.getByText('Chọn A',{exact:true}).click();
   const ownerPaper=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
   const edit=await teacher.request.put(base+'/api/exams/'+id,{data:{questions:[{...question,correctAnswer:'B'}],editRevision:ownerPaper.editRevision}});
   assert.equal(edit.status(),200,await edit.text());
   const current=(await (await student.request.get(base+'/api/exams/'+id)).json()).examVersion;
   assert.notEqual(first.examVersion,current);
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const response=page.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   assert.equal((await response).status(),409);
   await page.getByText('Phiên bản đề đã thay đổi.',{exact:false}).waitFor();
   const downloadPromise=page.waitForEvent('download');
   await page.getByRole('button',{name:'Tải bản nháp'}).click();
   const download=await downloadPromise;
   const exported=JSON.parse(await fs.readFile(await download.path(),'utf8'));
   assert.equal(exported.examVersion,first.examVersion);
   assert.deepEqual(exported.answers,{1:'A'});
   const listed=await (await teacher.request.get(base+'/api/submissions?examId='+id)).json();
   assert.equal(listed.submissions.length,0);
   const dimensions=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
   assert.ok(dimensions[0]<=dimensions[1]+1,'Version alert overflow '+dimensions);
   // The visible question and option text did not change: reload must restore
   // old draft, not associate its answers with the new answer key.
   await page.reload();
   await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await page.getByRole('button',{name:'Tải bản nháp'}).waitFor();
   const freshPage=await fresh.newPage();
   await freshPage.goto(base+'/exam/'+id);
   await freshPage.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await freshPage.getByText('Chọn B',{exact:true}).click();
   await freshPage.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const ok=freshPage.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await freshPage.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   const accepted=await ok;
   assert.equal(accepted.status(),200,await accepted.text());
   assert.equal((await accepted.json()).submission.score,10);
   await freshPage.waitForURL('**/result/**');
   assert.equal((await teacher.request.put(base+'/api/exams/'+id,{data:{questions:[question]}})).status(),409);
   assert.equal((await teacher.request.put(base+'/api/exams/'+id,{data:{title:'Renamed version '+tag}})).status(),200);
   console.log('PASS',viewport,'version conflict, downloadable draft, reload preservation, correct fresh grade, protected edit');
   await teacher.close();await student.close();await fresh.close();
  }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
