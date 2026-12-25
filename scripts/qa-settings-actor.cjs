// Synthetic accounts against disposable localhost only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const password='QA-Settings-12345',newPassword='QA-Settings-67890';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try {for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const a=await browser.newContext({viewport,serviceWorkers:'block'}),b=await browser.newContext({serviceWorkers:'block'}),p=await a.newPage(),tag=String(viewport.width).padStart(5,'0');
  async function register(ctx,phone,fullName){
   const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password}});assert.equal(r.status(),200,await r.text());
   return {user:(await r.json()).user,cookie:(await ctx.cookies(base)).find(c=>c.name==='azota_token')};
  }
  const A=await register(a,'09805'+tag,'QA Settings A'),B=await register(b,'09806'+tag,'QA Settings B');
  const headers={'x-zenox-expected-user':B.user.id};
  await p.goto(base+'/settings');await p.waitForFunction(()=>document.querySelector('input[placeholder="Nhập họ và tên đầy đủ..."]')?.value==='QA Settings A');
  // Simulate another tab changing the shared browser cookie, leaving the form on A.
  await a.addCookies([B.cookie]);
  const response=(path,method)=>p.waitForResponse(r=>r.url().endsWith(path)&&r.request().method()===method);
  const reject=async(pending)=>{const r=await pending;assert.equal(r.status(),409);assert.equal(r.request().headers()['x-zenox-expected-user'],A.user.id);};
  await p.getByPlaceholder('Nhập họ và tên đầy đủ...').fill('Should Never Save');
  let pending=response('/api/auth/me','PUT');await p.getByRole('button',{name:'Lưu thay đổi hồ sơ'}).click();await reject(pending);
  await p.getByText(/Phiên đăng nhập đã thay đổi/).first().waitFor();
  pending=response('/api/auth/recovery-code','GET');await p.getByRole('button',{name:'Đổi mật khẩu & Bảo mật'}).click();await reject(pending);
  await p.getByPlaceholder('Nhập mật khẩu hiện tại...').fill(password);await p.getByPlaceholder('Tối thiểu 8 ký tự...').fill(newPassword);await p.getByPlaceholder('Nhập lại mật khẩu mới...').fill(newPassword);
  pending=response('/api/auth/change-password','POST');await p.getByRole('button',{name:'Xác nhận đổi mật khẩu'}).click();await reject(pending);
  const recovery=p.locator('section[aria-labelledby=recovery-title]');
  await recovery.locator('input').fill(password);pending=response('/api/auth/recovery-code','POST');await recovery.getByRole('button',{name:'Tạo mã dự phòng'}).click();await reject(pending);
  assert.equal((await (await b.request.get(base+'/api/auth/me')).json()).user.fullName,'QA Settings B');
  assert.equal((await (await b.request.get(base+'/api/auth/recovery-code',{headers})).json()).createdAt,null);
  assert.equal((await b.request.post(base+'/api/auth/login',{data:{identifier:B.user.phone,password}})).status(),200);
  // Correct actor can recover and download; switched actor cannot download an old displayed code.
  await a.addCookies([A.cookie]);await p.reload();await p.getByRole('button',{name:'Đổi mật khẩu & Bảo mật'}).click();await recovery.locator('input').fill(password);
  pending=response('/api/auth/recovery-code','POST');await recovery.getByRole('button',{name:'Tạo mã dự phòng'}).click();assert.equal((await pending).status(),200);await recovery.locator('code').waitFor();
  const file=p.waitForEvent('download');await recovery.getByRole('button',{name:'Tải tệp .txt'}).click();assert.equal((await file).suggestedFilename(),'zenox-exam-ma-du-phong.txt');
  await a.addCookies([B.cookie]);pending=response('/api/auth/recovery-code','GET');await recovery.getByRole('button',{name:'Tải tệp .txt'}).click();await reject(pending);await recovery.locator('code').waitFor({state:'hidden'});
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await a.addCookies([A.cookie]);await p.reload();await p.getByPlaceholder('Nhập họ và tên đầy đủ...').fill('QA Settings A Updated');pending=response('/api/auth/me','PUT');await p.getByRole('button',{name:'Lưu thay đổi hồ sơ'}).click();assert.equal((await pending).status(),200);
  console.log('PASS',viewport,'stale account profile/password/recovery denied; B unchanged; correct actor can update and download');await a.close();await b.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
