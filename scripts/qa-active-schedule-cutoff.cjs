// Actual production localhost using only disposable PostgreSQL.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-active-schedule-cutoff-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09403'+tag,fullName:'QA Active Cutoff',password:'QA-Cutoff-12345'}});assert.equal(r.status(),200,await r.text());
  const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA active cutoff',score:10,options:[{key:'A',content:'Cutoff A'},{key:'B',content:'Cutoff B'}],correctAnswer:'A'};
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),settings:{startTime:new Date(Date.now()-60000).toISOString()},questions:[question]}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage(),path=base+'/api/exams/'+id;await p.goto(base+'/exam/'+id);
  await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Cutoff '+tag);
  const issue=p.waitForResponse(x=>x.url()===path+'/attempt'&&x.request().method()==='POST');
  await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();r=await issue;assert.equal(r.status(),200,await r.text());const lease=await r.json();await p.getByText('Cutoff A',{exact:true}).click();
  const key=await p.evaluate(()=>Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'))),draft=()=>p.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),key);
  const first=await draft();assert.equal(first.deadline,lease.deadline);assert.deepEqual(first.answers,{1:'A'});
  async function setEnd(endTime){const res=await teacher.request.put(path,{data:{settings:{endTime}}});assert.equal(res.status(),200,await res.text());}
  async function focus(){const read=p.waitForResponse(x=>x.url()===path&&x.request().method()==='GET');await p.evaluate(()=>window.dispatchEvent(new Event('focus')));const res=await read;assert.equal(res.status(),200,await res.text());return res.json();}
  await setEnd(new Date(lease.deadline+3600000).toISOString());await focus();await p.waitForTimeout(150);
  assert.equal((await draft()).deadline,lease.deadline,'later schedule cannot expand signed grant');
  const cutoff=Date.now()+6500;await setEnd(new Date(cutoff).toISOString());
  const collect=p.waitForResponse(x=>x.url().endsWith('/api/submissions')&&x.request().method()==='POST',{timeout:16000});
  await focus();
  await p.getByText('Giáo viên đã cập nhật hạn nộp sớm hơn. Thời gian còn lại đã được điều chỉnh; bài làm vẫn được giữ.',{exact:true}).waitFor();
  const saved=await draft();assert.equal(saved.deadline,cutoff);assert.equal(saved.attemptId,first.attemptId);assert.equal(saved.attemptToken,lease.attemptToken);assert.deepEqual(saved.answers,{1:'A'});assert.deepEqual(saved.order,first.order);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  r=await collect;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().attemptId,first.attemptId);assert.deepEqual(r.request().postDataJSON().answers,{1:'A'});await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'active exam keeps signed lease and answer sheet; later schedule cannot extend it, verified earlier closure persists and collects exactly one grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
