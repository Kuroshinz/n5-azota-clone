// Local disposable test: initial lease must exist before question UI is rendered.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-initial-lease-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09754'+tag,fullName:'QA Initial Lease',password:'QA-Lease-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[1,2].map(i=>({id:i,type:'multiple_choice',rawText:'QA',content:'QA initial lease '+i,score:5,options:[{key:'A',content:'Lease '+i+' A'},{key:'B',content:'Lease '+i+' B'}],correctAnswer:'A'}));
  const make=async paper=>{const res=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id:paper,title:paper,durationMinutes:20,totalQuestions:2,isPublic:true,settings:{shuffleQuestions:true,shuffleOptions:true},createdAt:new Date().toISOString(),questions}}});assert.equal(res.status(),200,await res.text());};
  await make(id);
  const p=await guest.newPage();
  const enter=async()=>{await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Lease '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();};
  await p.goto(base+'/exam/'+id);
  await p.evaluate(()=>{
    window.qaFirstLease=null;
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){const result=original.call(this,k,v);if(this===sessionStorage&&k.startsWith('zenox:attempt:1:')&&!window.qaFirstLease)window.qaFirstLease={key:k,raw:JSON.parse(v),questionVisible:!!document.querySelector('[id^="question-"][data-display-num]')};return result;};
  });
  const issue=p.waitForResponse(res=>res.url().endsWith('/attempt')&&res.request().method()==='POST');
  await enter();r=await issue;assert.equal(r.status(),200,await r.text());const lease=await r.json();
  await p.getByText('Lease 1 A',{exact:true}).waitFor();
  const first=await p.evaluate(()=>window.qaFirstLease);assert.ok(first);assert.equal(first.questionVisible,false);
  assert.deepEqual(first.raw.answers,{});assert.equal(first.raw.attemptToken,lease.attemptToken);assert.equal(first.raw.deadline,lease.deadline);
  assert.equal(first.raw.attemptId,r.request().postDataJSON().attemptId);
  // No answer event or manual action is needed before reload to preserve the lease.
  await p.reload();await enter();await p.getByText('Đã khôi phục bài trong thẻ này',{exact:true}).waitFor();
  const retained=await p.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),first.key);
  assert.equal(retained.attemptId,first.raw.attemptId);assert.equal(retained.deadline,first.raw.deadline);assert.deepEqual(retained.order,first.raw.order);
  await p.getByText('Lease 1 A',{exact:true}).click();await p.getByText('Lease 2 A',{exact:true}).click();
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();let reply=p.waitForResponse(x=>x.url().endsWith('/api/submissions')&&x.request().method()==='POST');
  await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await reply;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().attemptId,first.raw.attemptId);
  await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  // A competing value written during the lease request must not be overwritten.
  const conflictId=id+'-conflict';await make(conflictId);
  await p.goto(base+'/exam/'+conflictId);
  let foreign;
  await p.route('**/api/exams/*/attempt',async intercepted=>{
    const actual=await intercepted.fetch();assert.equal(actual.status(),200,await actual.text());
    foreign=await p.evaluate(async ({id,name})=>{
      const ident='guest:'+JSON.stringify([name,'']);
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([id,ident,false])));
      const index='zenox:attempt:index:1:'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      const raw='zenox:attempt:1:'+'f'.repeat(64);
      sessionStorage.setItem(index,raw);sessionStorage.setItem(raw,'foreign competing bytes');return {index,raw};
    },{id:conflictId,name:'QA Lease '+tag});
    await intercepted.fulfill({response:actual});
  });
  await enter();await p.getByText('Bản nháp đã thay đổi trong phiên này.',{exact:false}).waitFor();
  assert.equal(await p.evaluate(x=>sessionStorage.getItem(x.index),foreign),foreign.raw);
  assert.equal(await p.evaluate(x=>sessionStorage.getItem(x.raw),foreign),'foreign competing bytes');
  assert.ok(await p.getByRole('button',{name:'Nộp bài',exact:true}).isDisabled());assert.equal(await prisma.submission.count({where:{examId:conflictId}}),0);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'granted initial lease durable before rendering, blank reload keeps order/deadline and one grade; competing index protected before input');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
