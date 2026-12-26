const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-share-copy-'+tag;
 let r=await ctx.request.post(base+'/api/auth/register',{data:{phone:'09743'+tag,fullName:'QA Share Copy',password:'QA-ShareCopy-12345'}});assert.equal(r.status(),200,await r.text());
 const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
 r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
 const page=await ctx.newPage();await page.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('Denied'))}})});
 let qrRequests=0;await page.route('https://api.qrserver.com/**',route=>{qrRequests++;return route.abort()}); // Do not transmit fixture links.
 await page.goto(base+'/teacher/exams');await page.getByText(id,{exact:true}).waitFor();await page.getByTitle('Mã QR & Chia sẻ nâng cao').click();await page.getByRole('heading',{name:'Chia sẻ đề thi'}).waitFor();
 assert.equal(qrRequests,0);assert.equal(await page.getByAltText('QR Code vào phòng thi').count(),0);
 await page.getByRole('button',{name:'Sao chép mã',exact:true}).click();await page.getByRole('alert').filter({hasText:'Trình duyệt không cho phép sao chép'}).waitFor();assert.ok((await page.getByLabel('Nội dung chia sẻ cần sao chép').inputValue()).length);
 await page.getByRole('button',{name:'Sao chép',exact:true}).click();await page.waitForFunction(()=>document.querySelector('input[aria-label="Nội dung chia sẻ cần sao chép"]')?.value.includes('/exam/'));assert.equal(await page.getByText('Đã chép!',{exact:true}).count(),0);
 await page.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{}}})});
 await page.getByRole('button',{name:'Sao chép',exact:true}).click();await page.getByText('Đã chép!',{exact:true}).waitFor();assert.equal(await page.getByLabel('Nội dung chia sẻ cần sao chép').count(),0);
 await page.getByRole('button',{name:'Tạo mã QR'}).click();await page.getByText('Không tải được mã QR.',{exact:false}).waitFor();assert.equal(qrRequests,1);
 const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
 assert.equal(await prisma.submission.count({where:{examId:id}}),0);
 console.log('PASS',viewport,'share clipboard denied gives manual copy without false success; QR requests only after explicit action and outage fallback');
 await ctx.close();
}}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
