// Real localhost only; disposable PostgreSQL.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  await guest.addInitScript(()=>{Object.defineProperty(Element.prototype,'requestFullscreen',{configurable:true,value:async()=>{window.qaFullscreenCalls=(window.qaFullscreenCalls||0)+1;}});});
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09407'+tag,fullName:'QA Attempt Policy',password:'QA-Policy-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[1,2].map(q=>({id:q,type:'multiple_choice',rawText:'QA',content:'QA policy '+q,score:5,options:[{key:'A',content:'Policy A '+q},{key:'B',content:'Policy B '+q}],correctAnswer:'A'}));
  async function create(suffix,initial){const id='qa-attempt-policy-'+suffix+'-'+tag,path=base+'/api/exams/'+id;const response=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:2,isPublic:true,createdAt:new Date().toISOString(),questions,settings:{enableProctoring:initial,maxViolations:3}}}});assert.equal(response.status(),200,await response.text());const p=await guest.newPage();await p.goto(base+'/exam/'+id);await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Policy '+suffix);await p.getByRole('button',{name:initial?'Bật Fullscreen & Bắt đầu thi':'Bắt đầu làm bài thi'}).waitFor();return {p,path,id};}
  const drafts=p=>p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k))));
  async function issue(p,path,label){const wait=p.waitForResponse(x=>x.url()===path+'/attempt'&&x.request().method()==='POST');await p.getByRole('button',{name:label}).click();const res=await wait;assert.equal(res.status(),200,await res.text());return res.json();}
  async function submit(p,id){
   for(const q of [1,2])await p.getByText('Policy A '+q,{exact:true}).click();
   assert.deepEqual((await drafts(p))[0].answers,{1:'A',2:'A'});
   const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const wait=p.waitForResponse(x=>x.url().endsWith('/api/submissions')&&x.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();const result=await wait;assert.equal(result.status(),200,await result.text());await p.waitForURL('**/result/**');const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  }
  const on=await create('enabled',false);
  r=await teacher.request.put(on.path,{data:{settings:{enableProctoring:true,maxViolations:2,shuffleQuestions:true,shuffleOptions:true}}});assert.equal(r.status(),200,await r.text());
  // A valid-looking but incomplete response must not start or mutate a draft.
  const malformed=async route=>{const actual=await route.fetch();const body=await actual.json();delete body.policy;await route.fulfill({response:actual,json:body});};
  await on.p.route(on.path+'/attempt',malformed);await issue(on.p,on.path,'Bắt đầu làm bài thi');await on.p.getByText('Mã xác nhận bắt đầu không khớp với lượt thi này. Chưa mở bài; hãy thử lại.',{exact:true}).waitFor();assert.deepEqual(await drafts(on.p),[]);await on.p.unroute(on.path+'/attempt',malformed);
  const first=await issue(on.p,on.path,'Bắt đầu làm bài thi');assert.deepEqual(first.policy,{durationMinutes:20,shuffleQuestions:true,shuffleOptions:true,enableProctoring:true,maxViolations:2});
  await on.p.getByText('Giáo viên đã cập nhật chế độ giám sát. Hãy kiểm tra và bấm bắt đầu lại. Bản nháp vẫn được giữ.',{exact:true}).waitFor();
  await on.p.getByText('Quy chế thi có Giám sát Chống gian lận',{exact:true}).waitFor();assert.equal(await on.p.locator('#question-1').count(),0);assert.deepEqual(await drafts(on.p),[]);
  await on.p.evaluate(()=>{Math.random=()=>0;});
  const official=await issue(on.p,on.path,'Bật Fullscreen & Bắt đầu thi');await on.p.locator('#question-1').waitFor();const saved=(await drafts(on.p))[0];assert.equal(saved.attemptId,official.attemptId);assert.notEqual(official.attemptId,first.attemptId);assert.deepEqual(saved.order,[{id:2,options:['B','A']},{id:1,options:['B','A']}]);assert.equal(await on.p.getByRole('link',{name:'Quay về Trang chủ'}).count(),0);
  await submit(on.p,on.id);await on.p.close();
  const off=await create('disabled',true);r=await teacher.request.put(off.path,{data:{settings:{enableProctoring:false}}});assert.equal(r.status(),200,await r.text());
  const disabled=await issue(off.p,off.path,'Bật Fullscreen & Bắt đầu thi');assert.equal(disabled.policy.enableProctoring,false);await off.p.locator('#question-1').waitFor();assert.equal(await off.p.getByTitle('Quay về Trang chủ').count(),1);assert.equal(await off.p.evaluate(()=>window.qaFullscreenCalls||0),0);
  await submit(off.p,off.id);
  console.log('PASS',viewport,'fresh grant validates current safe policy, newly enabled surveillance requires explicit start, fresh shuffle order is saved and disabled surveillance does not activate; one grade per exam');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
