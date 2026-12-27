// Real production localhost with disposable data only. Simulate server commit with lost acknowledgement.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09382'+tag,fullName:'QA Ack Timeout Teacher',password:'QA-Ack-12345'}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage(),questions=[{id:1,type:'multiple_choice',rawText:'QA',content:'QA ack question',score:10,options:[{key:'A',content:'Ack A'},{key:'B',content:'Ack B'}],correctAnswer:'A'}];
  for(const leave of [false,true]){
    const id='qa-ack-timeout-'+tag+(leave?'-leave':'-wait'),name='QA Ack '+tag;
    r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions}}});assert.equal(r.status(),200,await r.text());
    if(leave){const reg=await guest.request.post(base+'/api/auth/register',{data:{phone:'09385'+tag,fullName:name,password:'QA-Ack-12345'}});assert.equal(reg.status(),200,await reg.text());}
    await p.goto(base+'/exam/'+id);if(!leave)await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('Ack A',{exact:true}).click();
    const key=await p.evaluate(id=>Object.keys(sessionStorage).find(k=>k.startsWith('zenox:attempt:1:')&&JSON.parse(sessionStorage.getItem(k)).answers?.[1]==='A'&&!JSON.parse(sessionStorage.getItem(k)).submitted),id);
    const read=()=>p.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),key);
    const original=await read();let officialId,posts=0,release,seen,done;
    const hold=new Promise(resolve=>release=resolve),committed=new Promise(resolve=>seen=resolve),routeDone=new Promise(resolve=>done=resolve);
    await p.route('**/api/submissions',async route=>{
      try{posts++;const response=await route.fetch();assert.equal(response.status(),200,await response.text());officialId=(await response.json()).submission.id;seen();await hold;await route.fulfill({response}).catch(()=>{});}
      finally{done();}
    });
    await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const started=Date.now();await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();
    try{
      await committed;assert.equal(await prisma.submission.count({where:{examId:id}}),1);
      const pending=await read();assert.equal(pending.submitted,true);assert.deepEqual(pending.answers,original.answers);assert.equal(pending.attemptId,original.attemptId);
      if(leave){
        p.once('dialog',d=>d.accept());await p.getByTitle('Quay về Trang chủ').click();await p.waitForURL(base+'/');
      }else{
        await p.getByRole('button',{name:'Thử nộp lại',exact:true}).waitFor({timeout:18000});
        assert.ok(Date.now()-started>=10500,'deadline must not immediately fail normal acknowledgements');assert.deepEqual(await read(),pending);
      }
    }finally{release();await routeDone;}
    await p.unroute('**/api/submissions');
    if(leave){await p.waitForTimeout(600);assert.equal(p.url(),base+'/','late acknowledgement must not navigate after leaving');assert.equal((await read()).submitted,true);
      await p.goto(base+'/exam/'+id);await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).waitFor();}
    else{
      // A stalled read-only recovery request must also release its busy state,
      // without unlocking answers or losing the original signed sheet.
      let releaseRead,seenRead,doneRead;const holdRead=new Promise(resolve=>releaseRead=resolve),readSeen=new Promise(resolve=>seenRead=resolve),readDone=new Promise(resolve=>doneRead=resolve);
      await p.route('**/api/submissions/recover',async route=>{try{seenRead();await holdRead;await route.abort().catch(()=>{});}finally{doneRead();}});
      await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).click();
      try{await readSeen;assert.equal(await p.getByRole('button',{name:'Thử nộp lại',exact:true}).isDisabled(),true);
        await p.getByText('Chưa thể kiểm tra bài nộp. Hãy giữ bản nháp và thử lại.',{exact:true}).waitFor({timeout:18000});assert.equal(await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).isEnabled(),true);assert.deepEqual((await read()).answers,original.answers);
      }finally{releaseRead();await readDone;}
      await p.unroute('**/api/submissions/recover');
    }
    const proof=p.waitForResponse(r=>r.url().endsWith('/api/submissions/recover')&&r.request().method()==='POST');
    await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).click();r=await proof;assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).submissionId,officialId);
    await p.waitForURL('**/result/'+officialId);assert.equal(posts,1);assert.equal(await prisma.submission.count({where:{examId:id}}),1);assert.equal((await read()).attemptId,original.attemptId);
  }
  console.log('PASS',viewport,'stalled submit and recovery release after bounded wait; late acknowledgement after route exit cannot navigate; signed draft recovers one official grade');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
