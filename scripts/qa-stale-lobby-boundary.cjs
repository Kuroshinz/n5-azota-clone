// Production localhost with disposable PostgreSQL fixtures only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09406'+tag,fullName:'QA Stale Lobby',password:'QA-Lobby-12345'}});assert.equal(r.status(),200,await r.text());
  const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA stale lobby',score:10,options:[{key:'A',content:'Lobby A'},{key:'B',content:'Lobby B'}],correctAnswer:'A'};
  async function create(suffix){const id='qa-stale-lobby-'+suffix+'-'+tag,end=Date.now()+4000,path=base+'/api/exams/'+id;
    const res=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),settings:{startTime:new Date(Date.now()-60000).toISOString(),endTime:new Date(end).toISOString()},questions:[question]}}});assert.equal(res.status(),200,await res.text());
    const p=await guest.newPage();await p.goto(base+'/exam/'+id);await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Lobby '+suffix);
    const start=p.getByRole('button',{name:'Bắt đầu làm bài thi'});await start.waitFor();assert.ok(await start.isEnabled());return {id,end,path,p,start};}
  const opened=await create('reopen');
  const later=Date.now()+180000; r=await teacher.request.put(opened.path,{data:{settings:{endTime:new Date(later).toISOString()}}});assert.equal(r.status(),200,await r.text());
  await opened.p.waitForTimeout(Math.max(0,opened.end-Date.now()+250));
  let strayAttempts=0;
  await opened.p.route('**/attempt',route=>{strayAttempts++;return route.continue();});
  const badVersion=async route=>{if(route.request().method()!=='GET')return route.continue();const response=await route.fetch();const json=await response.json();json.examVersion='f'.repeat(64);await route.fulfill({response,json});};
  await opened.p.route(opened.path,badVersion);
  await opened.start.click();await opened.p.getByText('Quyền truy cập hoặc phiên bản đề đã thay đổi. Hãy tải lại trước khi làm bài; bản nháp vẫn được giữ.',{exact:true}).waitFor();
  assert.equal(strayAttempts,0);
  await opened.p.unroute(opened.path,badVersion);
  const fresh=opened.p.waitForResponse(x=>x.url()===opened.path&&x.request().method()==='GET');
  const lease=opened.p.waitForResponse(x=>x.url()===opened.path+'/attempt'&&x.request().method()==='POST');
  await opened.start.click();r=await fresh;assert.equal(r.status(),200,await r.text());assert.equal(Date.parse((await r.json()).exam.settings.endTime),later);
  r=await lease;assert.equal(r.status(),200,await r.text());const grant=await r.json();assert.equal(grant.deadline,later);assert.equal(strayAttempts,1);
  await opened.p.getByText('Lobby A',{exact:true}).click();
  const draft=await opened.p.evaluate(()=>{const key=Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'));return JSON.parse(sessionStorage.getItem(key));});
  assert.equal(draft.deadline,later);assert.deepEqual(draft.answers,{1:'A'});
  await opened.p.getByRole('button',{name:'Nộp bài',exact:true}).click();const collect=opened.p.waitForResponse(x=>x.url().endsWith('/api/submissions')&&x.request().method()==='POST');await opened.p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await collect;assert.equal(r.status(),200,await r.text());await opened.p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:opened.id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);await opened.p.close();
  const closed=await create('closed');await closed.p.waitForTimeout(Math.max(0,closed.end-Date.now()+250));
  let attempts=0;await closed.p.route('**/attempt',route=>{attempts++;return route.continue();});
  await closed.start.click();await closed.p.getByText('Đã hết hạn nộp bài.',{exact:true}).waitFor();
  assert.equal(attempts,0);assert.ok(await closed.p.getByRole('button',{name:'Kiểm tra lại giờ mở đề'}).isVisible());assert.ok(await closed.start.isDisabled());
  const [sw,w]=await closed.p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'expired cached lobby rechecks the current schedule, reopened exam receives exact signed grant and one grade, confirmed closed exam never allocates a lease');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
