// Disposable localhost only; synthetic teacher, exact revision and edit recovery.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,acceptDownloads:true}),tag=String(viewport.width).padStart(5,'0'),id='qa-edit-draft-'+tag,phone='09760'+tag;
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Edit Draft',password:'QA-EditDraft-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=await prisma.user.findUnique({where:{phone}}),key='zenox:teacher-edit:1:'+encodeURIComponent(actor.id)+':'+id;
  const question=n=>({id:n,type:'multiple_choice',rawText:'QA '+n,content:'QA question '+n,score:5,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'});
  const exam={id,title:id,durationMinutes:20,totalQuestions:2,isPublic:false,createdAt:new Date().toISOString(),questions:[question(1),question(2)],settings:{password:'QA_ORIGINAL_PIN'}};
  r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
  const original=await prisma.exam.findUnique({where:{id}});
  const read=async()=> (await (await ctx.request.get(base+'/api/exams/'+id)).json()).exam;
  let authoritative=await read();
  const p=await ctx.newPage();p.on('dialog',d=>d.accept());await p.goto(base+'/teacher/edit/'+id);
  const title=p.getByPlaceholder('Ví dụ: Kiểm tra 1 tiết Đại số 12...'),duration=p.locator('input[type=number][max="300"]'),save=p.getByRole('button',{name:'Lưu đề thi',exact:true});
  await title.fill(id+' local');await duration.fill('37');
  await p.getByTitle('Di chuyển câu hỏi xuống dưới').first().click();
  await p.getByRole('button',{name:'Cấu hình đề thi',exact:true}).click();
  const dialog=p.getByRole('dialog',{name:'Cấu hình đề thi'});
  await dialog.getByLabel('Đảo thứ tự câu hỏi').check();await dialog.getByPlaceholder(/PIN đã đặt/).fill('QA_NEW_PIN_NOT_STORED');
  await dialog.getByRole('button',{name:'Lưu cấu hình'}).click();
  await p.getByText('Bản nháp chỉnh sửa đã lưu trong tab này.',{exact:true}).waitFor();
  const raw=await p.evaluate(key=>sessionStorage.getItem(key),key),local=JSON.parse(raw);
  assert.equal(local.revision,authoritative.editRevision);assert.equal(local.title,id+' local');assert.equal(local.durationMinutes,37);assert.deepEqual(local.questions.map(q=>q.id),[2,1]);assert.equal(local.pinReviewNeeded,true);
  assert.ok(!raw.includes('QA_NEW_PIN_NOT_STORED')&&!raw.includes('"password"'));assert.deepEqual(await prisma.exam.findUnique({where:{id}}),original);
  await p.reload();await p.getByText(/Đã khôi phục bản nháp chỉnh sửa/).waitFor();
  assert.equal(await title.inputValue(),id+' local');assert.equal(await duration.inputValue(),'37');assert.ok(await save.isDisabled());
  assert.deepEqual(JSON.parse(await p.evaluate(key=>sessionStorage.getItem(key),key)),local);
  await p.getByRole('button',{name:'Giữ PIN máy chủ'}).click();
  const waiting=p.waitForResponse(resp=>resp.url().endsWith('/api/exams/'+id)&&resp.request().method()==='PUT');
  await save.click();r=await waiting;assert.equal(r.status(),200,await r.text());await p.waitForURL('**/teacher/exams');
  assert.equal(await p.evaluate(key=>sessionStorage.getItem(key),key),null);
  let row=await prisma.exam.findUnique({where:{id}});
  assert.equal(row.title,id+' local');assert.equal(row.durationMinutes,37);assert.deepEqual(JSON.parse(row.questionsJson).map(q=>q.id),[2,1]);assert.equal(JSON.parse(row.settingsJson).pinDigest,JSON.parse(original.settingsJson).pinDigest);
  // Different saved revision: do not adopt or overwrite stale local edits.
  await p.goto(base+'/teacher/edit/'+id);await title.fill(id+' stale unsent');
  const staleRaw=await p.evaluate(key=>sessionStorage.getItem(key),key);
  authoritative=await read();r=await ctx.request.put(base+'/api/exams/'+id,{data:{title:id+' external',editRevision:authoritative.editRevision}});assert.equal(r.status(),200,await r.text());
  await p.reload();await p.getByText(/Bản nháp không khớp phiên bản đề hiện tại/).waitFor();
  assert.equal(await title.inputValue(),id+' external');assert.ok(await save.isDisabled());assert.equal(await p.evaluate(key=>sessionStorage.getItem(key),key),staleRaw);
  const download=p.waitForEvent('download');await p.getByRole('button',{name:'Tải bản nháp để đối chiếu'}).click();const file=await download;
  assert.equal(await fs.readFile(await file.path(),'utf8'),staleRaw);
  await p.getByRole('button',{name:'Bỏ bản nháp',exact:true}).click();assert.equal(await p.evaluate(key=>sessionStorage.getItem(key),key),null);
  assert.equal(await title.inputValue(),id+' external');assert.ok(await save.isEnabled());
  // The exact earlier PUT commits while the teacher types a later title.
  // Keep the later draft on the newly confirmed revision; no automatic redirect.
  await title.fill(id+' submitted');
  let acknowledge,release;const committed=new Promise(resolve=>acknowledge=resolve),held=new Promise(resolve=>release=resolve);
  await p.route('**/api/exams/'+id,async route=>{
    if(route.request().method()!=='PUT')return route.continue();
    const response=await route.fetch();assert.equal(response.status(),200,await response.text());
    acknowledge((await response.json()).exam);await held;await route.fulfill({response});
  });
  await save.click();const committedPaper=await committed;await title.fill(id+' later unsent');
  release();await p.getByText(/Các chỉnh sửa sau đó vẫn ở đây/).waitFor();
  assert.equal(await title.inputValue(),id+' later unsent');
  const retained=JSON.parse(await p.evaluate(key=>sessionStorage.getItem(key),key));
  assert.equal(retained.revision,committedPaper.editRevision);assert.equal(retained.title,id+' later unsent');
  assert.equal((await read()).title,id+' submitted');await p.unrouteAll({behavior:'wait'});
  await p.reload();await p.getByText(/Đã khôi phục bản nháp chỉnh sửa/).waitFor();
  assert.equal(await title.inputValue(),id+' later unsent');
  const final=p.waitForResponse(resp=>resp.url().endsWith('/api/exams/'+id)&&resp.request().method()==='PUT');
  await save.click();r=await final;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().editRevision,committedPaper.editRevision);
  await p.waitForURL('**/teacher/exams');assert.equal(await p.evaluate(key=>sessionStorage.getItem(key),key),null);
  assert.equal((await read()).title,id+' later unsent');assert.equal(await prisma.submission.count({where:{examId:id}}),0);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'same revision draft restores exact IDs and order; no persisted PIN, explicit server PIN choice; stale revision/export preserved; confirmed in-flight later edit keeps new revision and no overwrite');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
