// Production localhost UI with only synthetic clock/API responses.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),version='c'.repeat(64);
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
  const exam={id:'qa-clock-monotonic',title:'QA monotonic clock',durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA monotonic question',score:10,options:[{key:'A',content:'Clock A'},{key:'B',content:'Clock B'}]}]};
  let hold=false,heldResolve,releaseResolve,shift=0,leaseDeadline=0,attemptId='',starts=0;
  const held=new Promise(r=>heldResolve=r),release=new Promise(r=>releaseResolve=r);
  const posts=[];
  await ctx.route('**/api/**',async route=>{
   const path=new URL(route.request().url()).pathname,reply=(data,status=200)=>route.fulfill({status,json:data});
   if(path==='/api/auth/me')return reply({success:false},401);
   if(path==='/api/exams/'+exam.id){
    const stamp=Date.now()+shift;
    if(hold){hold=false;heldResolve();await release;}
    return reply({success:true,exam,examVersion:version,serverNow:stamp});
   }
   if(path==='/api/exams/'+exam.id+'/attempt'){
    starts++;attemptId=route.request().postDataJSON().attemptId;const now=Date.now();leaseDeadline=now+120000;
    return reply({success:true,examId:exam.id,attemptId:route.request().postDataJSON().attemptId,examVersion:version,userId:null,attemptToken:now+'.'+leaseDeadline+'.'+version,policy:{durationMinutes:exam.durationMinutes,shuffleQuestions:!!exam.settings?.shuffleQuestions,shuffleOptions:!!exam.settings?.shuffleOptions,enableProctoring:!!exam.settings?.enableProctoring,maxViolations:exam.settings?.maxViolations??3},serverNow:now,deadline:leaseDeadline});
   }
   if(path==='/api/submissions'&&route.request().method()==='POST'){posts.push(route.request().postDataJSON());return reply({success:false,error:'Synthetic network error'},503);}
   return reply({success:false},404);
  });
  const p=await ctx.newPage();await p.goto(base+'/exam/'+exam.id);
  await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Clock');
  await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();
  await p.getByText('Clock A',{exact:true}).click();
  const timer=p.getByRole('timer',{name:'Thời gian còn lại'});
  const seconds=async()=>{const [m,s]=(await timer.innerText()).trim().split(':').map(Number);assert.ok(Number.isFinite(m)&&Number.isFinite(s));return m*60+s;};
  const before=await seconds();hold=true;
  await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await held;
  // While one genuine sample is delayed, the elapsed clock continues normally.
  await p.waitForTimeout(3600);
  const during=await seconds();assert.ok(during<=before-3);
  const response=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/exams/'+exam.id);
  releaseResolve();await response;
  await p.waitForTimeout(250);
  const after=await seconds();assert.ok(after<=during,'Delayed server timestamp rewound the clock: '+during+' -> '+after);
  assert.equal(starts,1);assert.equal(posts.length,0);
  await p.getByText('Clock B',{exact:true}).click();
  shift=180000;await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await p.getByRole('button',{name:'Thử nộp lại',exact:true}).waitFor({timeout:10000});
  assert.equal(posts.length,1);assert.deepEqual(posts[0].answers,{1:'B'});assert.equal(posts[0].attemptId,attemptId);
  const draft=await p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k)))[0]);
  assert.equal(draft.deadline,leaseDeadline);assert.deepEqual(draft.answers,{1:'B'});
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'delayed verified server timestamp cannot rewind countdown; newer forward sample collects exact original attempt once');
  await ctx.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
