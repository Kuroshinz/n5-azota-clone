// Synthetic fixtures, disposable localhost PostgreSQL only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),password='QA-Print-123456';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const a=await browser.newContext({viewport,serviceWorkers:'block'}),b=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'});
  const tag=String(viewport.width).padStart(5,'0'),id='qa-print-actor-'+tag,title='QA </title><q>literal</q> '+tag;
  const reg=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password}});assert.equal(r.status(),200,await r.text());return (await r.json()).user;};
  const actor=await reg(a,'09802'+tag,'QA Print A'),other=await reg(b,'09803'+tag,'QA Print B');
  await prisma.user.update({where:{id:other.id},data:{role:'ADMIN'}});
  const login=await b.request.post(base+'/api/auth/login',{data:{identifier:'09803'+tag,password}});assert.equal(login.status(),200,await login.text());
  const cookieA=(await a.cookies(base)).find(c=>c.name==='azota_token'),cookieB=(await b.cookies(base)).find(c=>c.name==='azota_token');assert.ok(cookieA&&cookieB);
  const exam={id,title,durationMinutes:20,totalQuestions:3,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'true_false',content:'QA TF',rawText:'QA',score:10,options:[],subItems:[{key:'a',content:'A',correctAnswer:true},{key:'b',content:'B',correctAnswer:false},{key:'c',content:'C',correctAnswer:true},{key:'d',content:'D',correctAnswer:false}],explanation:'QA private explanation'},{id:5,type:'short_answer',content:'QA short',rawText:'QA',score:1,options:[],acceptedAnswers:['12']},{id:3,type:'multiple_choice',content:'QA choice',rawText:'QA',score:1,options:[{key:'A',content:'First'},{key:'B',content:'Second'}],correctAnswer:'A'}]};
  const created=await a.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(created.status(),200,await created.text());
  const owner=await a.newPage(),student=await guest.newPage(),path='/api/exams/'+id;
  await student.goto(base+'/exam/'+id+'/print');
  const guestKey=student.getByRole('checkbox',{name:'Kèm bảng đáp án'});await guestKey.waitFor();assert.equal(await guestKey.isEnabled(),false);
  assert.equal(await student.getByRole('checkbox',{name:'Kèm lời giải chi tiết'}).isEnabled(),false);
  assert.equal(await student.getByText(/BẢNG ĐÁP ÁN CHÍNH THỨC/).count(),0);assert.equal(await student.getByText('QA private explanation',{exact:false}).count(),0);
  const sheet=student.getByTestId('print-answer-sheet');await sheet.waitFor();
  assert.equal(await sheet.getByTestId('print-sheet-choice').count(),1);assert.deepEqual(await sheet.getByTestId('print-sheet-choice').locator('span').allTextContents(),['1.','A','B']);
  assert.equal(await sheet.getByTestId('print-sheet-boolean').count(),1);assert.match(await sheet.getByTestId('print-sheet-boolean').innerText(),/Câu 2/);
  assert.match(await sheet.getByTestId('print-sheet-short').innerText(),/Câu 3/);
  await owner.goto(base+'/exam/'+id+'/print');const key=owner.getByRole('checkbox',{name:'Kèm bảng đáp án'});await key.check();await owner.getByRole('checkbox',{name:'Kèm lời giải chi tiết'}).check();
  await owner.getByText(/BẢNG ĐÁP ÁN CHÍNH THỨC/).waitFor();await owner.getByText('QA private explanation',{exact:false}).waitFor();
  const file=owner.waitForEvent('download');await owner.getByRole('button',{name:'Tải file Word (.doc)'}).click();
  const html=fs.readFileSync(await (await file).path(),'utf8');assert.ok(html.includes('<title>QA &lt;/title&gt;&lt;q&gt;literal&lt;/q&gt; '+tag+'</title>'));assert.ok(!html.includes('<title>'+title+'</title>'));
  let extraDownloads=0;owner.on('download',()=>extraDownloads++);
  await a.addCookies([cookieB]);
  const pending=owner.waitForResponse(r=>r.url().endsWith(path));await owner.getByRole('button',{name:'Tải file Word (.doc)'}).click();
  const denied=await pending;assert.equal(denied.status(),409);assert.equal(denied.request().headers()['x-zenox-expected-user'],actor.id);
  await owner.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();assert.equal(await owner.getByRole('button',{name:'Tải file Word (.doc)'}).count(),0);
  assert.equal(await owner.getByText('QA private explanation',{exact:false}).count(),0);assert.equal(extraDownloads,0);
  const api=await a.request.get(base+path,{headers:{'x-zenox-expected-user':actor.id}});assert.equal(api.status(),409);assert.equal((await api.json()).exam,undefined);
  const guestMismatch=await b.request.get(base+path,{headers:{'x-zenox-expected-user':''}});assert.equal(guestMismatch.status(),409);
  await a.addCookies([cookieA]);await owner.getByRole('button',{name:'Thử lại'}).click();await key.waitFor();assert.equal(await key.isChecked(),false);await key.check();await owner.getByText(/BẢNG ĐÁP ÁN CHÍNH THỨC/).waitFor();
  // A same-account metadata revision must not print an obsolete title.
  const revision=await a.request.put(base+path,{data:{title:title+' revised'}});assert.equal(revision.status(),200,await revision.text());
  await owner.evaluate(()=>{window.__qaPrintCalls=0;window.print=()=>{window.__qaPrintCalls++}});
  const recheck=owner.waitForResponse(r=>r.url().endsWith(path));await owner.getByRole('button',{name:'In đề thi',exact:true}).click();
  assert.equal((await recheck).status(),200);
  await owner.getByText(/Đề thi hoặc quyền truy cập đã thay đổi/).waitFor();assert.equal(await owner.evaluate(()=>window.__qaPrintCalls),0);
  await owner.getByRole('button',{name:'Thử lại'}).click();await key.waitFor();
  const freshCheck=owner.waitForResponse(r=>r.url().endsWith(path));await owner.getByRole('button',{name:'In đề thi',exact:true}).click();assert.equal((await freshCheck).status(),200);
  await owner.waitForFunction(()=>window.__qaPrintCalls===1);
  // Existing manual refresh path still rejects an account switch.
  await a.addCookies([cookieB]);const refreshCheck=owner.waitForResponse(r=>r.url().endsWith(path));await owner.getByRole('button',{name:'Làm mới'}).click();assert.equal((await refreshCheck).status(),409);
  await owner.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();
  await a.addCookies([cookieA]);await owner.getByRole('button',{name:'Thử lại'}).click();await key.waitFor();
  for(const p of [owner,student]){const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Overflow '+p.url()+' '+sw+' '+w);}
  console.log('PASS',viewport,'guest print without false keys, teacher key, escaped DOC, stale download blocked, stale revision print blocked and fresh print works, wrong actor manual refresh/retry');
  await Promise.all([a,b,guest].map(c=>c.close()));
 }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
