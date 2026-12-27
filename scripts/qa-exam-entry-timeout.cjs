// Disposable localhost: stale locked metadata and withheld paper/lease acknowledgements.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-entry-timeout-'+tag;
  const pin='QA-Entry-123';
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09383'+tag,fullName:'QA Entry Timeout Teacher',password:'QA-Entry-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[{id:1,type:'multiple_choice',rawText:'QA',content:'QA entry question',score:10,options:[{key:'A',content:'Entry A'},{key:'B',content:'Entry B'}],correctAnswer:'A'}];
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),settings:{password:pin,shuffleOptions:false,shuffleQuestions:false},questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage(),paperRoute='**/api/exams/'+id,leaseRoute=paperRoute+'/attempt';
  async function holdRequest(pattern){
    let release,seen,done;const hold=new Promise(resolve=>release=resolve),request=new Promise(resolve=>seen=resolve),finished=new Promise(resolve=>done=resolve);
    await p.route(pattern,async route=>{try{seen(route.request());await hold;await route.abort().catch(()=>{});}finally{done();}});
    return {request,finish:async()=>{release();await finished;await p.unroute(pattern);}};
  }
  const first=await holdRequest(paperRoute);
  await p.goto(base+'/exam/'+id);await first.request;
  try{await p.getByText('Không tải được đề thi. Hãy tải lại trang.',{exact:true}).waitFor({timeout:18000});assert.equal(await p.getByRole('button',{name:'Tải bản nháp đã lưu'}).isEnabled(),true);assert.equal(await p.locator('#question-1').count(),0);}
  finally{await first.finish();}
  await p.getByRole('button',{name:'Kiểm tra lại đề thi'}).click();
  await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Entry '+tag);
  const pass=p.getByPlaceholder('Nhập mật khẩu do giáo viên cung cấp...');await pass.fill(pin);
  // Teacher changes shuffle while the student is looking at the old locked metadata.
  r=await teacher.request.put(base+'/api/exams/'+id,{data:{settings:{shuffleOptions:true}}});assert.equal(r.status(),200,await r.text());
  await p.evaluate(()=>{Math.random=()=>0;});
  const lease=await holdRequest(leaseRoute);
  await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();const abandoned=(await lease.request).postDataJSON();
  try{await p.getByText('Không thể kết nối để bắt đầu. Bản nháp vẫn được giữ.',{exact:true}).waitFor({timeout:18000});assert.equal(await p.locator('#question-1').count(),0);assert.equal(await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).length),0);}
  finally{await lease.finish();}
  await pass.fill(pin);
  const next=p.waitForResponse(r=>r.url().endsWith('/attempt')&&r.request().method()==='POST');
  await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();r=await next;assert.equal(r.status(),200,await r.text());
  const granted=r.request().postDataJSON();assert.notEqual(granted.attemptId,abandoned.attemptId);
  await p.locator('#question-1').waitFor();
  const draft=await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
  assert.equal(draft.attemptId,granted.attemptId);assert.deepEqual(draft.order,[{id:1,options:['B','A']}]);assert.equal(draft.examVersion,granted.examVersion);
  await p.getByText('Entry A',{exact:true}).click();await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const sent=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await sent;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:'A'});assert.equal(r.request().postDataJSON().attemptId,granted.attemptId);
  await p.waitForURL('**/result/**');const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'stalled paper and attempt release busy UI without starting or changing draft; PIN retry uses current shuffle settings and one correct grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
