// Actual production localhost, synthetic local exam and disposable DB.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09735'+tag,fullName:'QA Receipt Teacher',password:'QA-Receipt-12345'}});assert.equal(r.status(),200,await r.text());
  const p=await guest.newPage();
  for(const recover of [false,true]){
    const id='qa-confirmed-receipt-'+tag+(recover?'-recover':'-new');
    const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),settings:{showResultAfterSubmit:'hidden'},questions:[{id:1,type:'multiple_choice',content:'QA Receipt?',rawText:'QA',score:10,options:[{key:'A',content:'Receipt A'},{key:'B',content:'Receipt B'}],correctAnswer:'A'}]};
    r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
    await p.goto(base+'/exam/'+id);await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Receipt Guest '+tag);
    await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await p.getByText('Receipt A',{exact:true}).click();
    const draft=()=>p.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('zenox:attempt:1:')).map(k=>JSON.parse(sessionStorage.getItem(k))));
    await p.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('zenox:attempt:1:')&&JSON.parse(sessionStorage.getItem(k)).answers?.[1]==='A'));
    let open;const hold=new Promise(resolve=>open=resolve);
    const resultPattern='**/exam/'+id+'/result/**';
    await p.route(resultPattern,async route=>{await hold;return route.continue()});
    let officialId,posts=0;
    await p.route('**/api/submissions',async route=>{
      if(route.request().method()!=='POST')return route.continue();
      posts++;const committed=await route.fetch();assert.equal(committed.status(),200,await committed.text());officialId=(await committed.json()).submission.id;
      if(recover)return route.fulfill({status:503,json:{success:false,error:'QA lost acknowledgement'}});
      return route.fulfill({response:committed});
    });
    await p.getByRole('button',{name:'Nộp bài',exact:true}).click();const submit=p.waitForResponse(r=>r.url().endsWith('/api/submissions')&&r.request().method()==='POST');await p.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await submit;assert.equal(r.status(),recover?503:200);
    let pendingDraft;
    if(recover){
      await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).waitFor();pendingDraft=await draft();assert.equal(pendingDraft.length,1);assert.equal(pendingDraft[0].submitted,true);
      const proof=p.waitForResponse(r=>r.url().endsWith('/api/submissions/recover')&&r.request().method()==='POST');
      await p.getByRole('button',{name:'Kiểm tra bài đã nộp'}).click();r=await proof;assert.equal(r.status(),200,await r.text());
    }
    try{
      await p.getByRole('heading',{name:'Bài thi đã được nộp',exact:true}).waitFor();
      assert.equal(await p.getByRole('button',{name:'Nộp bài',exact:true}).count(),0);
      const link=p.getByRole('link',{name:'Mở kết quả',exact:true});assert.equal(await link.getAttribute('href'),'/exam/'+id+'/result/'+officialId);
      const rows=await prisma.submission.findMany({where:{examId:id}});assert.equal(rows.length,1);assert.equal(rows[0].id,officialId);assert.equal(rows[0].score,10);assert.equal(posts,1);
      if(recover)assert.deepEqual(await draft(),pendingDraft);else assert.deepEqual(await draft(),[]);
      const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
      // The fallback is a real document link, independent of a slow client navigation.
      const navigation=p.waitForRequest(req=>req.isNavigationRequest()&&req.url().includes('/result/'+officialId));const click=link.click({noWaitAfter:true});await navigation;open();await click;
      await p.waitForURL('**/result/'+officialId);await p.getByText('Kết quả được ẩn',{exact:true}).waitFor();
      assert.equal(await prisma.submission.count({where:{examId:id}}),1);assert.equal(posts,1);
    }finally{open()}
    await p.unroute(resultPattern);await p.unroute('**/api/submissions');
  }
  console.log('PASS',viewport,'confirmed and recovered receipts shown during blocked result navigation; one official submission, hidden results stay hidden, recovery draft retained; real fallback link');
  await teacher.close();await guest.close();
}}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
