// Disposable localhost PostgreSQL only. Corrupt telemetry must never lose a grade or crash the gradebook.
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport}),student=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-telemetry-'+tag;
   async function register(ctx,prefix,name){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone:prefix+tag,fullName:name,password:'FakeLocal-12345'}});assert.equal(r.status(),200,await r.text());}
   await register(teacher,'09693','QA Telemetry Teacher');await register(student,'09694','QA Telemetry Student');
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA telemetry?',rawText:'QA',score:10,options:[{key:'A',content:'Đáp án A'},{key:'B',content:'Đáp án B'}],correctAnswer:'A'}]};
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const p=await student.newPage();
   await p.goto(base+'/exam/'+id);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('Đáp án A',{exact:true}).click();
   await p.route('**/api/submissions',route=>route.request().method()==='POST'?route.continue({postData:JSON.stringify({...route.request().postDataJSON(),proctoringReport:{outScreenCount:2,fullscreenExitCount:'invalid',totalOutDurationSeconds:8,events:[{type:'blur',timestamp:123,details:'Sự kiện QA hợp lệ'},{type:'blur',timestamp:456,details:{bad:true}}]}})}):route.continue());
   await p.getByRole('button',{name:'Nộp bài',exact:true}).click();
   const pending=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');
   await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await pending;
   assert.equal(r.status(),200,await r.text());const sub=(await r.json()).submission;
   assert.equal(sub.score,10);assert.equal(sub.proctoringReport.telemetryIncomplete,true);assert.equal(sub.proctoringReport.events.length,1);
   await p.waitForURL('**/result/**');await p.getByText('10.00',{exact:true}).first().waitFor();
   await p.getByText('Nhật ký giám sát không đầy đủ',{exact:true}).waitFor();
   const t=await teacher.newPage();await t.goto(base+'/teacher/submissions/'+id);
   await t.getByText('QA Telemetry Student',{exact:false}).first().click();
   await t.getByText('Nhật ký giám sát không đầy đủ; điểm và bài làm vẫn được giữ.',{exact:true}).waitFor();
   await t.getByText('Sự kiện QA hợp lệ',{exact:true}).waitFor();
   const list=(await (await teacher.request.get(base+'/api/submissions?examId='+id)).json()).submissions;
   assert.equal(list.length,1);assert.equal(list[0].score,10);assert.equal(list[0].proctoringReport.telemetryIncomplete,true);
   for(const page of [p,t]){const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Overflow '+sw+' '+w);}
   console.log('PASS',viewport,'malformed telemetry retained valid event, grade, honest warning on result and gradebook');
   await teacher.close();await student.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
