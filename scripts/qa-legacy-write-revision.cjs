// Disposable localhost only; protect existing exam from legacy full POST retries.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);
assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-legacy-revision-'+tag;
   const reg=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09531'+tag,fullName:'QA Legacy Teacher',password:'LocalFake-98765'}});
   assert.equal(reg.status(),200,await reg.text());
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'Legacy QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   const post=data=>teacher.request.post(base+'/api/exams',{data});
   let r=await post({publish:true,exam});assert.equal(r.status(),200,await r.text());
   const get=async()=>(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
   const old=await get();
   const p=await teacher.newPage();await p.goto(base+'/teacher/edit/'+id);
   const title=p.getByPlaceholder('Ví dụ: Kiểm tra 1 tiết Đại số 12...');
   await title.fill(id+' updated');
   const pending=p.waitForResponse(r=>r.url().endsWith('/api/exams/'+id)&&r.request().method()==='PUT');
   await p.getByRole('button',{name:'Lưu đề thi'}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   await p.waitForURL('**/teacher/exams');
   const saved=await get();assert.equal(saved.title,id+' updated');
   const {editRevision,...snapshot}=old;
   for(const body of [{exam:snapshot},{exam:snapshot,publish:false},snapshot,{exam:old,publish:false}]){
    r=await post(body);assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'EXAM_EDIT_CONFLICT');assert.equal((await get()).editRevision,saved.editRevision);
   }
   r=await post({exam:{...saved,title:id+' current'},publish:false});assert.equal(r.status(),200,await r.text());
   await p.reload();await p.getByRole('heading',{name:id+' current',exact:true}).waitFor();
   assert.equal((await get()).questions[0].correctAnswer,'A');
   const [width,inner]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(width<=inner+1);
   console.log('PASS',viewport,'teacher saved, all missing/stale legacy full POST revisions denied, fresh authorized revision saved without changing questions');
   await teacher.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
