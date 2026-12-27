// Disposable DB + actual production localhost. Foreign paper and clock never open/expire the intended attempt.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-paper-read-binding-'+tag,other=id+'-other',corrupt=id+'-duplicate';
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09391'+tag,fullName:'QA Paper Boundary Teacher',password:'QA-Paper-12345'}});assert.equal(r.status(),200,await r.text());
  const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA paper exact',score:10,options:[{key:'A',content:'QA paper A'},{key:'B',content:'QA paper B'}],correctAnswer:'A'};
  const make=async(paper,questions)=>{let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id:paper,title:paper,durationMinutes:20,totalQuestions:questions.length,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());};
  await make(id,[question]);await make(other,[{...question,content:'QA foreign'}]);await make(corrupt,[question,{...question,id:2}]);
  // Historic synthetic corrupt paper: retain original bytes and reject new lease at the API.
  const bytes=JSON.stringify([question,{...question,content:'QA duplicate'}]);await prisma.exam.update({where:{id:corrupt},data:{questionsJson:bytes}});
  const raw=await guest.request.get(base+'/api/exams/'+corrupt);assert.equal(raw.status(),200,await raw.text());const corruptPaper=await raw.json();
  r=await guest.request.post(base+'/api/exams/'+corrupt+'/attempt',{data:{attemptId:randomUUID(),examVersion:corruptPaper.examVersion,expectedUserId:null}});assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'INVALID_EXAM_QUESTION_IDS');assert.equal((await prisma.exam.findUnique({where:{id:corrupt}})).questionsJson,bytes);
  const p=await guest.newPage(),warning=p.getByText('Nội dung đề nhận được không hợp lệ hoặc không khớp mã đề. Chưa mở bài; hãy tải lại hoặc liên hệ giáo viên.',{exact:true}),start=p.getByRole('button',{name:'Bắt đầu làm bài thi'}),name=p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...');
  await p.goto(base+'/exam/'+corrupt);await warning.waitFor();assert.equal(await start.count(),0);assert.equal(await p.getByRole("button",{name:"Kiểm tra lại đề thi"}).count(),1);assert.equal(await p.locator('#question-1').count(),0);
  const foreign=await (await guest.request.get(base+'/api/exams/'+other)).json();
  const target=base+'/api/exams/'+id;let mode='foreign',clockReads=0,posts=0;
  p.on('request',r=>{if(r.url().endsWith('/api/submissions')&&r.method()==='POST')posts++;});
  await p.route(target,route=>{if(mode==='foreign')return route.fulfill({status:200,json:foreign});if(mode==='clock'){clockReads++;return route.fulfill({status:200,json:{...foreign,serverNow:Date.now()+3600000}});}return route.continue();});
  await p.goto(base+'/exam/'+id);await warning.waitFor();assert.equal(await start.count(),0);assert.equal(await p.getByRole("button",{name:"Kiểm tra lại đề thi"}).count(),1);assert.equal(await p.getByRole('heading',{name:other,exact:true}).count(),0);
  mode='real';await p.reload();await name.fill('QA paper '+tag);await start.click();await p.getByText('QA paper A',{exact:true}).click();
  mode='clock';await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await p.waitForTimeout(1400);assert.ok(clockReads>0);assert.equal(posts,0);assert.equal(await p.getByRole('button',{name:'Nộp bài',exact:true}).isEnabled(),true);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  mode='real';await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const pending=p.waitForResponse(x=>x.url().endsWith('/api/submissions')&&x.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,{1:'A'});assert.equal(r.request().postDataJSON().examId,id);await p.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);assert.equal(await prisma.submission.count({where:{examId:corrupt}}),0);
  console.log('PASS',viewport,'foreign/duplicate paper cannot open; duplicate historic bytes retained, foreign clock cannot force submission, correct paper grades exactly once');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
