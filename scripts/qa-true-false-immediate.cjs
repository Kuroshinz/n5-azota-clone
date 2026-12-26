// Synthetic localhost only: same-task true/false part updates in both exam layouts.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-tf-immediate-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09749'+tag,fullName:'QA TF Teacher',password:'QA-TF-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[{id:1,type:'true_false',rawText:'QA',content:'Durability true false',score:5,options:[],subItems:['a','b','c','d'].map((key,i)=>({key,content:'QA statement '+key,correctAnswer:i%2===0}))},{id:2,type:'multiple_choice',rawText:'QA',content:'QA next question',score:5,options:[{key:'A',content:'QA answer A'},{key:'B',content:'QA answer B'}],correctAnswer:'A'}];
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:2,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();
  const enter=async()=>{await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA TF '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('QA statement a',{exact:true}).waitFor();};
  await p.goto(base+'/exam/'+id);await enter();
  const draftKey=await p.waitForFunction(()=>Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'))).then(x=>x.jsonValue());
  const batch=async indices=>p.locator('#question-1').evaluate((q,{indices,key})=>{
    const choices=[...q.querySelectorAll('button')].filter(b=>['Đúng','Sai'].includes(b.textContent.trim()));
    if(choices.length!==8)throw Error('Expected eight true/false choices');
    for(const i of indices)choices[i].click();
    return JSON.parse(sessionStorage.getItem(key));
  },{indices,key:draftKey});
  const first=await batch([0,3]);assert.deepEqual(first.answers,{1:{a:true,b:false}});
  await p.getByRole('button',{name:'Tập trung từng câu',exact:true}).click();
  await p.getByText('QA next question',{exact:true}).waitFor({state:'hidden'});
  const second=await batch([4,7,1,0]);assert.deepEqual(second.answers,{1:{a:true,b:false,c:true,d:false}});
  await p.reload();await enter();
  await p.getByText('Đã khôi phục bài trong thẻ này',{exact:true}).waitFor();
  const selected=await p.locator('#question-1').evaluate(q=>[...q.querySelectorAll('button')].filter(b=>['Đúng','Sai'].includes(b.textContent.trim())&&(b.className.includes('bg-indigo-600')||b.className.includes('bg-rose-600'))).map(b=>b.textContent.trim()));
  assert.deepEqual(selected,['Đúng','Sai','Đúng','Sai']);
  await p.getByRole('button',{name:'Xem tất cả',exact:true}).click();
  await p.getByText('QA answer A',{exact:true}).click();
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const pending=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
  await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:{a:true,b:false,c:true,d:false},2:'A'});assert.equal(r.request().postDataJSON().attemptId,first.attemptId);
  await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'true/false same-task deltas survive all/single modes, correction, reload and exact submission');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
