// Actual disposable localhost: mismatched successful receipt cannot clear a signed draft.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-receipt-binding-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09386'+tag,fullName:'QA Receipt Binding Teacher',password:'QA-Receipt-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[{id:1,type:'multiple_choice',rawText:'QA',content:'QA receipt binding',score:10,options:[{key:'A',content:'Bound A'},{key:'B',content:'Bound B'}],correctAnswer:'A'}];
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();await p.goto(base+'/exam/'+id);await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Binding '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('Bound A',{exact:true}).click();
  const read=()=>p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
  const original=await read();let official,posts=0,foreign='sub-'+'a'.repeat(64);
  await p.route('**/api/submissions',async route=>{posts++;const actual=await route.fetch();assert.equal(actual.status(),200,await actual.text());const data=await actual.json();official=data.submission.id;assert.notEqual(official,foreign);await route.fulfill({status:200,json:{...data,submission:{...data.submission,id:foreign}}});});
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();
  await p.getByRole('button',{name:'Thử nộp lại',exact:true}).waitFor();
  const pending=await read();assert.equal(pending.submitted,true);assert.equal(pending.attemptId,original.attemptId);assert.deepEqual(pending.answers,original.answers);
  assert.equal(await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:receipt:')).length),0);assert.ok(p.url().endsWith('/exam/'+id));assert.equal(await prisma.submission.count({where:{examId:id}}),1);
  await p.unroute('**/api/submissions');
  await p.route('**/api/submissions/recover',async route=>{const actual=await route.fetch();assert.equal(actual.status(),200,await actual.text());assert.equal((await actual.json()).submissionId,official);await route.fulfill({status:200,json:{success:true,submissionId:foreign}});});
  await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).click();
  await p.getByText('Mã bài nộp không khớp với lượt thi đã lưu. Dữ liệu vẫn được giữ.',{exact:true}).waitFor();assert.deepEqual(await read(),pending);assert.ok(p.url().endsWith('/exam/'+id));
  await p.unroute('**/api/submissions/recover');const proof=p.waitForResponse(x=>x.url().endsWith('/api/submissions/recover')&&x.request().method()==='POST');
  await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).click();r=await proof;assert.equal(r.status(),200);assert.equal((await r.json()).submissionId,official);
  await p.waitForURL('**/result/'+official);const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);assert.equal(rows[0].id,official);assert.equal(posts,1);assert.deepEqual(await read(),pending);
  console.log('PASS',viewport,'foreign well-formed submit and recovery receipts rejected; original signed draft kept and actual one grade recovered');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
