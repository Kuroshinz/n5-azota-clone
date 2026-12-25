// Disposable PostgreSQL localhost only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3107);
assert.ok(process.env.QA_TEST_ADMIN_TOKEN);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const owner=await browser.newContext({viewport}),teacher=await browser.newContext({viewport}),actor=await browser.newContext({viewport}),other=await browser.newContext({viewport});
   await owner.addCookies([{name:'azota_token',value:process.env.QA_TEST_ADMIN_TOKEN,url:base}]);
   const tag=String(viewport.width).padStart(5,'0');
   const oldPassword='FakeQA-123456',newPassword='NewFake-123456',resetPassword='OwnerFake-123456';
   async function register(ctx,phone,name){
    const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:oldPassword}});
    assert.equal(r.status(),200,await r.text());return (await r.json()).user;
   }
   await register(teacher,'09791'+tag,'QA Password Teacher');
   const phone='09792'+tag;
   const user=await register(actor,phone,'QA Password Student');
   let r=await other.request.post(base+'/api/auth/login',{data:{identifier:phone,password:oldPassword}});assert.equal(r.status(),200,await r.text());
   const id='qa-password-'+tag;
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA phiên đăng nhập?',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}]};
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const examPage=await other.newPage();await examPage.goto(base+'/exam/'+id);
   await examPage.getByText('QA Password Student',{exact:true}).first().waitFor();
   await examPage.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await examPage.getByText('Chọn A',{exact:true}).click();
   const settings=await actor.newPage();await settings.goto(base+'/settings');
   await settings.getByRole('button',{name:'Đổi mật khẩu & Bảo mật'}).click();
   await settings.getByPlaceholder('Nhập mật khẩu hiện tại...').fill(oldPassword);
   await settings.getByPlaceholder('Tối thiểu 8 ký tự...').fill(newPassword);
   await settings.getByPlaceholder('Nhập lại mật khẩu mới...').fill(newPassword);
   const changePending=settings.waitForResponse(res=>res.url().endsWith('/api/auth/change-password')&&res.request().method()==='POST');
   await settings.getByRole('button',{name:'Xác nhận đổi mật khẩu'}).click();
   r=await changePending;assert.equal(r.status(),200,await r.text());
   await settings.getByText('Đổi mật khẩu thành công!',{exact:false}).waitFor();
   const updated=(await r.json()).token;assert.equal(updated,undefined);
   const cookie=(await actor.cookies(base)).find(c=>c.name==='azota_token');assert.ok(cookie?.httpOnly&&cookie.value);
   assert.equal(await settings.evaluate(()=>localStorage.getItem('azota_token')),null);
   assert.equal((await actor.request.get(base+'/api/auth/me').then(r=>r.json())).user.id,user.id);
   await settings.reload();await settings.getByText('QA Password Student',{exact:true}).first().waitFor();
   assert.equal((await other.request.get(base+'/api/auth/me').then(r=>r.json())).user,null);
   // The already-open exam retains the user's draft and cannot submit as guest.
   await examPage.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const pending=examPage.waitForResponse(res=>res.url().endsWith('/api/submissions')&&res.request().method()==='POST');
   await examPage.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   r=await pending;assert.equal(r.status(),401,await r.text());assert.equal((await r.json()).code,'AUTH_SESSION_INVALID');
   const download=examPage.waitForEvent('download');
   await examPage.getByRole('button',{name:'Tải bản nháp',exact:true}).click();
   const saved=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));assert.deepEqual(saved.answers,{1:'A'});
   assert.equal((await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions.length,0);
   r=await other.request.post(base+'/api/auth/login',{data:{identifier:phone,password:oldPassword}});assert.equal(r.status(),400);
   r=await other.request.post(base+'/api/auth/login',{data:{identifier:phone,password:newPassword}});assert.equal(r.status(),200,await r.text());
   r=await owner.request.post(base+'/api/admin/users',{data:{action:'owner_reset_password',targetUserId:user.id,newPassword:resetPassword}});assert.equal(r.status(),200,await r.text());
   assert.equal((await actor.request.get(base+'/api/auth/me').then(r=>r.json())).user,null);
   assert.equal((await other.request.get(base+'/api/auth/me').then(r=>r.json())).user,null);
   r=await actor.request.post(base+'/api/auth/login',{data:{identifier:phone,password:resetPassword}});assert.equal(r.status(),200,await r.text());
   assert.equal((await actor.request.get(base+'/api/auth/me').then(r=>r.json())).user.id,user.id);
   const dims=await examPage.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1,'Revoked session overflow '+dims);
   console.log('PASS',viewport,'password change refreshes current session, revoked exam draft retained, Owner reset revokes both other bound tokens');
   await Promise.all([owner,teacher,actor,other].map(c=>c.close()));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
