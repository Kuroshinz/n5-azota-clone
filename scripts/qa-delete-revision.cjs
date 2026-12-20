// Synthetic local disposable DB only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-delete-revision-'+tag,used=id+'-used';
   let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09539'+tag,fullName:'QA Delete Teacher',password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());
   const exam={title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA Delete?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   for(const eid of [id,used]){r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{...exam,id:eid,title:eid}}});assert.equal(r.status(),200,await r.text());}
   r=await guest.request.post(base+'/api/submissions',{data:{examId:used,attemptId:require('node:crypto').randomUUID(),studentName:'QA Guest',answers:{1:'A'}}});assert.equal(r.status(),200,await r.text());const sub=(await r.json()).submission;
   const grade=await prisma.submission.findUnique({where:{id:sub.id}});
   const page=await teacher.newPage();await page.goto(base+'/teacher/exams');
   await page.getByPlaceholder('Tìm kiếm theo tiêu đề hoặc mã đề...').fill(id);
   const usedButton=page.getByTitle('Đề có bài nộp — hãy chuyển sang riêng tư',{exact:true});await usedButton.waitFor();assert.equal(await usedButton.isDisabled(),true);
   const btn=page.getByTitle('Xóa đề thi',{exact:true});await btn.click();
   const dialog=page.getByRole('dialog',{name:'Xác nhận xóa đề thi?'});await dialog.waitFor();
   const original=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
   r=await teacher.request.put(base+'/api/exams/'+id,{data:{title:id+' changed',editRevision:original.editRevision}});assert.equal(r.status(),200,await r.text());
   let pending=page.waitForResponse(res=>res.url().endsWith('/api/exams/'+id)&&res.request().method()==='DELETE');
   await dialog.getByRole('button',{name:'Xóa vĩnh viễn'}).click();r=await pending;assert.equal(r.status(),409,await r.text());assert.equal(r.request().headers()['x-exam-edit-revision'],original.editRevision);
   await dialog.getByRole('alert').getByText(/Đề đã thay đổi/).waitFor();assert.ok(await prisma.exam.findUnique({where:{id}}));
   let [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   await dialog.getByRole('button',{name:'Tải lại danh sách'}).click();await page.getByRole('heading',{name:id+' changed',exact:true}).waitFor();
   await btn.click();await dialog.getByText(id+' changed',{exact:false}).waitFor();pending=page.waitForResponse(res=>res.url().endsWith('/api/exams/'+id)&&res.request().method()==='DELETE');
   await dialog.getByRole('button',{name:'Xóa vĩnh viễn'}).click();r=await pending;assert.equal(r.status(),200,await r.text());await dialog.waitFor({state:'hidden'});
   assert.equal(await prisma.exam.findUnique({where:{id}}),null);r=await teacher.request.delete(base+'/api/exams/'+used);assert.equal(r.status(),409,await r.text());
   assert.deepEqual(await prisma.submission.findUnique({where:{id:sub.id}}),grade);assert.ok(await prisma.exam.findUnique({where:{id:used}}));
   [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'stale teacher deletion confirmation refused, inline error and reload, current empty paper deletion succeeds, submitted paper/grade retained');
   await teacher.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
