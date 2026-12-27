// Disposable local DB and generated silent PCM only. Verify frozen controls during uncertain submission.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
const pcm=Buffer.alloc(44+16000*20);pcm.write('RIFF',0);pcm.writeUInt32LE(pcm.length-8,4);pcm.write('WAVEfmt ',8);pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(8000,24);pcm.writeUInt32LE(16000,28);pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);pcm.write('data',36);pcm.writeUInt32LE(pcm.length-44,40);
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-frozen-sheet-'+tag;
  const audioUrl=base+'/qa-frozen-sheet.wav';await guest.route(audioUrl,route=>route.fulfill({status:200,contentType:'audio/wav',body:pcm}));
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09381'+tag,fullName:'QA Frozen Sheet Teacher',password:'QA-Frozen-12345'}});assert.equal(r.status(),200,await r.text());
  const questions=[
    {id:1,type:'multiple_choice',rawText:'QA',content:'QA frozen MC',score:4,options:[{key:'A',content:'Frozen A'},{key:'B',content:'Frozen B'}],correctAnswer:'A',audioUrl,audioPlayLimit:2},
    {id:2,type:'true_false',rawText:'QA',content:'QA frozen TF',score:3,options:[],subItems:['a','b','c','d'].map((key,i)=>({key,content:'Frozen '+key,correctAnswer:i%2===0}))},
    {id:3,type:'short_answer',rawText:'QA',content:'QA frozen short',score:3,options:[],acceptedAnswers:['12']},
  ];
  r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:3,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();
  const enter=async()=>{await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Freeze '+tag);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.locator('#question-1').waitFor();};
  await p.goto(base+'/exam/'+id);await enter();
  const q1=p.locator('#question-1'),q2=p.locator('#question-2'),q3=p.locator('#question-3');
  await q1.getByText('Frozen A',{exact:true}).click();await q1.getByRole('button',{name:'Đánh dấu',exact:true}).click();
  const tf=q2.getByRole('button',{name:/^(Đúng|Sai)$/});for(const i of [0,3,4,7])await tf.nth(i).click();
  await q3.locator('input').fill('12');
  await q1.locator('audio').evaluate(async el=>{window.qaFrozenAudio=el;await el.play();});
  const key=await p.evaluate(()=>Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:')));
  const read=()=>p.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),key);
  const original=await read(),posts=[];let release,seen;
  const requestSeen=new Promise(resolve=>seen=resolve);
  const held=new Promise(resolve=>release=resolve);
  await p.route('**/api/submissions',async route=>{posts.push(route.request().postDataJSON());seen();await held;return route.fulfill({status:503,json:{success:false,error:'QA unconfirmed'}});});
  await p.getByRole('button',{name:'Nộp bài',exact:true}).click();await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();
  await p.getByText('Bài làm đã được khóa để nộp. Vui lòng chờ máy chủ xác nhận.',{exact:true}).waitFor();
  const frozen=async()=>{
    assert.equal(await q1.getByRole('button',{name:/Frozen B/}).isDisabled(),true);
    assert.equal(await q1.getByRole('button',{name:'Đã đánh dấu'}).isDisabled(),true);
    for(const b of await tf.all())assert.equal(await b.isDisabled(),true);
    assert.equal(await q3.locator('input').isDisabled(),true);assert.equal(await q3.locator('input').inputValue(),'12');
    assert.equal(await q1.locator('audio').count(),0);await q1.getByText('Bài làm đã khóa, không thể nghe tiếp.',{exact:true}).waitFor();
    const current=await read();assert.equal(current.submitted,true);assert.deepEqual(current.answers,original.answers);assert.deepEqual(current.flags,original.flags);assert.equal(current.attemptId,original.attemptId);
  };
  try{await requestSeen;await frozen();assert.equal(await p.evaluate(()=>window.qaFrozenAudio.paused),true);assert.equal(posts.length,1);assert.deepEqual(posts[0].answers,original.answers);}
  finally{release();}
  await p.getByRole('button',{name:'Thử nộp lại',exact:true}).waitFor();await frozen();
  await p.reload();await enter();await p.getByRole('button',{name:'Thử nộp lại',exact:true}).waitFor();await frozen();
  await p.getByRole('button',{name:'Tập trung từng câu',exact:true}).evaluate(el=>el.click());await q2.waitFor({state:'hidden'});
  assert.equal(await q1.getByRole('button',{name:/Frozen B/}).isDisabled(),true);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  await p.unroute('**/api/submissions');const pending=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');await p.getByRole('button',{name:'Thử nộp lại',exact:true}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual(r.request().postDataJSON().answers,original.answers);assert.equal(r.request().postDataJSON().attemptId,original.attemptId);
  await p.waitForURL('**/result/**');const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'answer controls and listening freeze during pending/failed submission, reload and single mode; retry preserves exact answer sheet and one grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
