// Fake account/record on production localhost with disposable DB only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-teacher-session-count-'+tag;
 let r=await ctx.request.post(base+'/api/auth/register',{data:{phone:'09739'+tag,fullName:'QA Teacher Session',password:'QA-TeacherSession-12345'}});assert.equal(r.status(),200,await r.text());const actor=(await r.json()).user;
 const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA teacher question',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
 r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
 for(const [path,endpoint,kind] of [
  ['/teacher/exams','/api/exams','list'],
  ['/teacher/edit/'+id,'/api/exams/'+id,'edit'],
  ['/teacher/submissions/'+id,'/api/submissions?examId='+id+'&includePaper=true','gradebook'],
  ['/teacher/create',null,'create']
 ]){
  const page=await ctx.newPage();let auth=0,reads=0;
  if(endpoint)page.on('request',req=>{if(req.url().endsWith(endpoint))reads++});
  await page.route('**/api/auth/me',route=>{auth++;if(auth===1)return route.fulfill({status:503,contentType:'application/json',body:'{"success":false,"code":"AUTH_UNAVAILABLE"}'});return route.continue()});
  if(kind==='list'){
   await page.addInitScript(id=>localStorage.setItem('azota_submissions',JSON.stringify([{id:'stale-foreign',examId:id,studentName:'old',score:99,submittedAt:new Date().toISOString()}])),id);
   await page.route('**/api/exams',async route=>{const response=await route.fetch();assert.equal(response.status(),200);const data=await response.json();data.exams=data.exams.map(e=>{if(e.id===id)delete e.submissionCount;return e});return route.fulfill({response,json:data})});
  }
  await page.goto(base+path);
  await page.getByRole('heading',{name:'Chưa xác nhận được phiên đăng nhập'}).waitFor();assert.equal(reads,0);
  const pending=endpoint?page.waitForResponse(res=>res.url().endsWith(endpoint)):null;
  await page.getByRole('button',{name:'Thử lại kết nối'}).click();
  if(pending){r=await pending;assert.equal(r.status(),200);assert.equal(r.request().headers()['x-zenox-expected-user'],actor.id);}
  if(kind==='list'){
   await page.getByText('Chưa xác nhận số bài nộp',{exact:true}).waitFor();assert.equal(await page.getByTitle('Chưa xác nhận số bài nộp — tải lại danh sách').isDisabled(),true);
   assert.equal(await page.getByText('1 bài nộp',{exact:true}).count(),0);
   await page.unroute('**/api/exams');await page.reload();await page.getByText('0 bài nộp',{exact:true}).waitFor();assert.equal(await page.getByTitle('Xóa đề thi',{exact:true}).isEnabled(),true);
  }
  if(kind==='edit')await page.getByRole('heading',{name:'Chỉnh sửa đề thi'}).waitFor();
  if(kind==='gradebook')await page.getByText('Chưa có bài nộp nào',{exact:true}).waitFor();
  if(kind==='create')await page.getByRole('heading',{name:/Tạo đề thi/}).waitFor();
  assert.ok(auth>=2);const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'overflow '+path+' '+sw+'/'+w);await page.close();
 }
 assert.equal(await prisma.exam.count({where:{id}}),1);assert.equal(await prisma.submission.count({where:{examId:id}}),0);
 console.log('PASS',viewport,'teacher list/edit/create/gradebook retry actual identity; unknown count never reads stale browser grades; delete disabled until confirmed zero, no mutation');
 await ctx.close();
}}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
