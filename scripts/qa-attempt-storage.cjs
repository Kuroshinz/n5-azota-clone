// Local disposable PostgreSQL and synthetic browser storage only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);
assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'});
   const tag=String(viewport.width).padStart(5,'0'),name='QA Storage '+tag;
   let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09680'+tag,fullName:'QA Storage Teacher',password:'LocalFake-98765'}});
   assert.equal(r.status(),200,await r.text());
   const makeExam=async(id,settings)=>{
    const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,settings,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'Storage QA?',score:10,options:[{key:'A',content:'Storage A'},{key:'B',content:'Storage B'}],correctAnswer:'A'}]};
    const response=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(response.status(),200,await response.text());
   };
   const list=async id=>(await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions;
   const page=await guest.newPage();
   const enter=async()=>{
    await page.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);
    await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
    await page.getByText('Storage A',{exact:true}).waitFor();
   };
   const waitDraft=()=>page.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('zenox:attempt:1:')&&JSON.parse(sessionStorage.getItem(k)).answers?.[1]==='A'));
   const replace=()=>page.evaluate(()=>{
    const key=Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'));
    const old=JSON.parse(sessionStorage.getItem(key));
    const raw=JSON.stringify({...old,answers:{1:'B'}});
    sessionStorage.setItem(key,raw);return {key,raw,attemptId:old.attemptId};
   });
   const exportAnswers=async label=>{
    const promise=page.waitForEvent('download');await page.getByRole('button',{name:label,exact:true}).click();
    return JSON.parse(await fs.readFile(await (await promise).path(),'utf8'));
   };
   const id='qa-storage-conflict-'+tag;await makeExam(id);await page.goto(base+'/exam/'+id);await enter();
   await page.getByText('Storage A',{exact:true}).click();await waitDraft();
   const external=await replace();
   let posts=0;page.on('request',req=>{if(req.url().endsWith('/api/submissions')&&req.method()==='POST')posts++;});
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   await page.getByText('Bản nháp đã thay đổi trong phiên này.',{exact:false}).waitFor();
   assert.equal(posts,0);assert.equal((await list(id)).length,0);
   assert.ok(await page.getByRole('button',{name:'Nộp bài',exact:true}).isDisabled());
   assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),external.key),external.raw);
   const current=await exportAnswers('Tải bản nháp hiện tại'),stored=await exportAnswers('Tải bản nháp đã lưu');
   assert.deepEqual(current.answers,{1:'A'});assert.deepEqual(stored.answers,{1:'B'});
   const [sw,vw]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=vw+1);
   page.once('dialog',d=>d.accept());await page.reload();await enter();
   await page.getByText('Đã khôi phục bài trong thẻ này',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   let pending=page.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:'B'});assert.equal(r.request().postDataJSON().attemptId,external.attemptId);
   await page.waitForURL('**/result/**');assert.equal((await list(id)).length,1);
   // Separate paper: if storage changes during a real successful grading, acknowledgement must not erase it.
   const later='qa-storage-ack-'+tag;await makeExam(later);await page.goto(base+'/exam/'+later);await enter();
   await page.getByText('Storage A',{exact:true}).click();await waitDraft();
   let changed;
   await page.route('**/api/submissions',async route=>{
    if(route.request().method()!=='POST')return route.continue();
    const actual=await route.fetch();assert.equal(actual.status(),200,await actual.text());
    changed=await replace();
    return route.fulfill({response:actual});
   });
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   pending=page.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   await page.waitForURL('**/result/**');
   assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),changed.key),changed.raw);
   const rows=await list(later);assert.equal(rows.length,1);assert.equal(rows[0].score,10);
   // Two independent tab-local copies of the same signed attempt may diverge.
   // The second acknowledgement must never erase its different answer sheet.
   const duplicate='qa-storage-duplicate-'+tag;await makeExam(duplicate,{showResultAfterSubmit:'hidden'});
   const first=await guest.newPage(),second=await guest.newPage();
   async function start(tab){
    await tab.goto(base+'/exam/'+duplicate);
    await tab.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);
    await tab.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
    await tab.getByText('Storage A',{exact:true}).waitFor();
   }
   await start(first);await first.getByText('Storage A',{exact:true}).click();
   await first.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('zenox:attempt:1:')&&JSON.parse(sessionStorage.getItem(k)).answers?.[1]==='A'));
   const copy=await first.evaluate(()=>Object.fromEntries(Object.entries(sessionStorage).filter(([k])=>k.startsWith('zenox:attempt:'))));
   const draftKey=Object.keys(copy).find(k=>k.startsWith('zenox:attempt:1:'));
   assert.ok(draftKey);const attemptId=JSON.parse(copy[draftKey]).attemptId;
   await second.goto(base+'/login');
   await second.evaluate(values=>{for(const [key,value] of Object.entries(values))sessionStorage.setItem(key,value)},copy);
   await start(second);await second.getByText('Đã khôi phục bài trong thẻ này',{exact:true}).waitFor();
   await second.getByText('Storage B',{exact:true}).click();
   await second.waitForFunction(key=>JSON.parse(sessionStorage.getItem(key)).answers?.[1]==='B',draftKey);
   const submit=async tab=>{
    await tab.getByRole('button',{name:'Nộp bài',exact:true}).click();
    const response=tab.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
    await tab.getByRole('button',{name:'Xác nhận nộp bài'}).click();return response;
   };
   r=await submit(first);assert.equal(r.status(),200,await r.text());const initial=await r.json();assert.equal(initial.alreadySubmitted,false);assert.equal(initial.submission.score,null);
   await first.waitForURL('**/result/**');
   r=await submit(second);assert.equal(r.status(),200,await r.text());const repeated=await r.json();assert.equal(repeated.alreadySubmitted,true);assert.equal(repeated.submission.id,initial.submission.id);assert.equal(repeated.submission.score,null);assert.deepEqual(repeated.submission.answers,{});
   await second.getByRole('heading',{name:'Lượt thi này đã có bài nộp'}).waitFor();
   const saved=await second.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),draftKey);assert.equal(saved.attemptId,attemptId);assert.deepEqual(saved.answers,{1:'B'});assert.equal(saved.submitted,true);
   const download=second.waitForEvent('download');await second.getByRole('button',{name:'Tải bản nháp hiện tại'}).click();
   const exported=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));assert.equal(exported.attemptId,attemptId);assert.deepEqual(exported.answers,{1:'B'});
   const savedDownload=second.waitForEvent('download');await second.getByRole('button',{name:'Tải bản nháp đã lưu'}).click();
   assert.deepEqual(JSON.parse(await fs.readFile(await (await savedDownload).path(),'utf8')).answers,{1:'B'});
   const official=await list(duplicate);assert.equal(official.length,1);assert.equal(official[0].score,10);assert.deepEqual(official[0].answers,{1:'A'});
   const [receiptWidth,receiptViewport]=await second.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(receiptWidth<=receiptViewport+1);
   await second.getByRole('link',{name:'Xem bài đã nộp'}).click();await second.waitForURL('**/result/**');await second.getByText('Kết quả được ẩn',{exact:true}).waitFor();
   assert.deepEqual(await second.evaluate(key=>JSON.parse(sessionStorage.getItem(key)).answers,draftKey),{1:'B'});
   console.log('PASS',viewport,'conflicting storage blocked without grading, both answer drafts exported, reload correct attempt; successful acknowledgement preserved later bytes; duplicate receipt preserved divergent tab draft and first hidden grade');
   await teacher.close();await guest.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
