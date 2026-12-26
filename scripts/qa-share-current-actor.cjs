// Disposable local PostgreSQL only: verify stale actor and stale paper never reach the clipboard.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const a=await browser.newContext({viewport}),b=await browser.newContext({viewport}),tag=String(viewport.width).padStart(5,'0'),id='qa-share-current-'+tag;
 for(const [ctx,phone] of [[a,'09744'+tag],[b,'09745'+tag]]){
  const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Share Actor',password:'QA-ShareCurrent-12345'}});assert.equal(r.status(),200,await r.text());
 }
 const cookieA=(await a.cookies(base)).find(c=>c.name==='azota_token'),cookieB=(await b.cookies(base)).find(c=>c.name==='azota_token');assert.ok(cookieA&&cookieB);
 const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
 let r=await a.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
 const page=await a.newPage();await page.addInitScript(()=>{window.__qaCopied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__qaCopied.push(text)}}})});
 await page.goto(base+'/teacher/exams');await page.getByRole('heading',{name:id,exact:true}).waitFor();
 const failed=page.getByText('Không tải được danh sách đề.',{exact:false}),copied=()=>page.evaluate(()=>window.__qaCopied);
 const restore=async title=>{await a.addCookies([cookieA]);await page.getByRole('button',{name:'Thử lại'}).click();await page.getByRole('heading',{name:title,exact:true}).waitFor()};
 await a.addCookies([cookieB]);
 await page.getByRole('button',{name:'Chép link',exact:true}).click();await failed.waitFor();assert.deepEqual(await copied(),[]);assert.equal(await page.getByRole('heading',{name:id,exact:true}).count(),0);
 await restore(id);
 await page.getByTitle('Mã QR & Chia sẻ nâng cao').click();await page.getByRole('heading',{name:'Chia sẻ đề thi'}).waitFor();
 await page.getByText('Đề đang riêng tư. Học sinh chưa thể vào thi bằng mã, link hoặc QR này.',{exact:false}).waitFor();
 await a.addCookies([cookieB]);await page.getByRole('button',{name:'Sao chép',exact:true}).click();await failed.waitFor();assert.deepEqual(await copied(),[]);assert.equal(await page.getByRole('heading',{name:'Chia sẻ đề thi'}).count(),0);
 await restore(id);
 const old=(await (await a.request.get(base+'/api/exams/'+id)).json()).exam;
 const freshTitle=id+' updated';r=await a.request.put(base+'/api/exams/'+id,{data:{title:freshTitle,editRevision:old.editRevision}});assert.equal(r.status(),200,await r.text());
 await page.getByRole('button',{name:'Chép lời mời vào thi'}).click();await failed.waitFor();assert.deepEqual(await copied(),[]);
 await restore(freshTitle);await page.getByRole('button',{name:'Chép lời mời vào thi'}).click();await page.getByText('Đã chép lời mời',{exact:true}).waitFor();assert.equal((await copied()).length,1);assert.ok((await copied())[0].includes(freshTitle));
 await page.getByTitle('Mã QR & Chia sẻ nâng cao').click();await page.getByRole('heading',{name:'Chia sẻ đề thi'}).waitFor();
 await page.getByText('Đề đang riêng tư. Học sinh chưa thể vào thi bằng mã, link hoặc QR này.',{exact:false}).waitFor();
 await page.getByRole('button',{name:'Sao chép',exact:true}).click();await page.getByText('Đã chép!',{exact:true}).waitFor();assert.equal((await copied()).length,2);assert.match((await copied())[1],/\/exam\/code\//);
 await page.getByRole('button',{name:'Đóng',exact:true}).click();
 const current=(await (await a.request.get(base+'/api/exams/'+id)).json()).exam;
 r=await a.request.put(base+'/api/exams/'+id,{data:{isPublic:true,editRevision:current.editRevision}});assert.equal(r.status(),200,await r.text());
 await page.reload();await page.getByRole('heading',{name:freshTitle,exact:true}).waitFor();
 await page.getByTitle('Mã QR & Chia sẻ nâng cao').click();await page.getByRole('heading',{name:'Chia sẻ đề thi'}).waitFor();
 assert.equal(await page.getByText('Đề đang riêng tư. Học sinh chưa thể vào thi bằng mã, link hoặc QR này.',{exact:false}).count(),0);
 assert.equal(await prisma.submission.count({where:{examId:id}}),0);
 const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
 console.log('PASS',viewport,'share rejects stale actor/list/modal and stale revision, then copies current exam without submission writes');
 await a.close();await b.close();
}}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
