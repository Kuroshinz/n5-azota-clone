// Only run against a disposable local database.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3107);
assert.ok(process.env.QA_TEST_ADMIN_TOKEN);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try {
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const owner=await browser.newContext({viewport}),teacher=await browser.newContext({viewport}),actor=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   await owner.addCookies([{name:'azota_token',value:process.env.QA_TEST_ADMIN_TOKEN,url:base}]);
   const tag=String(viewport.width).padStart(5,'0');
   async function register(ctx,phone,name){
    const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'FakeQA-987654'}});
    assert.equal(r.status(),200,await r.text());return (await r.json()).user;
   }
   await register(teacher,'09771'+tag,'QA Auth Teacher');
   const viewer=await register(actor,'09772'+tag,'QA Revoked Admin');
   const id='qa-auth-'+tag;
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA phiên đăng nhập?',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}]};
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const setRole=async(newRole)=>{
    const res=await owner.request.patch(base+'/api/admin/users',{data:{userId:viewer.id,newRole}});
    assert.equal(res.status(),200,await res.text());
   };
   const oldToken=(await actor.cookies()).find(c=>c.name==='azota_token').value;
   await setRole('ADMIN');
   assert.equal((await actor.request.get(base+'/api/admin/exams')).status(),200);
   let paper=await (await actor.request.get(base+'/api/exams/'+id)).json();
   assert.equal(paper.exam.questions[0].correctAnswer,'A');
   const adminPage=await actor.newPage();
   await adminPage.goto(base+'/admin');
   await adminPage.getByRole('button',{name:'Tổng quan hệ thống'}).first().waitFor();
   await setRole('USER');
   assert.equal((await actor.cookies()).find(c=>c.name==='azota_token').value,oldToken);
   assert.equal((await actor.request.get(base+'/api/admin/exams')).status(),403);
   assert.equal((await actor.request.get(base+'/api/auth/me').then(r=>r.json())).user.role,'USER');
   paper=await (await actor.request.get(base+'/api/exams/'+id)).json();
   assert.equal(paper.isAuthor,false);assert.equal(paper.exam.questions[0].correctAnswer,undefined);
   assert.equal((await actor.request.put(base+'/api/exams/'+id,{data:{title:'Unauthorized'}})).status(),403);
   await adminPage.reload();await adminPage.waitForURL(base+'/');
   const page=await actor.newPage();await page.goto(base+'/exam/'+id);
   await page.getByText('QA Revoked Admin',{exact:true}).first().waitFor();
   await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await page.getByText('Chọn A',{exact:true}).click();
   r=await owner.request.delete(base+'/api/admin/users?userId='+viewer.id);assert.equal(r.status(),200,await r.text());
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const pending=page.waitForResponse(res=>res.url().endsWith('/api/submissions')&&res.request().method()==='POST');
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   r=await pending;assert.equal(r.status(),401,await r.text());assert.equal((await r.json()).code,'AUTH_SESSION_INVALID');
   const download=page.waitForEvent('download');
   await page.getByRole('button',{name:'Tải bản nháp',exact:true}).click();
   const saved=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));assert.deepEqual(saved.answers,{1:'A'});
   assert.equal((await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions.length,0);
   r=await actor.request.post(base+'/api/exams/'+id+'/attempt',{data:{attemptId:crypto.randomUUID(),examVersion:paper.examVersion}});
   assert.equal(r.status(),401,await r.text());
   r=await guest.request.post(base+'/api/submissions',{data:{examId:id,studentName:'QA Genuine Guest',answers:{1:'A'}}});assert.equal(r.status(),200,await r.text());
   assert.equal((await r.json()).submission.score,10);
   const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1,'Revoked session overflow '+dims);
   console.log('PASS',viewport,'live role changes, stale token denied, answer key hidden, revoked session draft export/no grade, genuine guest accepted');
   await Promise.all([owner,teacher,actor,guest].map(c=>c.close()));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
