// Synthetic account on disposable localhost PostgreSQL only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),password='QA-AccountRetry-12345';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-account-retry-'+tag,phone='09742'+tag;
 let r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Retry Admin',password}});assert.equal(r.status(),200,await r.text());const actor=(await r.json()).user;
 await prisma.user.update({where:{id:actor.id},data:{role:'ADMIN'}});r=await ctx.request.post(base+'/api/auth/login',{data:{identifier:phone,password}});assert.equal(r.status(),200);
 const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA retry question',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
 r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
 for(const path of ['/', '/settings','/admin']){
  const page=await ctx.newPage();let auth=0,reads=0;
  page.on('request',req=>{if(/\/api\/(admin\/|exams(?:\?|$)|submissions\?)/.test(req.url()))reads++});
  await page.route('**/api/auth/me',route=>{auth++;if(auth===1)return path==='/settings'?route.abort():route.fulfill({status:503,contentType:'application/json',body:'{"success":false}'});return route.continue()});
  await page.goto(base+path);
  await page.getByRole('heading',{name:'Chưa xác nhận được phiên đăng nhập'}).waitFor();assert.equal(new URL(page.url()).pathname,path);assert.equal(reads,0);
  // The unknown session is not presented as a confirmed logged-out user.
  assert.equal(await page.getByRole('link',{name:'Đăng nhập',exact:true}).count(),0);
  await page.getByRole('button',{name:'Thử lại kết nối'}).click();
  if(path==='/'){await page.getByRole('heading',{name:'QA Retry Admin'}).waitFor();await page.getByText(id,{exact:true}).first().waitFor();}
  if(path==='/settings')await page.getByRole('heading',{name:'QA Retry Admin',exact:true}).first().waitFor();
  if(path==='/admin')await page.getByRole('heading',{name:/Quản trị hệ thống/i}).waitFor();
  assert.equal(new URL(page.url()).pathname,path);assert.ok(auth>=2);
  const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'overflow '+path+' '+sw+'/'+w);await page.close();
 }
 const guest=await browser.newContext({viewport,serviceWorkers:'block'}),page=await guest.newPage();
 // Middleware has always redirected requests with no cookie before the React dashboard mounts.
 await page.goto(base+'/');await page.waitForURL('**/login');
 // An expired/invalid cookie passes the presence-only middleware but auth/me confirms null.
 // This exercises the existing confirmed-guest catalog path without changing the middleware.
 await guest.addCookies([{name:'azota_token',value:'QA-expired-invalid-token',url:base}]);
 const pending=page.waitForResponse(res=>res.url().endsWith('/api/exams?public=true'));await page.goto(base+'/');r=await pending;assert.equal(r.status(),200);assert.equal(r.request().headers()['x-zenox-expected-user'],undefined);assert.equal(await page.getByRole('heading',{name:'Chưa xác nhận được phiên đăng nhập'}).count(),0);await page.goto(base+'/settings');await page.waitForURL('**/login?redirect=/settings');await guest.close();
 assert.equal(await prisma.exam.count({where:{id}}),1);assert.equal(await prisma.submission.count({where:{examId:id}}),0);
 console.log('PASS',viewport,'dashboard/settings/admin recover unknown session in place without guest reads or redirects; confirmed guest unchanged; no data mutation');
 await ctx.close();
}}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
