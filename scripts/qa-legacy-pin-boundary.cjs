// Disposable local PostgreSQL only; exercise legacy PIN entry in the actual browser.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),pin='QA-only-legacy-pin',raw=JSON.stringify({password:pin,showResultAfterSubmit:'hidden'});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport}),guest=await browser.newContext({viewport}),tag=String(viewport.width).padStart(5,'0'),id='qa-legacy-pin-boundary-'+tag,phone='09478'+tag;
   const reg=await teacher.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Legacy PIN Teacher',password:'QaFake-12345'}});assert.equal(reg.status(),200,await reg.text());const actor=(await reg.json()).user;
   await prisma.user.update({where:{id:actor.id},data:{role:'ADMIN'}});
   const login=await teacher.request.post(base+'/api/auth/login',{data:{identifier:phone,password:'QaFake-12345'}});assert.equal(login.status(),200,await login.text());
   const exam=await prisma.exam.create({data:{id,title:id,authorId:actor.id,isPublic:true,durationMinutes:20,totalQuestions:1,settingsJson:raw,questionsJson:JSON.stringify([{id:1,type:'multiple_choice',content:'QA legacy PIN?',rawText:'QA',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}])}});
   const row=()=>prisma.exam.findUniqueOrThrow({where:{id}});
   let r=await teacher.request.get(base+'/api/admin/exams?id='+id);assert.equal(r.status(),200,await r.text());const revision=(await r.json()).exam.editRevision;
   r=await teacher.request.get(base+'/api/admin/exams?q='+id);assert.equal(r.status(),200,await r.text());const selected=(await r.json()).exams.find(e=>e.id===id);assert.equal(selected.editRevision,revision);assert.ok(!selected.settingsJson.includes(pin));
   assert.equal((await row()).settingsJson,raw);
   const p=await guest.newPage();await p.goto(base+'/exam/'+id);
   await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Legacy Guest '+tag);
   const fill=val=>p.getByPlaceholder('Nhập mật khẩu do giáo viên cung cấp...').fill(val);
   const begin=()=>p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   const pendingAccess=()=>p.waitForResponse(res=>res.url().endsWith('/api/auth/exam-access')&&res.request().method()==='POST');
   await fill('wrong');let pending=pendingAccess();await begin();r=await pending;assert.equal(r.status(),403);
   await p.getByText('PIN chưa đúng.',{exact:true}).waitFor();assert.equal((await row()).settingsJson,raw);assert.equal(await p.getByText('Chọn A',{exact:true}).count(),0);
   await fill(pin);pending=pendingAccess();await begin();r=await pending;assert.equal(r.status(),200,await r.text());
   await p.getByText('Chọn A',{exact:true}).waitFor();const sealed=JSON.parse((await row()).settingsJson);assert.ok(sealed.pinDigest);assert.equal(sealed.password,undefined);assert.equal(sealed.showResultAfterSubmit,'hidden');
   const stale=await teacher.request.put(base+'/api/exams/'+id,{data:{title:'Changed stale',editRevision:revision}});assert.equal(stale.status(),409,await stale.text());
   assert.equal((await row()).title,exam.title);
   await p.getByText('Chọn A',{exact:true}).click();await p.getByRole('button',{name:'Nộp bài',exact:true}).click();
   pending=p.waitForResponse(res=>res.url().endsWith('/api/submissions')&&res.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   await p.waitForURL('**/result/**');const grades=await prisma.submission.findMany({where:{examId:id}});assert.equal(grades.length,1);assert.equal(grades[0].score,10);
   const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1);
   console.log('PASS',viewport,'admin reads and wrong PIN leave legacy row intact; correct PIN upgrades, stale edit denied, official submission saved once');
   await teacher.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
