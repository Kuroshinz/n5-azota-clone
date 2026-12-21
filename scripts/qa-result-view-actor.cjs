// Synthetic fixtures, disposable localhost DB only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),password='QA-Result-123456';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const a=await browser.newContext({viewport,serviceWorkers:'block'}),b=await browser.newContext({viewport,serviceWorkers:'block'});
  const tag=String(viewport.width).padStart(5,'0'),id='qa-result-view-'+tag,subId=id+'-grade';
  const reg=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password}});assert.equal(r.status(),200,await r.text());return (await r.json()).user;};
  const actor=await reg(a,'09800'+tag,'QA Result A'),other=await reg(b,'09801'+tag,'QA Result B');
  await prisma.user.update({where:{id:other.id},data:{role:'ADMIN'}});
  const login=await b.request.post(base+'/api/auth/login',{data:{identifier:'09801'+tag,password}});assert.equal(login.status(),200,await login.text());
  const cookieA=(await a.cookies(base)).find(c=>c.name==='azota_token'),cookieB=(await b.cookies(base)).find(c=>c.name==='azota_token');assert.ok(cookieA&&cookieB);
  const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
  const created=await a.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(created.status(),200,await created.text());
  await prisma.submission.create({data:{id:subId,examId:id,userId:actor.id,studentName:'=1+1',answersJson:'{"1":"A"}',proctoringReportJson:'{}',score:10,totalScore:10}});
  const result=await a.newPage(),rank=await a.newPage(),detailPath='/api/submissions/'+subId,rankPath='/api/exams/'+id+'/leaderboard?highlight='+subId;
  const failure=route=>route.fulfill({status:503,contentType:'application/json',body:'{"success":false}'});
  await result.route('**'+detailPath,failure);await result.goto(base+'/exam/'+id+'/result/'+subId);await result.getByRole('button',{name:'Thử tải lại kết quả'}).waitFor();await result.unroute('**'+detailPath,failure);
  await rank.goto(base+'/exam/'+id+'/leaderboard?highlight='+subId);await rank.getByText('Thứ hạng của bạn',{exact:true}).waitFor();
  const exportButton=rank.getByRole('button',{name:'Xuất Excel/CSV'}),download=rank.waitForEvent('download');await exportButton.click();
  const csv=fs.readFileSync(await (await download).path(),'utf8');assert.ok(csv.includes("\"'=1+1\""),csv);
  await a.addCookies([cookieB]);
  const detailResponse=result.waitForResponse(r=>r.url().endsWith(detailPath)),rankResponse=rank.waitForResponse(r=>r.url().endsWith(rankPath));
  await result.getByRole('button',{name:'Thử tải lại kết quả'}).click();await rank.getByRole('button',{name:'Làm mới'}).click();
  for(const pending of [detailResponse,rankResponse]){
   const r=await pending;assert.equal(r.status(),409);assert.equal(r.request().headers()['x-zenox-expected-user'],actor.id);
   const api=await a.request.get(r.url(),{headers:{'x-zenox-expected-user':actor.id}});assert.equal(api.status(),409);const body=await api.json();assert.equal(body.code,'RESULT_IDENTITY_CHANGED');for(const key of ['exam','submission','leaderboard'])assert.equal(body[key],undefined);
  }
  await result.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();await rank.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();
  assert.equal(await result.getByText('10.00',{exact:true}).count(),0);assert.equal(await rank.getByText('Thứ hạng của bạn',{exact:true}).count(),0);assert.equal(await exportButton.isEnabled(),false);
  await a.addCookies([cookieA]);await result.getByRole('button',{name:'Thử tải lại kết quả'}).click();await rank.getByRole('button',{name:'Làm mới'}).click();
  await result.getByText('10.00',{exact:true}).first().waitFor();await rank.getByText('Thứ hạng của bạn',{exact:true}).waitFor();assert.equal(await exportButton.isEnabled(),true);
  for(const page of [result,rank]){const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Overflow '+page.url()+' '+sw+' '+w);}
  await Promise.all([a,b].map(c=>c.close()));
  console.log('PASS',viewport,'result and leaderboard actor-bound recovery, spreadsheet-safe CSV');
 }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
