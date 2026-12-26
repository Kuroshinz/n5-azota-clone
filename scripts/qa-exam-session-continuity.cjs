// Disposable local database and actual browser only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),pin='QA-entry-12345',password='QA-session-12345';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const a=await browser.newContext({viewport,serviceWorkers:'block'}),b=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  async function register(ctx,phone,fullName){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password}});assert.equal(r.status(),200,await r.text());return {user:(await r.json()).user,cookie:(await ctx.cookies(base)).find(c=>c.name==='azota_token')};}
  const A=await register(a,'09807'+tag,'QA Candidate Session A'),B=await register(b,'09808'+tag,'QA Owner Session B');
  const id='qa-session-continuity-'+tag,privateId=id+'-private',q={id:1,type:'multiple_choice',content:'QA session question',rawText:'QA',score:10,options:[{key:'A',content:'Choice A'},{key:'B',content:'Choice B'}],correctAnswer:'B'};
  for(const [paperId,isPublic] of [[id,true],[privateId,false]]){
   const r=await b.request.post(base+'/api/exams',{data:{publish:true,exam:{id:paperId,title:paperId,durationMinutes:20,totalQuestions:1,isPublic,createdAt:new Date().toISOString(),questions:[q],settings:{password:pin}}}});assert.equal(r.status(),200,await r.text());
  }
  const p=await a.newPage(),owner=await b.newPage();
  // A privileged paper may be read for current owner, but not written to shared browser storage.
  await owner.goto(base+'/exam/'+privateId);await owner.getByRole('heading',{name:privateId,exact:true}).waitFor();
  assert.equal(await owner.evaluate(()=>localStorage.getItem('azota_exams')),null);
  // Hold A's verified profile response while another tab replaces the cookie with B.
  await p.route('**/api/auth/me',async route=>{const r=await route.fetch();await a.addCookies([B.cookie]);await route.fulfill({response:r});},{times:1});
  let pending=p.waitForResponse(r=>r.url().endsWith('/api/exams/'+privateId)&&r.request().method()==='GET');
  await p.goto(base+'/exam/'+privateId);let r=await pending;assert.equal(r.status(),409);assert.equal(r.request().headers()['x-zenox-expected-user'],A.user.id);
  await p.getByText('Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại đúng tài khoản.',{exact:true}).waitFor();
  assert.equal(await p.getByRole('heading',{name:privateId,exact:true}).count(),0);
  assert.equal(await p.evaluate(()=>localStorage.getItem('azota_exams')),null);
  await a.addCookies([A.cookie]);await p.goto(base+'/exam/'+id);
  const pinField=p.getByPlaceholder('Nhập mật khẩu do giáo viên cung cấp...');await pinField.fill(pin);
  await a.addCookies([B.cookie]);pending=p.waitForResponse(r=>r.url().endsWith('/api/auth/exam-access')&&r.request().method()==='POST');
  await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();r=await pending;assert.equal(r.status(),409);assert.equal(r.request().headers()['x-zenox-expected-user'],A.user.id);
  await p.getByText('Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại đúng tài khoản.',{exact:true}).waitFor();
  await a.addCookies([A.cookie]);await pinField.fill(pin);
  pending=p.waitForResponse(r=>r.url().endsWith('/attempt')&&r.request().method()==='POST');
  await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();r=await pending;assert.equal(r.status(),200,await r.text());const attemptId=r.request().postDataJSON().attemptId;
  await p.getByText('Choice A',{exact:true}).click();
  const draft=async()=>p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
  await p.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('zenox:attempt:1:')&&JSON.parse(sessionStorage.getItem(k)).answers[1]==='A'));
  const before=await draft();assert.equal(before.attemptId,attemptId);
  await a.addCookies([B.cookie]);pending=p.waitForResponse(r=>r.url().endsWith('/api/exams/'+id)&&r.request().method()==='GET');
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));r=await pending;assert.equal(r.status(),409);
  await p.getByText(/Bài làm và giờ thi vẫn được giữ nguyên/).waitFor();
  await p.getByText('Choice B',{exact:true}).click();
  await p.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('zenox:attempt:1:')&&JSON.parse(sessionStorage.getItem(k)).answers[1]==='B'));
  const changed=await draft();assert.equal(changed.attemptId,before.attemptId);assert.equal(changed.deadline,before.deadline);assert.equal(changed.attemptToken,before.attemptToken);
  await a.addCookies([A.cookie]);pending=p.waitForResponse(r=>r.url().endsWith('/api/exams/'+id)&&r.request().method()==='GET');
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));r=await pending;assert.equal(r.status(),200);
  await p.getByText(/Bài làm và giờ thi vẫn được giữ nguyên/).waitFor({state:'hidden'});
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();pending=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
  await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().attemptId,attemptId);assert.deepEqual(r.request().postDataJSON().answers,{1:'B'});
  await p.waitForURL('**/result/**');const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].userId,A.user.id);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'private paper/PIN actor-bound; live mismatch warning retains answers and clock; correct account submits once; no shared paper cache');await a.close();await b.close();
 }}finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
