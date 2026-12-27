// Real localhost production UI/API, disposable database only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-signed-resume-deadline-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09396'+tag,fullName:'QA Signed Resume Teacher',password:'QA-Deadline-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[1,2].map(i=>({id:i,type:'multiple_choice',rawText:'QA',content:'QA signed '+i,score:5,options:[{key:'A',content:'Signed '+i+' A'},{key:'B',content:'Signed '+i+' B'}],correctAnswer:'A'}));
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:2,isPublic:true,settings:{shuffleQuestions:true,shuffleOptions:true},createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();let issues=0;
  p.on('request',r=>{if(r.url().endsWith('/attempt')&&r.method()==='POST')issues++;});
  const enter=async()=>{await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Signed '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();};
  await p.goto(base+'/exam/'+id);const issue=p.waitForResponse(res=>res.url().endsWith('/attempt')&&res.request().method()==='POST');await enter();r=await issue;assert.equal(r.status(),200,await r.text());const lease=await r.json();
  await p.getByText('Signed 1 A',{exact:true}).click();
  const first=await p.evaluate(()=>{const key=Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'));return {key,raw:JSON.parse(sessionStorage.getItem(key))};});
  assert.equal(first.raw.deadline,lease.deadline);assert.deepEqual(first.raw.answers,{1:'A'});
  const before=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
  r=await teacher.request.put(base+'/api/exams/'+id,{data:{durationMinutes:1,editRevision:before.editRevision}});assert.equal(r.status(),200,await r.text());
  const after=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;assert.equal(after.durationMinutes,1);
  const restore=async()=>{await p.reload();await enter();await p.getByText('Đã khôi phục bài trong thẻ này',{exact:true}).waitFor();
   const current=await p.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),first.key);
   assert.equal(current.attemptId,first.raw.attemptId);assert.equal(current.attemptToken,lease.attemptToken);assert.equal(current.deadline,lease.deadline);assert.deepEqual(current.answers,{1:'A'});assert.deepEqual(current.order,first.raw.order);assert.equal(issues,1);
  };
  await restore();
  // Simulate inconsistent local storage, not a change of the signed server grant.
  await p.evaluate(({key,deadline})=>{const raw=JSON.parse(sessionStorage.getItem(key));raw.deadline=deadline+3600000;sessionStorage.setItem(key,JSON.stringify(raw));},{key:first.key,deadline:lease.deadline});
  await restore();
  await p.getByText('Signed 2 A',{exact:true}).click();
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const reply=p.waitForResponse(x=>x.url().endsWith('/api/submissions')&&x.request().method()==='POST');
  await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await reply;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().attemptId,first.raw.attemptId);assert.deepEqual(r.request().postDataJSON().answers,{1:'A',2:'A'});await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'duration edit and inflated local deadline cannot shorten/extend signed grant; same lease, order, answers and one grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
