// Actual localhost browser and disposable database; simulated network outage.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const a=await browser.newContext({viewport,serviceWorkers:'block'}),b=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  async function register(ctx,phone,fullName){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password:'QA-AuthRetry-12345'}});assert.equal(r.status(),200,await r.text());return (await r.json()).user;}
  const A=await register(a,'09813'+tag,'QA Retry Account');await register(b,'09814'+tag,'QA Retry Teacher');
  const id='qa-auth-retry-'+tag;
  const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA Retry?',rawText:'QA',score:10,options:[{key:'A',content:'Retry A'},{key:'B',content:'Retry B'}],correctAnswer:'B'}]};
  const r=await b.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
  const p=await a.newPage();let reads=0,calls=0;
  p.on('request',req=>{if(req.url().includes('/api/exams/'+id))reads++});
  // Block optional install-banner storage without disabling the session draft.
  await p.addInitScript(()=>{const original=Storage.prototype.getItem;Storage.prototype.getItem=function(key){if(key==='n5exam_pwa_dismissed_until')throw new DOMException('QA restricted','SecurityError');return original.call(this,key);};});
  await p.route('**/api/auth/me',route=>{
    calls++;
    if(calls===1)return route.fulfill({status:503,contentType:'application/json',body:'{"success":false,"code":"AUTH_UNAVAILABLE"}'});
    if(calls===2)return route.abort('failed');
    return route.continue();
  });
  await p.goto(base+'/exam/'+id);
  const error=p.getByRole('heading',{name:'Chưa xác nhận được phiên đăng nhập'});
  const retry=p.getByRole('button',{name:'Thử lại kết nối'});
  await error.waitFor();assert.equal(reads,0);
  assert.equal(await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).count(),0);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  const failed=p.waitForEvent('requestfailed',req=>req.url().endsWith('/api/auth/me'));await retry.click();await failed;await error.waitFor();
  assert.equal(reads,0);assert.equal(calls,2);
  await retry.click();
  await p.getByRole('heading',{name:id,exact:true}).waitFor();assert.equal(calls,3);assert.ok(reads>=1);
  assert.equal(await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').count(),0);
  await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('Retry B',{exact:true}).click();
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();
  const result=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
  await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();const res=await result;assert.equal(res.status(),200,await res.text());await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].userId,A.id);assert.equal(rows[0].score,10);
  const g=await guest.newPage();await g.goto(base+'/exam/'+id);await g.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').waitFor();assert.equal(await g.getByRole('heading',{name:'Chưa xác nhận được phiên đăng nhập'}).count(),0);
  // A real, controlling service worker must not return a seeded stale private
  // document after loss of network. Only static build assets get the fallback.
  const swc=await browser.newContext({viewport,serviceWorkers:'allow'}),s=await swc.newPage();
  await s.goto(base+'/login');
  await s.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await s.evaluate(async()=>{const cache=await caches.open('n5exam-pwa-v1');for(const path of ['/teacher/exams?qa-cache=1','/exam/qa-offline-private','/_next/static/qa-fixture.js'])await cache.put(path,new Response('QA stale fixture'));});
  await swc.setOffline(true);
  const cached=await s.evaluate(async()=>{const check=async path=>{try{return await (await fetch(path,{cache:'no-store'})).text()}catch{return 'no-response'}};return {teacher:await check('/teacher/exams?qa-cache=1'),exam:await check('/exam/qa-offline-private'),asset:await check('/_next/static/qa-fixture.js')}});
  assert.equal(cached.teacher,'no-response');assert.equal(cached.exam,'no-response');assert.equal(cached.asset,'QA stale fixture');
  console.log('PASS',viewport,'503/network failures block guest downgrade; retry restores verified candidate, one official grade; confirmed guest allowed; service worker never returns cached private pages');
  await Promise.all([a,b,guest,swc].map(c=>c.close()));
}}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
