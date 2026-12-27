// Disposable localhost: oversized short answer remains editable and is not silently truncated or sealed.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-short-answer-boundary-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09387'+tag,fullName:'QA Short Answer Teacher',password:'QA-Short-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[{id:1,type:'short_answer',rawText:'QA',content:'QA short answer size',score:10,options:[],acceptedAnswers:['12']}];
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();let posts=0;p.on('request',r=>{if(r.url().endsWith('/api/submissions')&&r.method()==='POST')posts++;});
  const enter=async()=>{await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Short '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.locator('#question-1').waitFor();};
  await p.goto(base+'/exam/'+id);await enter();
  const q=p.locator('#question-1'),input=q.locator('input'),submit=p.getByRole('button',{name:'Nộp bài',exact:true}),huge='á'.repeat(16385);
  const read=()=>p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
  const original=await read();
  await input.fill(huge);
  const warning=q.getByText('Câu trả lời quá dài. Hãy rút gọn; nội dung gốc không bị cắt.',{exact:true});
  await warning.waitFor();assert.equal(await input.inputValue(),huge);assert.equal(await input.getAttribute('aria-invalid'),'true');assert.equal(await submit.isDisabled(),true);assert.equal(await input.isEnabled(),true);
  const saved=await read();assert.equal(saved.attemptId,original.attemptId);assert.equal(saved.submitted,false);assert.deepEqual(saved.answers,{1:huge});assert.equal(posts,0);
  const download=p.waitForEvent('download');await p.getByRole('button',{name:'Tải bản nháp hiện tại',exact:true}).click();assert.deepEqual(JSON.parse(await fs.readFile(await(await download).path(),'utf8')).answers,{1:huge});
  await p.reload();await enter();await warning.waitFor();assert.equal(await input.inputValue(),huge);assert.deepEqual(await read(),saved);assert.equal(await submit.isDisabled(),true);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await input.fill('12');await warning.waitFor({state:'hidden'});assert.equal(await submit.isEnabled(),true);await submit.click();
  const sent=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await sent;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:'12'});assert.equal(r.request().postDataJSON().attemptId,original.attemptId);
  await p.waitForURL('**/result/**');const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);assert.equal(posts,1);
  console.log('PASS',viewport,'oversized short answer stays exact in draft/export/reload, manual submit blocked until corrected; one correct grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
