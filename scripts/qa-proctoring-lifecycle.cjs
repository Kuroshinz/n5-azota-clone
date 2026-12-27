// Actual localhost UI with fake API responses only; no database or external requests.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
const version='a'.repeat(64);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try {
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
   await ctx.addInitScript(()=>{Object.defineProperty(Element.prototype,'requestFullscreen',{configurable:true,value:async()=>{}});});
   const exam={id:'qa-sensor',title:'QA Sensor',durationMinutes:20,totalQuestions:2,isPublic:true,createdAt:new Date().toISOString(),settings:{enableProctoring:true,maxViolations:2},questions:[1,2].map(id=>({id,type:'multiple_choice',rawText:'QA',content:'QA question '+id,score:5,options:[{key:'A',content:'Chọn A '+id},{key:'B',content:'Chọn B '+id}]}))};
   const payloads=[];
   await ctx.route('**/api/**',async r=>{
    const path=new URL(r.request().url()).pathname;
    const reply=(data,status=200)=>r.fulfill({status,json:data});
    if(path==='/api/auth/me')return reply({success:false},401);
    if(path==='/api/exams/qa-sensor')return reply({success:true,exam,examVersion:version,serverNow:Date.now()});
    if(path==='/api/exams/qa-sensor/attempt'){const now=Date.now();return reply({success:true,examId:exam.id,attemptId:r.request().postDataJSON().attemptId,examVersion:version,userId:null,attemptToken:now+'.'+(now+1200000)+'.'+version,policy:{durationMinutes:exam.durationMinutes,shuffleQuestions:!!exam.settings?.shuffleQuestions,shuffleOptions:!!exam.settings?.shuffleOptions,enableProctoring:!!exam.settings?.enableProctoring,maxViolations:exam.settings?.maxViolations??3},serverNow:now,deadline:now+1200000});}
    if(path==='/api/submissions'&&r.request().method()==='POST'){payloads.push(r.request().postDataJSON());return reply({success:false,error:'QA fake unavailable'},503);}
    return reply({success:false},404);
   });
   const page=await ctx.newPage();
   await page.goto(base+'/exam/qa-sensor');
   await page.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Guest');
   await page.getByRole('button',{name:'Bật Fullscreen & Bắt đầu thi'}).click();
   await page.getByText('Chọn A 1',{exact:true}).click();
   const leave=()=>page.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));});
   await leave();
   await page.getByText('CẢNH BÁO VI PHẠM THI',{exact:true}).waitFor();
   await page.getByText('1 / 2',{exact:true}).last().waitFor();
   await page.getByRole('button',{name:'Quay lại làm bài thi'}).click();
   await page.getByText('Chọn A 2',{exact:true}).click();
   // Rerender via answer update and timer; telemetry must survive.
   await page.waitForTimeout(1100);
   assert.equal(payloads.length,0,'first violation must not submit');
   await leave();
   await page.getByText('ĐANG TỰ ĐỘNG THU BÀI',{exact:true}).waitFor({timeout:5000});
   await page.getByRole('button',{name:'Thử nộp lại'}).waitFor({timeout:7000});
   assert.equal(payloads.length,1);assert.deepEqual(payloads[0].answers,{1:'A',2:'A'});
   assert.equal(payloads[0].proctoringReport.outScreenCount,2);assert.equal(payloads[0].proctoringReport.events.filter(e=>e.type==='out_screen').length,2);
   await page.getByRole('button',{name:'Thử nộp lại'}).click();
   await page.waitForTimeout(500);
   assert.equal(payloads.length,2);assert.equal(payloads[0].attemptId,payloads[1].attemptId);assert.deepEqual(payloads[0].answers,payloads[1].answers);
   assert.equal(payloads[1].proctoringReport.outScreenCount,2);
   const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1,'Overflow '+dims);
   console.log('PASS',viewport,'stable monitoring across renders, exact threshold, correct answers and repeatable failed submission');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
