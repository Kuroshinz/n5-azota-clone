// Real disposable localhost: reject a valid unrelated lease and inconsistent acknowledgement before showing any question.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-lease-binding-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09390'+tag,fullName:'QA Lease Binding Teacher',password:'QA-Lease-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[{id:1,type:'multiple_choice',rawText:'QA',content:'QA lease bound question',score:10,options:[{key:'A',content:'QA lease A'},{key:'B',content:'QA lease B'}],correctAnswer:'A'}];
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();await p.goto(base+'/exam/'+id);
  const name=p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...'),phone=p.getByPlaceholder('Ví dụ: Lớp 12A1 hoặc 0912...'),start=p.getByRole('button',{name:'Bắt đầu làm bài thi'}),warning=p.getByText('Mã xác nhận bắt đầu không khớp với lượt thi này. Chưa mở bài; hãy thử lại.',{exact:true});
  await name.fill('QA lease '+tag);await phone.fill('QA class');let call=0,original,release,held;const wait=new Promise(r=>held=r),hold=new Promise(r=>release=r);
  await p.route('**/api/exams/*/attempt',async route=>{
    call++;const body=route.request().postDataJSON();original=body;
    if(call===1){
      const other=await guest.request.post(route.request().url(),{data:{...body,attemptId:randomUUID()}});assert.equal(other.status(),200,await other.text());const lease=await other.json();assert.notEqual(lease.attemptId,body.attemptId);assert.equal(lease.userId,null);
      held();await hold;return route.fulfill({status:200,json:lease});
    }
    const actual=await route.fetch();assert.equal(actual.status(),200,await actual.text());const lease=await actual.json();assert.equal(lease.attemptId,body.attemptId);assert.equal(lease.examId,id);assert.equal(lease.examVersion,body.examVersion);
    if(call===2)return route.fulfill({status:200,json:{...lease,deadline:lease.deadline+1000}});
    return route.fulfill({response:actual});
  });
  const drafts=()=>p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k))));
  await start.click();await wait;assert.equal(await name.isDisabled(),true);assert.equal(await phone.isDisabled(),true);assert.equal(await p.locator('#question-1').count(),0);release();await warning.waitFor();assert.deepEqual(await drafts(),[]);assert.equal(await name.isEnabled(),true);
  await start.click();await warning.waitFor();assert.equal(await p.locator('#question-1').count(),0);assert.deepEqual(await drafts(),[]);
  await start.click();await p.locator('#question-1').waitFor();assert.equal(call,3);const [saved]=await drafts();assert.equal(saved.attemptId,original.attemptId);assert.equal(saved.attemptToken.split('.')[1],String(saved.deadline));
  await p.getByText('QA lease A',{exact:true}).click();
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const pending=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().attemptId,saved.attemptId);assert.equal(r.request().postDataJSON().studentName,'QA lease '+tag);await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'foreign signed lease and inconsistent deadline refused before draft/answer UI, identity frozen during wait, retry exact lease and one grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
