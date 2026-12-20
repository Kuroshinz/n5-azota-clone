// Run only against an isolated local Next dev process without DATABASE_URL.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const port = Number(process.env.QA_PORT || 3107);
assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535);
const base = 'http://127.0.0.1:' + port;
(async () => {
 const browser = await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH || undefined,headless:true,args:['--no-sandbox']});
 try {
  for (const viewport of [{width:1280,height:800},{width:390,height:844}]) {
   const suffix = viewport.width;
   const teacher = await browser.newContext({viewport});
   const student = await browser.newContext({viewport});
   const guest = await browser.newContext({viewport});
   const reg = async (ctx, name,phone) => {
    const res=await ctx.request.post(base+'/api/auth/register',{data:{fullName:name,phone,password:'FakeQA-123456'}});
    assert.equal(res.status(),200,await res.text());
   };
   await reg(teacher,'QA Teacher '+suffix,'09111'+String(suffix).padStart(5,'0'));
   await reg(student,'QA Student '+suffix,'09222'+String(suffix).padStart(5,'0'));
   const id='qa-publication-'+suffix;
   const settings={privateMemo:'QA_PRIVATE_SETTING',shuffleQuestions:false,shuffleOptions:false,enableProctoring:false,maxViolations:3,showResultAfterSubmit:'hidden'};
   const publish = await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:'QA Publication '+suffix,durationMinutes:20,totalQuestions:1,questions:[{id:1,type:'multiple_choice',rawText:'SECRET RAW ANSWER',content:'Hai cộng hai?',score:10,options:[{key:'A',content:'Ba',metadata:'QA_PRIVATE_OPTION'},{key:'B',content:'Bốn'}],correctAnswer:'B',explanation:'QA Secret Explanation'}],settings,isPublic:true,createdAt:new Date().toISOString()}}});
   assert.equal(publish.status(),200,await publish.text());
   // Actual DB-backed detail, not a mock: non-manager responses must be minimal.
   for(const ctx of [guest,student]){
    const response=await ctx.request.get(base+'/api/exams/'+id);assert.equal(response.status(),200,await response.text());
    const body=await response.json();assert.equal(body.exam.author,undefined);assert.equal(body.exam.authorId,undefined);assert.equal(body.exam.editRevision,undefined);
    assert.deepEqual(body.exam.questions[0].options,[{key:'A',content:'Ba'},{key:'B',content:'Bốn'}]);
    assert.ok(!JSON.stringify(body).includes('QA_PRIVATE_'));assert.ok(!JSON.stringify(body).includes('SECRET RAW ANSWER'));
    assert.equal(body.exam.questions[0].correctAnswer,undefined);
   }
   const owner=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
   assert.equal(owner.author.phone,'09111'+String(suffix).padStart(5,'0'));assert.equal(owner.questions[0].correctAnswer,'B');
   assert.equal(owner.questions[0].options[0].metadata,'QA_PRIVATE_OPTION');
   const page=await student.newPage();
   page.on('pageerror',err=>console.error('PAGE ERROR',err));
   await page.goto(base+'/exam/'+id);
   await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await page.getByText('Bốn',{exact:true}).click();
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const response=page.waitForResponse(r=>r.url().endsWith('/api/submissions') && r.request().method()==='POST');
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   const sub=(await (await response).json()).submission;
   assert.equal(sub.score,null);
   await page.waitForURL('**/result/**');
   const resultUrl=page.url();
   await page.getByText('Kết quả được ẩn',{exact:true}).waitFor();
   assert.equal(await page.getByText('Giấy Chứng Nhận 📜',{exact:true}).count(),0);
   const overflow=async (pg, name)=>{ const sizes=await pg.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]); assert.ok(sizes[0]<=sizes[1]+1,name+' overflows '+sizes); };
   await overflow(page,'hidden result');
   const guestPage=await guest.newPage();
   await guestPage.goto(resultUrl);
   await guestPage.getByText('Không tìm thấy bài làm',{exact:true}).waitFor();
   await page.goto(base+'/');
   await page.getByRole('group',{name:'Chọn nội dung'}).getByRole('button',{name:/Lịch sử làm bài/}).click();
   await page.getByText('Chưa công bố',{exact:true}).waitFor().catch(async e=>{console.log((await page.locator('body').innerText()).slice(-5000)); throw e});
   await overflow(page,'history');
   await page.goto(base+'/exam/'+id+'/leaderboard');
   await page.getByText('Giáo viên chưa công bố điểm số.',{exact:true}).waitFor();
   const edit=async policy=>{
    const res=await teacher.request.put(base+'/api/exams/'+id,{data:{settings:{...settings,showResultAfterSubmit:policy}}});
    assert.equal(res.status(),200,await res.text());
   };
   await edit('score_only');
   await page.goto(resultUrl);
   await page.getByText('Chế độ xem điểm tổng quan',{exact:true}).waitFor();
   await page.getByText('10.00',{exact:true}).waitFor();
   assert.equal(await page.getByText('QA Secret Explanation',{exact:true}).count(),0);
   await overflow(page,'score only result');
   await edit('score_and_answers');
   await page.reload();
   await page.getByText('Câu đúng',{exact:true}).first().waitFor();
   await page.getByText('QA Secret Explanation',{exact:true}).first().waitFor();
   const published=(await (await student.request.get(base+'/api/submissions/'+sub.id)).json());
   assert.equal(published.exam.questions[0].correctAnswer,'B');assert.equal(published.exam.questions[0].explanation,'QA Secret Explanation');
   assert.ok(!JSON.stringify(published).includes('QA_PRIVATE_'));assert.ok(!JSON.stringify(published).includes('SECRET RAW ANSWER'));
   await overflow(page,'full result');
   await page.goto(base+'/exam/'+id+'/leaderboard?highlight='+sub.id);
   await page.getByText('Thứ hạng của bạn',{exact:true}).waitFor();
   await overflow(page,'leaderboard');
   // Teacher still sees actual scores while policy hidden.
   await edit('hidden');
   const review=await teacher.newPage();
   await review.goto(resultUrl);
   await review.getByText('10.00',{exact:true}).waitFor();
   // Guest still takes exam; a private account link can't be opened anonymously.
   const guestRes=await guest.request.post(base+'/api/submissions',{data:{examId:id,studentName:'QA Guest',answers:{1:'B'}}});
   assert.equal(guestRes.status(),200);
   const guestSub=(await guestRes.json()).submission;
   await guestPage.goto(base+'/exam/'+id+'/result/'+guestSub.id);
   await guestPage.getByText('Kết quả được ẩn',{exact:true}).waitFor();
   console.log('PASS',viewport,'public detail and result allowlist, owner metadata, hidden, score-only, answers, student isolation, teacher review, history, leaderboard, guest');
   await teacher.close(); await student.close(); await guest.close();
  }
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
