// Disposable localhost: reject invalid guest labels before allocating a signed attempt.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-guest-identity-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09384'+tag,fullName:'QA Guest Identity Teacher',password:'QA-Guest-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[{id:1,type:'multiple_choice',rawText:'QA',content:'QA guest identity',score:10,options:[{key:'A',content:'Guest A'},{key:'B',content:'Guest B'}],correctAnswer:'A'}];
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();let leases=0;p.on('request',r=>{if(r.url().endsWith('/attempt')&&r.method()==='POST')leases++;});
  await p.goto(base+'/exam/'+id);
  const name=p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...'),phone=p.getByPlaceholder('Ví dụ: Lớp 12A1 hoặc 0912...'),begin=p.getByRole('button',{name:'Bắt đầu làm bài thi'});
  const longName='á'.repeat(513),longPhone='😀'.repeat(257);
  await name.fill(longName);await begin.click();await p.getByText('Họ tên không được vượt quá 512 ký tự. Hãy kiểm tra trước khi bắt đầu.',{exact:true}).waitFor();assert.equal(await name.inputValue(),longName);
  const goodName='á'.repeat(512),goodPhone='😀'.repeat(256);
  await name.fill(goodName);await phone.fill(longPhone);await begin.click();await p.getByText('Thông tin lớp / số điện thoại không được vượt quá 512 ký tự. Hãy kiểm tra trước khi bắt đầu.',{exact:true}).waitFor();assert.equal(await phone.inputValue(),longPhone);assert.equal(leases,0);
  assert.equal(await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).length),0);
  await phone.fill(goodPhone);await begin.click();await p.getByText('Guest A',{exact:true}).click();assert.equal(leases,1);
  const dims=()=>p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
  const [sw,w]=await dims();assert.ok(sw<=w+1,'Long identity overflows exam '+[sw,w]);
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const sent=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await sent;assert.equal(r.status(),200,await r.text());
  assert.equal(r.request().postDataJSON().studentName,goodName);assert.equal(r.request().postDataJSON().studentPhone,goodPhone);
  await p.waitForURL('**/result/**');await p.getByText('Kết quả thi: '+id,{exact:true}).waitFor();const [rs,rw]=await dims();assert.ok(rs<=rw+1,'Long identity overflows result '+[rs,rw]);
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);assert.equal(rows[0].studentName,goodName);assert.equal(rows[0].studentPhone,goodPhone);
  console.log('PASS',viewport,'oversized guest identity refused before lease without truncating; valid boundary submits exact labels, one grade and no horizontal overflow');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
