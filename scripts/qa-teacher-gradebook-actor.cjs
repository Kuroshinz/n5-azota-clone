// Synthetic records on disposable localhost PostgreSQL only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),password='QA-Gradebook-123456';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const a=await browser.newContext({viewport,serviceWorkers:'block'}),b=await browser.newContext({viewport,serviceWorkers:'block'});
  const tag=String(viewport.width).padStart(5,'0'),id='qa-gradebook-actor-'+tag,otherId=id+'-other';
  const reg=async(ctx,phone,name)=>{
   const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password}});assert.equal(r.status(),200,await r.text());return (await r.json()).user;
  };
  const actor=await reg(a,'09468'+tag,'QA Gradebook A'),other=await reg(b,'09469'+tag,'QA Gradebook B');
  await prisma.user.update({where:{id:other.id},data:{role:'ADMIN'}});
  const login=await b.request.post(base+'/api/auth/login',{data:{identifier:'09469'+tag,password}});assert.equal(login.status(),200,await login.text());
  const cookieA=(await a.cookies(base)).find(c=>c.name==='azota_token'),cookieB=(await b.cookies(base)).find(c=>c.name==='azota_token');assert.ok(cookieA&&cookieB);
  const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
  for(const [ctx,record,user] of [[a,exam,actor],[b,{...exam,id:otherId,title:otherId},other]]){
   const r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam:record}});assert.equal(r.status(),200,await r.text());
   await prisma.submission.create({data:{id:record.id+'-grade',examId:record.id,userId:user.id,studentName:user.fullName,answersJson:'{"1":"A"}',proctoringReportJson:'{}',score:10,totalScore:10}});
  }
  const path='/api/submissions?examId='+id+'&includePaper=true';
  const verified=await a.request.get(base+path,{headers:{'x-zenox-expected-user':actor.id}});assert.equal(verified.status(),200);const snapshot=await verified.json();assert.equal(snapshot.exam.id,id);assert.equal(snapshot.submissions.length,1);assert.ok(snapshot.examVersion);
  const grade=await a.newPage(),home=await a.newPage();
  await grade.goto(base+'/teacher/submissions/'+id);await grade.getByRole('heading',{name:'Bảng điểm & Giám sát thi: '+id}).waitFor();
  const failure=route=>route.fulfill({status:503,contentType:'application/json',body:'{"success":false}'});
  await home.route('**/api/exams',failure);await home.goto(base+'/');
  await home.getByRole('button',{name:'Thử lại danh sách đề'}).waitFor();
  await home.getByRole('button',{name:/Lịch sử làm bài/}).click();
  await home.getByText(id,{exact:true}).waitFor();
  await home.getByRole('button',{name:/Đề thi của tôi/}).click();
  await home.unroute('**/api/exams',failure);
  // Switch cookies as a second tab would, while existing React users remain A.
  await a.addCookies([cookieB]);
  const gradeResponse=grade.waitForResponse(r=>r.url().endsWith(path));
  await grade.getByRole('button',{name:'Làm mới'}).click();
  const rejected=await gradeResponse;assert.equal(rejected.status(),409);assert.equal(rejected.request().headers()['x-zenox-expected-user'],actor.id);
  // The page deliberately does not consume a 409 body. Assert payload via APIRequestContext instead of a stalled Chromium response body.
  const deniedApi=await a.request.get(base+path,{headers:{'x-zenox-expected-user':actor.id}});assert.equal(deniedApi.status(),409);const rejectedBody=await deniedApi.json();assert.equal(rejectedBody.exam,undefined);assert.equal(rejectedBody.submissions,undefined);
  await grade.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();assert.equal(await grade.getByRole('button',{name:/Xuất CSV/}).count(),0);
  const historyResponse=home.waitForResponse(r=>r.url().endsWith('/api/submissions?myHistory=true'));
  const examsResponse=home.waitForResponse(r=>r.url().endsWith('/api/exams'));
  await home.getByRole('button',{name:'Thử lại danh sách đề'}).click();
  for(const pending of [historyResponse,examsResponse]){
   const response=await pending;assert.equal(response.status(),409);assert.equal(response.request().headers()['x-zenox-expected-user'],actor.id);
   const api=await a.request.get(response.url(),{headers:{'x-zenox-expected-user':actor.id}});assert.equal(api.status(),409);const body=await api.json();assert.equal(body.exams,undefined);assert.equal(body.submissions,undefined);
  }
  await home.getByRole('button',{name:/Lịch sử làm bài/}).click();
  await home.getByText('Không tải được lịch sử làm bài.',{exact:true}).waitFor();
  assert.equal(await home.getByText(otherId,{exact:true}).count(),0);assert.equal(await home.getByText(id,{exact:true}).count(),0);
  await a.addCookies([cookieA]);
  await grade.getByRole('button',{name:'Thử lại'}).click();await grade.getByRole('heading',{name:'Bảng điểm & Giám sát thi: '+id}).waitFor();
  const downloadPromise=grade.waitForEvent('download');await grade.getByRole('button',{name:/Xuất CSV/}).click();const download=await downloadPromise;assert.match(download.suggestedFilename(),/bang_diem\.csv$/);
  await home.getByRole('button',{name:/Đề thi của tôi/}).click();await home.getByRole('button',{name:'Thử lại danh sách đề'}).click();
  await home.getByText(id,{exact:true}).first().waitFor();assert.equal(await home.getByText(otherId,{exact:true}).count(),0);
  await home.getByRole('button',{name:/Lịch sử làm bài/}).click();await home.getByText(id,{exact:true}).waitFor();
  for(const page of [grade,home]){const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Overflow '+page.url()+' '+sw+' '+w);}
  await Promise.all([a,b].map(c=>c.close()));
  console.log('PASS',viewport,'single-snapshot gradebook, switched-cookie private dashboard denial and same account recovery/export');
 }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
