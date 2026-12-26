// Actual localhost production server, fake identity and disposable PostgreSQL only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-secondary-retry-'+tag,subId=id+'-grade';
 let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09738'+tag,fullName:'QA Secondary Teacher',password:'QA-Secondary-12345'}});assert.equal(r.status(),200,await r.text());const actor=(await r.json()).user;
 const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA secondary question',rawText:'QA',score:10,options:[{key:'A',content:'Correct A'},{key:'B',content:'Wrong B'}],correctAnswer:'A',explanation:'QA secondary explanation'}]};
 r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
 await prisma.submission.create({data:{id:subId,examId:id,userId:actor.id,studentName:'QA Secondary Student',answersJson:'{"1":"A"}',proctoringReportJson:'{}',score:10,totalScore:10}});
 for(const [suffix,endpoint,success] of [
  ['/result/'+subId,'/api/submissions/'+subId,'result'],
  ['/leaderboard?highlight='+subId,'/api/exams/'+id+'/leaderboard?highlight='+subId,'leaderboard'],
  ['/print','/api/exams/'+id,'print']
 ]){
  const page=await teacher.newPage();let auth=0,reads=0;
  page.on('request',req=>{if(req.url().endsWith(endpoint))reads++});
  await page.route('**/api/auth/me',route=>{auth++;if(auth===1){if(success==='result')return route.abort('failed');return route.fulfill({status:503,contentType:'application/json',body:'{"success":false,"code":"AUTH_UNAVAILABLE"}'});}return route.continue()});
  await page.goto(base+'/exam/'+id+suffix);
  await page.getByRole('heading',{name:'Chưa xác nhận được phiên đăng nhập'}).waitFor();
  assert.equal(reads,0);const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  assert.equal(await page.getByText('QA secondary explanation',{exact:true}).count(),0);
  const response=page.waitForResponse(r=>r.url().endsWith(endpoint));await page.getByRole('button',{name:'Thử lại kết nối'}).click();r=await response;assert.equal(r.status(),200,await r.text());assert.equal(r.request().headers()['x-zenox-expected-user'],actor.id);
  assert.equal(auth,2);assert.ok(reads>=1);
  if(success==='result')await page.getByText('QA secondary explanation',{exact:true}).first().waitFor();
  if(success==='leaderboard')await page.getByText('Thứ hạng của bạn',{exact:true}).waitFor();
  if(success==='print'){const key=page.getByRole('checkbox',{name:'Kèm bảng đáp án'});await key.waitFor();assert.equal(await key.isEnabled(),true);}
  await page.close();
 }
 assert.equal(await prisma.submission.count({where:{examId:id}}),1);
 console.log('PASS',viewport,'result, leaderboard and print never request data under unknown session; retry confirms actual actor after 503 or network failure; no grade mutation');
 await teacher.close();
}}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
