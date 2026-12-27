// Real production localhost and disposable PostgreSQL only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-fresh-lease-authority-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09397'+tag,fullName:'QA Fresh Lease Teacher',password:'QA-Fresh-12345'}});assert.equal(r.status(),200,await r.text());
  const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA fresh lease',score:10,options:[{key:'A',content:'Fresh A'},{key:'B',content:'Fresh B'}],correctAnswer:'A'};
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:1,totalQuestions:1,isPublic:true,settings:{startTime:new Date(Date.now()-60000).toISOString(),endTime:new Date(Date.now()+180000).toISOString()},createdAt:new Date().toISOString(),questions:[question]}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();await p.goto(base+'/exam/'+id);
  await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Fresh '+tag);
  const start=p.getByRole('button',{name:'Bắt đầu làm bài thi'});await start.waitFor();assert.ok(await start.isEnabled());
  const before=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam,newEnd=new Date(Date.now()+3600000).toISOString();
  r=await teacher.request.put(base+'/api/exams/'+id,{data:{durationMinutes:20,editRevision:before.editRevision,settings:{endTime:newEnd}}});assert.equal(r.status(),200,await r.text());
  const issue=p.waitForResponse(x=>x.url().endsWith('/attempt')&&x.request().method()==='POST');await start.click();r=await issue;assert.equal(r.status(),200,await r.text());const grant=await r.json();
  assert.equal(grant.deadline-grant.serverNow,1200000);assert.ok(grant.deadline>Date.parse(before.settings.endTime));
  await p.getByText('Fresh A',{exact:true}).click();
  const draft=await p.evaluate(()=>{const key=Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'));return JSON.parse(sessionStorage.getItem(key));});
  assert.equal(draft.deadline,grant.deadline);assert.deepEqual(draft.answers,{1:'A'});assert.equal(draft.attemptToken,grant.attemptToken);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const reply=p.waitForResponse(x=>x.url().endsWith('/api/submissions')&&x.request().method()==='POST');
  await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await reply;assert.equal(r.status(),200,await r.text());await p.waitForURL('**/result/**');assert.equal(r.request().postDataJSON().attemptId,draft.attemptId);
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'fresh official grant supersedes stale lobby duration and closing boundary; exact draft and one grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
