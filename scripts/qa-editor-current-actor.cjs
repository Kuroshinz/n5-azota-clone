// Tests only a disposable localhost DB on both desktop and mobile.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),password='QaEditor-Fake-12345';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport}),admin=await browser.newContext({viewport});
  const tag=String(viewport.width).padStart(5,'0'),phone='09464'+tag,adminPhone='09465'+tag,id='qa-editor-actor-'+tag;
  const register=async(ctx,phone)=>{
   const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Editor '+phone,password}});
   assert.equal(r.status(),200,await r.text());return (await r.json()).user;
  };
  const actor=await register(teacher,phone),other=await register(admin,adminPhone);
  await prisma.user.update({where:{id:other.id},data:{role:'ADMIN'}});
  const login=await admin.request.post(base+'/api/auth/login',{data:{identifier:adminPhone,password}});assert.equal(login.status(),200,await login.text());
  const originalCookie=(await teacher.cookies(base)).find(c=>c.name==='azota_token'),adminCookie=(await admin.cookies(base)).find(c=>c.name==='azota_token');
  assert.ok(originalCookie&&adminCookie);
  const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA editor?',rawText:'QA',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}]};
  const create=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(create.status(),200,await create.text());
  const page=await teacher.newPage();await page.goto(base+'/teacher/edit/'+id);
  const title=page.getByPlaceholder('Ví dụ: Kiểm tra 1 tiết Đại số 12...');
  await title.fill(id+' updated');
  await page.evaluate(token=>{localStorage.setItem('azota_token',token);localStorage.setItem('token',token)},originalCookie.value);
  const save=async()=>{
   const pending=page.waitForResponse(r=>r.url().endsWith('/api/exams/'+id)&&r.request().method()==='PUT');
   await page.getByRole('button',{name:'Lưu đề thi'}).click();return pending;
  };
  // Cookie disappears, but legacy browser storage still contains a valid token.
  await teacher.clearCookies();
  let r=await save();assert.equal(r.status(),409,await r.text());assert.equal(r.request().headers().authorization,undefined);
  assert.equal((await r.json()).code,'EXAM_EDITOR_IDENTITY_CHANGED');
  await page.getByText('Các thay đổi của bạn vẫn ở đây.',{exact:false}).waitFor();
  assert.equal(await title.inputValue(),id+' updated');
  // A different administrator independently has edit authority, but cannot implicitly adopt this draft.
  await teacher.addCookies([adminCookie]);
  r=await save();assert.equal(r.status(),409,await r.text());
  assert.equal((await r.json()).code,'EXAM_EDITOR_IDENTITY_CHANGED');
  assert.equal(await title.inputValue(),id+' updated');
  const read=await admin.request.get(base+'/api/exams/'+id,{headers:{'x-zenox-expected-user':actor.id}});assert.equal(read.status(),409);assert.equal((await read.json()).exam,undefined);
  assert.equal((await prisma.exam.findUniqueOrThrow({where:{id}})).title,id);
  await teacher.addCookies([originalCookie]);
  r=await save();assert.equal(r.status(),200,await r.text());
  assert.equal((await prisma.exam.findUniqueOrThrow({where:{id}})).title,id+' updated');
  const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1);
  console.log('PASS',viewport,'editor retains draft, rejects stale storage and switched administrator, correct session saves');
  await teacher.close();await admin.close();
 }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
