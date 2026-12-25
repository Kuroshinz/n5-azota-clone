// Fake accounts and exam storage exclusively on disposable localhost.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/zenox_qa_delete');assert.ok(url.port);assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),page=await ctx.newPage(),tag=String(viewport.width).padStart(5,'0'),phone='09804'+tag,oldPassword='QA-Cookie-123456',newPassword='QA-Cookie-654321';
  await page.goto(base+'/register');
  await page.evaluate(()=>{localStorage.setItem('azota_token','synthetic-legacy-token');localStorage.setItem('zenox:kept-pref','yes');sessionStorage.setItem('qa:kept-draft','synthetic');});
  await page.reload();
  await page.getByPlaceholder('Ví dụ: Nguyễn Văn A').fill('QA Cookie '+tag);
  await page.getByPlaceholder('Ví dụ: 0988776655').fill(phone);
  await page.getByPlaceholder('Tạo mật khẩu...').fill(oldPassword);await page.getByPlaceholder('Nhập lại mật khẩu...').fill(oldPassword);
  const response=page.waitForResponse(r=>r.url().endsWith('/api/auth/register')&&r.request().method()==='POST');
  await page.locator('button[type=submit]').click();const reg=await response;assert.equal(reg.status(),200);assert.equal(reg.request().headers()['x-zenox-cookie-session'],'1');await page.waitForURL(u=>u.pathname!=='/register');
  const verified=async()=>{
   const cookie=(await ctx.cookies(base)).find(c=>c.name==='azota_token');assert.ok(cookie?.httpOnly&&cookie.value);
   const values=await page.evaluate(()=>({cookie:document.cookie,token:localStorage.getItem('azota_token'),pref:localStorage.getItem('zenox:kept-pref'),draft:sessionStorage.getItem('qa:kept-draft')}));
   assert.ok(!values.cookie.includes('azota_token='));assert.equal(values.token,null);assert.equal(values.pref,'yes');assert.equal(values.draft,'synthetic');
   return cookie;
  };
  await page.goto(base+'/settings');await page.getByText('QA Cookie '+tag,{exact:true}).first().waitFor();const original=await verified();
  await page.getByRole('button',{name:'Đổi mật khẩu & Bảo mật'}).click();await page.getByPlaceholder('Nhập mật khẩu hiện tại...').fill(oldPassword);await page.getByPlaceholder('Tối thiểu 8 ký tự...').fill(newPassword);await page.getByPlaceholder('Nhập lại mật khẩu mới...').fill(newPassword);
  const changed=page.waitForResponse(r=>r.url().endsWith('/api/auth/change-password')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Xác nhận đổi mật khẩu'}).click();const res=await changed;assert.equal(res.status(),200);assert.equal((await res.json()).token,undefined);
  await page.getByText('Đổi mật khẩu thành công!',{exact:false}).waitFor();const updated=await verified();assert.notEqual(updated.value,original.value);
  const stale=await browser.newContext();await stale.addCookies([original]);assert.equal((await (await stale.request.get(base+'/api/auth/me')).json()).user,null);await stale.close();
  const unavailable=r=>r.fulfill({status:503,contentType:'application/json',body:'{"success":false}'});
  await page.route('**/api/auth/logout',unavailable);
  const dialog=page.waitForEvent('dialog');const click=page.getByRole('button',{name:'Đăng xuất',exact:true}).first().click();const alert=await dialog;assert.match(alert.message(),/Chưa thể đăng xuất/);await alert.accept();await click;
  assert.ok(page.url().endsWith('/settings'));assert.equal((await (await ctx.request.get(base+'/api/auth/me')).json()).user.fullName,'QA Cookie '+tag);await page.unroute('**/api/auth/logout',unavailable);
  await page.getByRole('button',{name:'Đăng xuất',exact:true}).first().click();await page.waitForURL('**/login');assert.equal((await (await ctx.request.get(base+'/api/auth/me')).json()).user,null);assert.ok(!(await ctx.cookies(base)).some(c=>c.name==='azota_token'));
  await page.getByPlaceholder('Ví dụ: 0988xxxxxx hoặc email@domain.com').fill(phone);await page.getByPlaceholder('Nhập mật khẩu...').fill(newPassword);
  const logged=page.waitForResponse(r=>r.url().endsWith('/api/auth/login')&&r.request().method()==='POST');await page.getByRole('button',{name:'Đăng nhập ngay'}).click();const login=await logged;assert.equal(login.status(),200);assert.equal(login.request().headers()['x-zenox-cookie-session'],'1');await page.waitForURL(u=>u.pathname!=='/login');
  await page.goto(base+'/settings');await page.getByText('QA Cookie '+tag,{exact:true}).first().waitFor();await verified();
  const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'mobile overflow '+sw+' '+w);
  console.log('PASS',viewport,'HttpOnly register/login/change, legacy token cleanup, failed logout refusal and confirmed logout, draft retained');
  await ctx.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
