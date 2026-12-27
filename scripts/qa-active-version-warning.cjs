// Actual production localhost with disposable PostgreSQL.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-active-version-warning-'+tag,path=base+'/api/exams/'+id;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09409'+tag,fullName:'QA Version Warning',password:'QA-Version-12345'}});assert.equal(r.status(),200,await r.text());
  const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA Version Warning',score:10,options:[{key:'A',content:'Version A'},{key:'B',content:'Version B'}],correctAnswer:'A'};
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[question]}}});assert.equal(r.status(),200,await r.text());
  const original=await (await guest.request.get(path)).json(),p=await guest.newPage();await p.goto(base+'/exam/'+id);await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Warning '+tag);
  const lease=p.waitForResponse(x=>x.url()===path+'/attempt'&&x.request().method()==='POST');await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();r=await lease;assert.equal(r.status(),200,await r.text());
  await p.getByText('Version A',{exact:true}).click();
  const draft=()=>p.evaluate(()=>{const key=Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'));return JSON.parse(sessionStorage.getItem(key));});
  const first=await draft();
  async function edit(answer){const owner=await (await teacher.request.get(path)).json();const res=await teacher.request.put(path,{data:{questions:[{...question,correctAnswer:answer}],editRevision:owner.exam.editRevision}});assert.equal(res.status(),200,await res.text());}
  async function focus(){const read=p.waitForResponse(x=>x.url()===path&&x.request().method()==='GET');await p.evaluate(()=>window.dispatchEvent(new Event('focus')));return read;}
  const warning=p.getByText('Máy chủ đang cung cấp phiên bản đề khác. Bài làm vẫn gắn với phiên bản lúc bắt đầu; hãy tải bản nháp và báo giáo viên trước khi nộp.',{exact:true});
  await edit('B');r=await focus();assert.equal(r.status(),200,await r.text());assert.notEqual((await r.json()).examVersion,original.examVersion);await warning.waitFor();
  assert.deepEqual(await draft(),first);
  const stale=route=>route.fulfill({status:200,json:original});await p.route(path,stale);await focus();await p.waitForTimeout(150);assert.ok(await warning.isVisible());await p.unroute(path,stale);
  const malformed=route=>route.fulfill({status:200,json:{...original,serverNow:Date.now(),examVersion:undefined}});await p.route(path,malformed);await focus();await p.waitForTimeout(150);assert.ok(await warning.isVisible());await p.unroute(path,malformed);
  const download=p.waitForEvent('download');await p.getByRole('button',{name:'Tải bản nháp hiện tại',exact:true}).click();const exported=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));assert.equal(exported.examVersion,first.examVersion);assert.deepEqual(exported.answers,{1:'A'});assert.equal(exported.attemptId,first.attemptId);
  await edit('A');r=await focus();assert.equal((await r.json()).examVersion,original.examVersion);await warning.waitFor({state:'hidden'});assert.deepEqual(await draft(),first);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const collect=p.waitForResponse(x=>x.url().endsWith('/api/submissions')&&x.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await collect;assert.equal(r.status(),200,await r.text());await p.waitForURL('**/result/**');const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'active version change warns without editing or dropping draft; stale and malformed reads cannot clear warning; original version restored and exactly one intact grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
