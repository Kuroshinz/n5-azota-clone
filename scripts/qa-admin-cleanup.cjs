// Run only with a disposable local PostgreSQL instance and a QA owner account.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const port = Number(process.env.QA_PORT || 3107);
assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535);
assert.ok(process.env.QA_TEST_ADMIN_TOKEN, 'Requires a disposable local owner token');
const base = 'http://127.0.0.1:' + port;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.QA_CHROMIUM_PATH || undefined, headless:true, args:['--no-sandbox'] });
  try {
    for (const viewport of [{width:1280,height:800},{width:390,height:844}]) {
      const teacher=await browser.newContext({viewport});
      const guest=await browser.newContext({viewport});
      const owner=await browser.newContext({viewport});
      await owner.addCookies([{name:'azota_token',value:process.env.QA_TEST_ADMIN_TOKEN,url:base}]);
      const tag=viewport.width;
      const registered=await teacher.request.post(base+'/api/auth/register',{data:{fullName:'QA Cleanup '+tag,phone:'09444'+String(tag).padStart(5,'0'),password:'FakeQA-123456'}});
      assert.equal(registered.status(),200,await registered.text());
      const id='qa-cleanup-'+tag;
      const publish=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'Có'},{key:'B',content:'Không'}],correctAnswer:'A'}],isPublic:true,createdAt:new Date().toISOString()}}});
      assert.equal(publish.status(),200,await publish.text());
      const records=[];
      for(const [name,answer,score] of [['QA zero '+tag,'B',0],['Test Student '+tag,'A',10]]) {
        const res=await guest.request.post(base+'/api/submissions',{data:{examId:id,studentName:name,answers:{1:answer}}});
        assert.equal(res.status(),200,await res.text());
        const sub=(await res.json()).submission;
        assert.equal(sub.score,score);
        records.push(sub);
      }
      const refused=await owner.request.post(base+'/api/admin/system',{data:{action:'cleanup_test'}});
      assert.equal(refused.status(),409,await refused.text());
      assert.equal((await refused.json()).success,false);
      for(const sub of records) {
        const res=await owner.request.get(base+'/api/admin/submissions?id='+sub.id);
        assert.equal(res.status(),200,await res.text());
        assert.equal((await res.json()).submission.score,sub.score);
      }
      const page=await owner.newPage();
      await page.goto(base+'/admin');
      await page.getByRole('button',{name:'Khu vực chủ sở hữu'}).click();
      await page.getByText('Bài nộp điểm 0 vẫn là dữ liệu thật.',{exact:false}).waitFor();
      assert.equal(await page.getByRole('button',{name:'Dọn dẹp bài nộp rác'}).count(),0);
      await page.getByRole('button',{name:'Kiểm tra bài nộp'}).click();
      await page.getByText(records[0].studentName,{exact:false}).filter({visible:true}).first().waitFor();
      await page.getByText(records[1].studentName,{exact:false}).filter({visible:true}).first().waitFor();
      console.log('PASS',viewport,'legacy cleanup refused, both genuine records preserved, owner UI opens submission list');
      await teacher.close(); await guest.close(); await owner.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
