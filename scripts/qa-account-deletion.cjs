// Disposable PostgreSQL localhost only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3107);
assert.ok(process.env.QA_TEST_ADMIN_TOKEN);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const owner=await browser.newContext({viewport}),teacher=await browser.newContext({viewport}),student=await browser.newContext({viewport}),empty=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   await owner.addCookies([{name:'azota_token',value:process.env.QA_TEST_ADMIN_TOKEN,url:base}]);
   const tag=String(viewport.width).padStart(5,'0');
   async function register(ctx,phone,name){
    const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'FakeQA-987654'}});
    assert.equal(r.status(),200,await r.text());return (await r.json()).user;
   }
   const author=await register(teacher,'09781'+tag,'QA Account Teacher '+tag);
   const learner=await register(student,'09782'+tag,'QA Account Student '+tag);
   const unused=await register(empty,'09783'+tag,'QA Account Empty '+tag);
   const id='qa-account-'+tag;
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA dữ liệu?',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}]};
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   r=await student.request.post(base+'/api/submissions',{data:{examId:id,answers:{1:'A'}}});assert.equal(r.status(),200,await r.text());
   const sub=(await r.json()).submission;
   const bulk=async(ids)=>owner.request.post(base+'/api/admin/users',{data:{action:'bulk_delete',userIds:ids}});
   r=await bulk([unused.id,author.id]);assert.equal(r.status(),409,await r.text());
   r=await bulk([unused.id,learner.id]);assert.equal(r.status(),409,await r.text());
   assert.equal((await empty.request.get(base+'/api/auth/me').then(r=>r.json())).user.id,unused.id);
   assert.equal((await guest.request.get(base+'/api/submissions/'+sub.id)).status(),403);
   const page=await owner.newPage();await page.goto(base+'/admin');
   await page.getByRole('button',{name:/^Người dùng/}).click();
   await page.getByText('Chỉ xóa tài khoản chưa tạo đề và chưa nộp bài.',{exact:false}).waitFor();
   const studentRow=viewport.width>=768?page.locator('tr').filter({hasText:learner.fullName}):page.locator('div.rounded-2xl').filter({has:page.getByText(learner.fullName,{exact:true})}).filter({has:page.getByRole('button',{name:'Xóa',exact:true})}).last();
   page.once('dialog',d=>d.accept());
   const action=viewport.width>=768?studentRow.getByTitle('Xóa tài khoản'):studentRow.getByRole('button',{name:'Xóa',exact:true});
   const pending=page.waitForResponse(res=>res.url().includes('/api/admin/users?userId=')&&res.request().method()==='DELETE');
   await action.click();
   r=await pending;assert.equal(r.status(),409,await r.text());
   await page.getByText('Không thể xóa tài khoản đã tạo đề hoặc có bài nộp.',{exact:false}).waitFor();
   assert.equal((await student.request.get(base+'/api/submissions/'+sub.id)).status(),200);
   assert.equal((await guest.request.get(base+'/api/submissions/'+sub.id)).status(),403);
   assert.equal((await teacher.request.get(base+'/api/exams/'+id).then(r=>r.json())).isAuthor,true);
   r=await bulk([unused.id,unused.id]);assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).count,1);
   assert.equal((await empty.request.get(base+'/api/auth/me').then(r=>r.json())).user,null);
   const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1,'User tab overflow '+dims);
   console.log('PASS',viewport,'mixed bulk protected, deletion UI conflict, author and private result retained, empty account deleted');
   await Promise.all([owner,teacher,student,empty,guest].map(c=>c.close()));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
