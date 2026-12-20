// Disposable localhost fixtures only; never run against production.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);
assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'});
   const tag=String(viewport.width).padStart(5,'0'),name='QA Score '+tag,id='qa-score-'+tag;
   let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09532'+tag,fullName:'QA Score Teacher',password:'LocalFake-98765'}});
   assert.equal(r.status(),200,await r.text());
   const tf=(id,score)=>({id,score,type:'true_false',rawText:'QA',content:'QA TF '+id,options:[],subItems:[{key:'a',content:'A',correctAnswer:true},{key:'b',content:'B',correctAnswer:false},{key:'c',content:'C',correctAnswer:true},{key:'d',content:'D',correctAnswer:false}]});
   const exam={id,title:id,durationMinutes:20,totalQuestions:2,isPublic:true,createdAt:new Date().toISOString(),questions:[tf(1,0.006),tf(2,0.006)]};
   const post=exam=>teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});
   for(const scores of [[Number.MAX_VALUE,Number.MAX_VALUE],[0.001,0.001]]){
    r=await post({...exam,questions:scores.map((s,i)=>tf(i+1,s))});assert.equal(r.status(),400,await r.text());
    assert.equal(await prisma.exam.count({where:{id}}),0);
   }
   r=await post(exam);assert.equal(r.status(),200,await r.text());
   const answers={1:{a:true,b:false,c:true,d:false},2:{a:true,b:false,c:true,d:false}};
   r=await teacher.request.post(base+'/api/submissions',{data:{examId:id,isPreview:true,answers}});
   assert.equal(r.status(),200,await r.text());let score=(await r.json()).submission;assert.equal(score.score,0.01);assert.equal(score.totalScore,0.01);
   const data={examId:id,attemptId:require('node:crypto').randomUUID(),studentName:name,answers};
   r=await guest.request.post(base+'/api/submissions',{data});assert.equal(r.status(),200,await r.text());
   const first=(await r.json()).submission;assert.equal(first.score,0.01);assert.equal(first.totalScore,0.01);
   let original=await prisma.submission.findUnique({where:{id:first.id}});
   assert.equal(original.score,0.01);assert.equal(original.totalScore,0.01);
   await prisma.exam.update({where:{id},data:{questionsJson:JSON.stringify([tf(1,0.001),tf(2,0.001)])}});
   r=await guest.request.post(base+'/api/submissions',{data});assert.equal(r.status(),200,await r.text());
   const duplicate=await r.json();assert.equal(duplicate.alreadySubmitted,true);assert.equal(duplicate.submission.id,first.id);
   r=await teacher.request.post(base+'/api/submissions',{data:{examId:id,isPreview:true,answers}});assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'INVALID_EXAM_SCORE');
   assert.deepEqual(await prisma.submission.findUnique({where:{id:first.id}}),original);
   const corrupt=id+'-historical',q={id:1,type:'multiple_choice',rawText:'QA',content:'Historical QA?',score:10,options:[{key:'A',content:'Historical A'},{key:'B',content:'Historical B'}],correctAnswer:'A'};
   r=await post({...exam,id:corrupt,title:corrupt,totalQuestions:1,questions:[q]});assert.equal(r.status(),200,await r.text());
   await prisma.exam.update({where:{id:corrupt},data:{questionsJson:JSON.stringify([{...q,score:0.001}])}});
   const page=await guest.newPage();await page.goto(base+'/exam/'+corrupt);
   await page.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);
   await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await page.getByText('Historical A',{exact:true}).click();
   await page.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('zenox:attempt:1:')&&JSON.parse(sessionStorage.getItem(k)).answers?.[1]==='A'));
   await page.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const pending=page.waitForResponse(res=>res.url().endsWith('/api/submissions')&&res.request().method()==='POST');
   await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'INVALID_EXAM_SCORE');
   await page.getByRole('alert').getByText('Cấu hình điểm của đề không hợp lệ.',{exact:false}).waitFor();
   const download=page.waitForEvent('download');await page.getByRole('button',{name:'Tải bản nháp',exact:true}).click();
   assert.deepEqual(JSON.parse(await fs.readFile(await (await download).path(),'utf8')).answers,{1:'A'});
   assert.equal(await prisma.submission.count({where:{examId:corrupt}}),0);
   assert.ok(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('zenox:attempt:1:')&&JSON.parse(sessionStorage.getItem(k)).answers?.[1]==='A')));
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'invalid score write refused, fractional full grade bounded, historical receipt unchanged, preview denied, real submission error and answer export retained');
   await teacher.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
