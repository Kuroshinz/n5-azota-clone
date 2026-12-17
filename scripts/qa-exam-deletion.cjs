// Run only against a disposable localhost instance, never a production database.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const port = Number(process.env.QA_PORT || 3107);
assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535);
const base = 'http://127.0.0.1:' + port;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH || undefined, headless:true, args:['--no-sandbox'] });
  try {
    for (const viewport of [{width:1280,height:800},{width:390,height:844}]) {
      const context = await browser.newContext({ viewport });
      const guest = await browser.newContext({ viewport });
      const tag = viewport.width;
      const registration = await context.request.post(base+'/api/auth/register',{data:{fullName:'QA Delete '+tag,phone:'09333'+String(tag).padStart(5,'0'),password:'FakeQA-987654'}});
      assert.equal(registration.status(),200,await registration.text());
      const used = 'qa-delete-used-'+tag;
      const empty = 'qa-delete-empty-'+tag;
      for (const id of [used,empty]) {
        const res = await context.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'Có'},{key:'B',content:'Không'}],correctAnswer:'A'}],isPublic:true,createdAt:new Date().toISOString()}}});
        assert.equal(res.status(),200,await res.text());
      }
      const submitted = await guest.request.post(base+'/api/submissions',{data:{examId:used,studentName:'QA guest',answers:{1:'A'}}});
      assert.equal(submitted.status(),200,await submitted.text());
      const submission = (await submitted.json()).submission;
      const refused = await context.request.delete(base+'/api/exams/'+used);
      assert.equal(refused.status(),409,await refused.text());
      if (process.env.QA_TEST_ADMIN_TOKEN) {
        const headers = {Authorization:'Bearer '+process.env.QA_TEST_ADMIN_TOKEN};
        const one = await guest.request.delete(base+'/api/admin/exams?examId='+used,{headers});
        assert.equal(one.status(),409,await one.text());
        const bulk = await guest.request.post(base+'/api/admin/exams',{headers,data:{action:'bulk_delete',examIds:[used,empty]}});
        assert.equal(bulk.status(),409,await bulk.text());
        assert.equal((await context.request.get(base+'/api/exams/'+empty)).status(),200);
      }
      const page = await context.newPage();
      await page.goto(base+'/teacher/exams');
      const disabled = page.getByTitle('Đề có bài nộp — hãy chuyển sang riêng tư',{exact:true});
      await disabled.waitFor();
      assert.equal(await disabled.isDisabled(),true);
      const sizes = await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
      assert.ok(sizes[0]<=sizes[1]+1,'teacher list overflows '+sizes);
      await page.getByTitle('Xóa đề thi',{exact:true}).click();
      await page.getByText('Xác nhận xóa đề thi?',{exact:true}).waitFor();
      await page.getByRole('button',{name:'Xóa vĩnh viễn'}).click();
      await page.getByTitle('Xóa đề thi',{exact:true}).waitFor({state:'detached'});
      assert.equal((await context.request.get(base+'/api/exams/'+empty)).status(),404);
      assert.equal((await context.request.get(base+'/api/exams/'+used)).status(),200);
      const result = await (await context.request.get(base+'/api/submissions/'+submission.id)).json();
      assert.equal(result.submission.score,10);
      console.log('PASS',viewport,'protected submitted exam, retained result, deleted unused exam, responsive teacher list');
      await context.close(); await guest.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e); process.exitCode=1});
