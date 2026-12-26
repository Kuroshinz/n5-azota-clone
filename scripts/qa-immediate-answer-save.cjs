// Synthetic localhost only. Inspect the storage and exit guard before React's next effect.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-immediate-answers-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09746'+tag,fullName:'QA Immediate Teacher',password:'QA-Immediate-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[1,2].map(i=>({id:i,type:'multiple_choice',rawText:'QA',content:'Durability question '+i,score:5,options:[{key:'A',content:'Durability '+i+' A'},{key:'B',content:'Durability '+i+' B'}],correctAnswer:i===1?'B':'A'}));
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:2,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();
  const enter=async()=>{await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Immediate '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('Durability 1 A',{exact:true}).waitFor();};
  await p.goto(base+'/exam/'+id);await enter();
  const draftKey=await p.waitForFunction(()=>Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'))).then(x=>x.jsonValue());
  // A single JS task: two answer events, then inspect persistence before a later render/effect.
  const immediate=await p.getByText('Durability 1 B',{exact:true}).evaluate((el,key)=>{
    const a=[...document.querySelectorAll('#question-1 button')].find(b=>b.textContent.includes('Durability 1 A'));
    a.click();el.click();
    return JSON.parse(sessionStorage.getItem(key));
  },draftKey);
  assert.deepEqual(immediate.answers,{1:'B'});
  await p.reload();await enter();await p.getByText('Đã khôi phục bài trong thẻ này',{exact:true}).waitFor();
  assert.equal(await p.locator('#question-1 button').filter({hasText:'Durability 1 B'}).evaluate(e=>e.className.includes('border-indigo-600')),true);
  // A quota error and immediate attempted unload occur in the same input task.
  const failed=await p.getByText('Durability 2 A',{exact:true}).evaluate((el,key)=>{
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){if(k===key)throw new DOMException('QA quota','QuotaExceededError');return original.call(this,k,v);};
    el.click();
    const unload=new Event('beforeunload',{cancelable:true});window.dispatchEvent(unload);
    return {warn:unload.defaultPrevented,stored:JSON.parse(sessionStorage.getItem(key)).answers};
  },draftKey);
  assert.equal(failed.warn,true);assert.deepEqual(failed.stored,{1:'B'});
  await p.getByRole('status').filter({hasText:'Không lưu được bản nháp. Hãy giữ nguyên thẻ này.'}).waitFor();
  const download=p.waitForEvent('download');await p.getByRole('button',{name:'Tải bản nháp hiện tại',exact:true}).click();
  assert.deepEqual(JSON.parse(await fs.readFile(await (await download).path(),'utf8')).answers,{1:'B',2:'A'});
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const pending=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
  await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:'B',2:'A'});assert.equal(r.request().postDataJSON().attemptId,immediate.attemptId);
  await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'same-task input persists latest answer, reload restores same attempt; immediate quota failure guards exit, in-memory backup and submit keep both answers and one grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
