// Disposable local PostgreSQL only; current editor share check and clipboard fallback.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const a=await browser.newContext({viewport}),b=await browser.newContext({viewport}),tag=String(viewport.width).padStart(5,'0'),id='qa-editor-share-'+tag;
  for(const [ctx,phone] of [[a,'09758'+tag],[b,'09759'+tag]]){
   const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Editor Share',password:'QA-EditorShare-12345'}});assert.equal(r.status(),200,await r.text());
  }
  const cookieA=(await a.cookies(base)).find(c=>c.name==='azota_token'),cookieB=(await b.cookies(base)).find(c=>c.name==='azota_token');assert.ok(cookieA&&cookieB);
  const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
  let r=await a.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
  const page=await a.newPage();await page.addInitScript(()=>{window.__qaCopied=[];window.__qaReject=false;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(window.__qaReject)throw Error('blocked');window.__qaCopied.push(text)}}})});
  await page.goto(base+'/teacher/edit/'+id);
  const title=page.getByPlaceholder('Ví dụ: Kiểm tra 1 tiết Đại số 12...');
  await title.fill(id+' unsaved');
  const copy=page.getByRole('button',{name:'Chép link thi',exact:true}),failed=page.getByText(/Chưa xác nhận được đề đã lưu hoặc phiên đăng nhập/),copied=()=>page.evaluate(()=>window.__qaCopied);
  await a.addCookies([cookieB]);await copy.click();await failed.waitFor();assert.deepEqual(await copied(),[]);assert.equal(await title.inputValue(),id+' unsaved');
  await a.addCookies([cookieA]);await copy.click();await page.getByText('Đã sao chép!',{exact:true}).waitFor();assert.equal((await copied()).length,1);
  await page.getByText(/Đề đã lưu đang riêng tư/).waitFor();assert.equal(await title.inputValue(),id+' unsaved');
  await page.evaluate(()=>window.__qaReject=true);await page.getByTitle('Sao chép link làm bài gửi học sinh').click();
  const manual=page.getByLabel('Không chép tự động được. Sao chép link bên dưới:');
  await manual.waitFor();assert.match(await manual.inputValue(),/\/exam\/code\//);assert.equal((await copied()).length,1);
  const old=(await (await a.request.get(base+'/api/exams/'+id)).json()).exam;
  r=await a.request.put(base+'/api/exams/'+id,{data:{title:id+' changed externally',isPublic:true,editRevision:old.editRevision}});assert.equal(r.status(),200,await r.text());
  await copy.click();await failed.waitFor();assert.equal(await manual.count(),0);assert.equal((await copied()).length,1);assert.equal(await title.inputValue(),id+' unsaved');
  await page.reload();await title.waitFor();assert.equal(await title.inputValue(),id+' changed externally');
  await copy.click();await page.getByText('Đã sao chép!',{exact:true}).waitFor();assert.equal((await copied()).length,1);
  await page.getByText(/Link thuộc đề đã lưu trên máy chủ/).waitFor();
  assert.equal(await prisma.submission.count({where:{examId:id}}),0);
  const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'editor share rejects stale actor/revision without clearing unsaved title; private status is accurate; clipboard failure permits manual copy; current public link works');
  await a.close();await b.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
