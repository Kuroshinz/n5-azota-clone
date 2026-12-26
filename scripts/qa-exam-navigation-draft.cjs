// Synthetic disposable localhost only: persist review/navigation state and pending proof.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-navigation-draft-'+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09750'+tag,fullName:'QA Navigation Teacher',password:'QA-Nav-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[1,2].map(i=>({id:i,type:'multiple_choice',rawText:'QA',content:'QA navigation question '+i,score:5,options:[{key:'A',content:'QA nav '+i+' A'},{key:'B',content:'QA nav '+i+' B'}],correctAnswer:'A'}));
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:2,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();
  const enter=async()=>{await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Nav '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();};
  await p.goto(base+'/exam/'+id);await enter();await p.getByText('QA nav 1 A',{exact:true}).waitFor();
  const draftKey=await p.waitForFunction(()=>Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:'))).then(x=>x.jsonValue());
  const first=await p.evaluate(key=>{
    const flag=id=>[...document.querySelectorAll('#question-'+id+' button')].find(b=>b.textContent.trim()==='Đánh dấu');
    const first=flag(1),second=flag(2);
    first.click();second.click();first.click();first.click();
    document.querySelector('button[aria-label="Tập trung từng câu"]').click();
    [...document.querySelectorAll('#question-1 button')].find(b=>b.textContent.includes('QA nav 1 A')).click();
    return JSON.parse(sessionStorage.getItem(key));
  },draftKey);
  assert.deepEqual(first.flags,[2,1]);assert.equal(first.mode,'single');assert.deepEqual(first.answers,{1:'A'});
  await p.getByRole('button',{name:'Câu tiếp theo',exact:true}).waitFor();
  const moved=await p.getByRole('button',{name:'Câu tiếp theo',exact:true}).evaluate((el,key)=>{el.click();return JSON.parse(sessionStorage.getItem(key));},draftKey);
  assert.equal(moved.current,1);assert.deepEqual(moved.flags,[2,1]);assert.equal(moved.mode,'single');
  await p.reload();await enter();await p.getByText('QA nav 2 A',{exact:true}).waitFor();
  await p.getByText('Đã khôi phục bài trong thẻ này',{exact:true}).waitFor();
  await p.locator('#question-2').getByRole('button',{name:'Đã đánh dấu'}).waitFor();
  await p.getByText('QA nav 2 A',{exact:true}).click();
  await p.route('**/api/submissions',route=>route.abort());
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();
  await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();
  await p.getByRole('button',{name:'Thử nộp lại',exact:true}).waitFor();
  const pending=await p.evaluate(key=>{
    document.activeElement?.blur();
    window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft'}));
    const answer=[...document.querySelectorAll('#question-2 button')].find(b=>b.textContent.includes('QA nav 2 B'));
    answer?.click();
    return JSON.parse(sessionStorage.getItem(key));
  },draftKey);
  assert.equal(pending.submitted,true);assert.equal(pending.current,0);assert.deepEqual(pending.answers,{1:'A',2:'A'});assert.equal(pending.attemptId,first.attemptId);
  await p.unroute('**/api/submissions');
  const response=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
  await p.getByRole('button',{name:'Thử nộp lại',exact:true}).click();
  r=await response;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:'A',2:'A'});
  await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'immediate flags/layout/navigation restore; uncertain submission marker survives keyboard events and retries exact sheet once');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
