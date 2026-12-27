// Localhost production UI, fake API responses; no production DB/network writes.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
const version='c'.repeat(64);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
   const exam={id:'qa-exam-clock',title:'QA clock',durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA clock question',score:10,options:[{key:'A',content:'Phương án A'},{key:'B',content:'Phương án B'}]}]};
   let serverShift=0,starts=0,reads=0,attemptId='',leaseDeadline=0;
   const posts=[];
   await ctx.route('**/api/**',r=>{
    const path=new URL(r.request().url()).pathname;
    const reply=(data,status=200)=>r.fulfill({status,json:data});
    if(path==='/api/auth/me')return reply({success:false},401);
    if(path==='/api/exams/'+exam.id){reads++;return reply({success:true,exam,examVersion:version,serverNow:Date.now()+serverShift});}
    if(path==='/api/exams/'+exam.id+'/attempt'){
     starts++;attemptId=r.request().postDataJSON().attemptId;const now=Date.now();leaseDeadline=now+120000;
     return reply({success:true,examId:exam.id,attemptId:r.request().postDataJSON().attemptId,examVersion:version,userId:null,attemptToken:now+'.'+leaseDeadline+'.'+version,policy:{durationMinutes:exam.durationMinutes,shuffleQuestions:!!exam.settings?.shuffleQuestions,shuffleOptions:!!exam.settings?.shuffleOptions,enableProctoring:!!exam.settings?.enableProctoring,maxViolations:exam.settings?.maxViolations??3},serverNow:now,deadline:leaseDeadline});
    }
    if(path==='/api/submissions'&&r.request().method()==='POST'){posts.push(r.request().postDataJSON());return reply({success:false,error:'Simulated connection failure'},503);}
    return reply({success:false},404);
   });
   const p=await ctx.newPage();await p.goto(base+'/exam/'+exam.id);
   await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Guest');
   await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
   await p.getByText('Phương án A',{exact:true}).click();
   await p.evaluate(()=>{const original=Date.now.bind(Date);Date.now=()=>original()+86400000;});
   await p.waitForTimeout(1300);assert.equal(posts.length,0,'wall-clock forward must not collect early');
   await p.getByText('Phương án B',{exact:true}).click();
   await p.evaluate(()=>{const original=Date.now.bind(Date);Date.now=()=>original()-172800000;});
   await p.waitForTimeout(1300);assert.equal(posts.length,0,'wall-clock reverse must not change deadline');assert.equal(starts,1);
   const oldReads=reads;serverShift=180000;
   await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await p.getByRole('button',{name:'Thử nộp lại'}).waitFor({timeout:10000});
   assert.ok(reads>oldReads);assert.equal(posts.length,1);assert.equal(posts[0].attemptId,attemptId);assert.deepEqual(posts[0].answers,{1:'B'});
   const draft=await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
   assert.equal(draft.deadline,leaseDeadline);assert.equal(draft.attemptId,attemptId);assert.deepEqual(draft.answers,{1:'B'});
   const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1,'Overflow '+dims);
   console.log('PASS',viewport,'wall clock jumps ignored, visible resync expires original lease, answers and deadline preserved');await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
