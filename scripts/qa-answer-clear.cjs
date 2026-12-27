// Synthetic disposable localhost only: explicit clear and frozen submission preserve other answers and flags.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-answer-clear-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09389'+tag,fullName:'QA Clear Teacher',password:'QA-Clear-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[{id:1,type:'multiple_choice',rawText:'QA',content:'QA clear choice',score:4,options:[{key:'A',content:'QA clear A'},{key:'B',content:'QA clear B'}],correctAnswer:'A'},{id:2,type:'true_false',rawText:'QA',content:'QA clear TF',score:3,options:[],subItems:['a','b','c','d'].map((key,i)=>({key,content:'QA clear statement '+key,correctAnswer:i%2===0}))},{id:3,type:'short_answer',rawText:'QA',content:'QA clear short',score:3,options:[],acceptedAnswers:['12']}];
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:3,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();const q=i=>p.locator('#question-'+i),clear=i=>q(i).getByRole('button',{name:'Bỏ chọn câu trả lời'});
  const enter=async()=>{await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Clear '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await q(1).waitFor();};
  await p.goto(base+'/exam/'+id);await enter();const key=await p.waitForFunction(()=>Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'))).then(x=>x.jsonValue());
  const read=()=>p.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),key);
  const first=await read();await q(1).getByText('QA clear A',{exact:true}).click();await q(1).getByRole('button',{name:'Đánh dấu',exact:true}).click();await q(2).getByRole('button',{name:'Sai',exact:true}).first().click();await q(3).locator('input').fill('12');
  assert.deepEqual((await read()).answers,{1:'A',2:{a:false},3:'12'});
  const cleared=await clear(1).evaluate((el,key)=>{el.click();return JSON.parse(sessionStorage.getItem(key));},key);
  assert.deepEqual(cleared.answers,{2:{a:false},3:'12'});assert.deepEqual(cleared.flags,[1]);
  await p.getByRole('button',{name:'Tập trung từng câu',exact:true}).click();await p.getByRole('button',{name:'Câu tiếp theo',exact:true}).click();
  await clear(2).click();assert.deepEqual((await read()).answers,{3:'12'});
  await p.getByRole('button',{name:'Câu tiếp theo',exact:true}).click();await q(3).getByRole('button',{name:'Xóa câu trả lời',exact:true}).click();assert.deepEqual((await read()).answers,{});
  await q(3).locator('input').fill('12');await q(3).locator('input').fill('');assert.deepEqual((await read()).answers,{});
  await p.reload();await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Clear '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await q(3).waitFor();assert.equal(await q(3).locator('input').inputValue(),'');assert.deepEqual((await read()).answers,{});
  await p.getByRole('button',{name:'Xem tất cả',exact:true}).click();await q(1).getByRole('button',{name:'Đã đánh dấu',exact:true}).waitFor();await q(1).getByText('QA clear A',{exact:true}).click();await clear(1).waitFor();
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await p.route('**/api/submissions',async route=>{await new Promise(r=>setTimeout(r,800));await route.continue();});
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const pending=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();assert.equal(await clear(1).isDisabled(),true);
  r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:'A'});assert.equal(r.request().postDataJSON().attemptId,first.attemptId);await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,4);
  console.log('PASS',viewport,'explicit clear for choice, partial TF and short answers persists before reload, flags retained, frozen clear disabled and exact grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
