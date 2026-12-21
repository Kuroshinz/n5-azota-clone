// Local disposable DB only. Browser intercepts 503 to verify UI recovery; API tests mock DB errors.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3107);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const [teacher,student,other]=await Promise.all(Array.from({length:3},()=>browser.newContext({viewport,timezoneId:'Asia/Ho_Chi_Minh'})));
   const tag=String(viewport.width).padStart(5,'0');
   async function register(ctx,prefix,name){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone:prefix+tag,fullName:name,password:'FakeLocal-12345'}});assert.equal(r.status(),200,await r.text());return (await r.json()).user;}
   await register(teacher,'09651','QA Read Teacher');await register(student,'09652','QA Read Student');await register(other,'09653','QA Read Other');
   const id='qa-submission-reads-'+tag;
   const paper={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA read test?',rawText:'QA',score:10,options:[{key:'A',content:'Đáp án A'},{key:'B',content:'Đáp án B'}],correctAnswer:'A'}]};
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:paper}});assert.equal(r.status(),200,await r.text());
   const p=await student.newPage();await p.goto(base+'/exam/'+id);
   await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await p.getByText('Đáp án A',{exact:true}).click();
   await p.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const submit=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await submit;assert.equal(r.status(),200,await r.text());const sub=(await r.json()).submission;assert.equal(sub.score,10);
   await p.waitForURL('**/result/**');const resultUrl=p.url();await p.getByText('10.00',{exact:true}).first().waitFor();
   r=await other.request.post(base+'/api/submissions',{data:{examId:id,answers:{1:'B'}}});assert.equal(r.status(),200,await r.text());const second=(await r.json()).submission;
   for(const suffix of ['?myHistory=true','?examId='+id]){
    const data=await (await student.request.get(base+'/api/submissions'+suffix)).json();
    assert.deepEqual(data.submissions.map(s=>s.id),[sub.id]);
   }
   const teacherList=await (await teacher.request.get(base+'/api/submissions?examId='+id)).json();
   assert.deepEqual(new Set(teacherList.submissions.map(s=>s.id)),new Set([sub.id,second.id]));
   assert.equal((await other.request.get(base+'/api/submissions/'+sub.id)).status(),403);
   const failure=route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,error:'QA simulated temporary outage'})});
   const detailUrl='**/api/submissions/'+sub.id;
   await p.route(detailUrl,failure);await p.reload();
   await p.getByText('Chưa tải được kết quả',{exact:true}).waitFor();
   assert.equal(await p.getByText('Không tìm thấy bài làm',{exact:true}).count(),0);
   await p.unroute(detailUrl,failure);await p.getByRole('button',{name:'Thử tải lại kết quả'}).click();
   await p.getByText('10.00',{exact:true}).first().waitFor();
   assert.equal(p.url(),resultUrl);
   const t=await teacher.newPage();const listUrl='**/api/submissions?examId='+id+'&includePaper=true';
   await t.route(listUrl,failure);await t.goto(base+'/teacher/submissions/'+id);
   await t.getByText('Không tải được bảng điểm.',{exact:false}).waitFor();
   await t.unroute(listUrl,failure);await t.getByRole('button',{name:'Thử lại'}).click();
   await t.getByText('QA Read Student',{exact:false}).first().waitFor();await t.getByText('QA Read Other',{exact:false}).first().waitFor();
   const h='**/api/submissions?myHistory=true';
   await p.route(h,failure);await p.goto(base+'/#history');
   await p.getByText('Không tải được lịch sử làm bài.',{exact:true}).waitFor();
   await p.getByText('Chưa tải được lịch sử. Hãy tải lại trang.',{exact:true}).waitFor();
   await p.unroute(h,failure);await p.reload();await p.getByText(id,{exact:true}).first().waitFor();
   for(const page of [p,t]){const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Overflow '+sw+' '+w);}
   console.log('PASS',viewport,'actual DB scope, result 503 retry, teacher gradebook recovery, history recovery');
   await Promise.all([teacher,student,other].map(c=>c.close()));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
