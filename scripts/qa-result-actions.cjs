// Actual production localhost, synthetic accounts and disposable PostgreSQL only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
 const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),student=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-result-actions-'+tag;
 const register=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'QA-ResultActions-12345'}});assert.equal(r.status(),200,await r.text());return {user:(await r.json()).user,cookie:(await ctx.cookies(base)).find(c=>c.name==='azota_token')};};
 const T=await register(teacher,'09736'+tag,'QA Action Teacher'),S=await register(student,'09737'+tag,'QA Action Student');
 const settings={showResultAfterSubmit:'score_and_answers'};
 const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),settings,questions:[{id:1,type:'multiple_choice',content:'QA action question',rawText:'QA',score:10,options:[{key:'A',content:'Correct A'},{key:'B',content:'Wrong B'}],correctAnswer:'A',explanation:'QA protected explanation'}]};
 let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
 r=await student.request.post(base+'/api/submissions',{data:{examId:id,attemptId:require('node:crypto').randomUUID(),answers:{1:'B'}}});assert.equal(r.status(),200,await r.text());const sub=(await r.json()).submission;
 const original=await prisma.submission.findUnique({where:{id:sub.id}});
 const result=await student.newPage(),rank=await student.newPage(),resultUrl=base+'/exam/'+id+'/result/'+sub.id,rankUrl=base+'/exam/'+id+'/leaderboard?highlight='+sub.id;
 const detail='/api/submissions/'+sub.id,ranking='/api/exams/'+id+'/leaderboard?highlight='+sub.id;
 const practice=result.getByRole('button',{name:/Luyện lại 1 câu sai/}).first(),certificate=result.getByRole('button',{name:/Giấy Chứng Nhận/}).first(),exportBtn=rank.getByRole('button',{name:'Xuất Excel/CSV'});
 const edit=async policy=>{const response=await teacher.request.put(base+'/api/exams/'+id,{data:{settings:{...settings,showResultAfterSubmit:policy}}});assert.equal(response.status(),200,await response.text());};
 let downloads=0;rank.on('download',()=>downloads++);
 await result.goto(resultUrl);await practice.waitFor();await rank.goto(rankUrl);await rank.getByText('Thứ hạng của bạn',{exact:true}).waitFor();
 // The teacher changes policy after both pages display published data.
 await edit('hidden');
 let pending=result.waitForResponse(r=>r.url().endsWith(detail));await practice.click();assert.equal((await pending).status(),200);
 await result.getByText('Kết quả được ẩn',{exact:true}).waitFor();assert.equal(await result.getByRole('heading',{name:'Luyện lại câu sai'}).count(),0);assert.equal(await result.getByText('QA protected explanation',{exact:true}).count(),0);
 pending=rank.waitForResponse(r=>r.url().endsWith(ranking));await exportBtn.click();assert.equal((await pending).status(),200);
 await rank.getByText('Giáo viên chưa công bố điểm số.',{exact:true}).waitFor();assert.equal(downloads,0);assert.equal(await exportBtn.isEnabled(),false);
 await edit('score_and_answers');await result.reload();await practice.waitFor();await rank.getByRole('button',{name:'Làm mới'}).click();await rank.getByText('Thứ hạng của bạn',{exact:true}).waitFor();
 // A new official row since load must appear in the fresh CSV, not a stale snapshot.
 r=await guest.request.post(base+'/api/submissions',{data:{examId:id,studentName:'QA Later CSV '+tag,answers:{1:'A'}}});assert.equal(r.status(),200,await r.text());
 const download=rank.waitForEvent('download');await exportBtn.click();const csv=await fs.readFile(await (await download).path(),'utf8');assert.ok(csv.includes('QA Later CSV '+tag));assert.equal(downloads,1);
 // A certificate already open in one tab must not print after identity changes.
 await certificate.click();const print=result.getByRole('button',{name:'In / Lưu Giấy Chứng Nhận (PDF)'});await print.waitFor();
 await result.evaluate(()=>{window.__qaPrints=0;window.print=()=>{window.__qaPrints++}});
 await student.addCookies([T.cookie]);pending=result.waitForResponse(r=>r.url().endsWith(detail));await print.click();let denied=await pending;assert.equal(denied.status(),409);assert.equal(denied.request().headers()['x-zenox-expected-user'],S.user.id);await result.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();assert.equal(await result.evaluate(()=>window.__qaPrints),0);assert.equal(await print.count(),0);
 pending=rank.waitForResponse(r=>r.url().endsWith(ranking));await exportBtn.click();denied=await pending;assert.equal(denied.status(),409);assert.equal(denied.request().headers()['x-zenox-expected-user'],S.user.id);await rank.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();assert.equal(downloads,1);assert.equal(await exportBtn.isEnabled(),false);
 await student.addCookies([S.cookie]);await result.getByRole('button',{name:'Thử tải lại kết quả'}).click();await practice.waitFor();await practice.click();await result.getByRole('heading',{name:'Luyện lại câu sai'}).waitFor();
 await rank.getByRole('button',{name:'Làm mới'}).click();await rank.getByText('Thứ hạng của bạn',{exact:true}).waitFor();
 for(const p of [result,rank]){const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);}
 assert.deepEqual(await prisma.submission.findUnique({where:{id:sub.id}}),original);assert.equal(await prisma.submission.count({where:{examId:id}}),2);
 console.log('PASS',viewport,'changed publication denies stale practice and CSV; fresh CSV contains later row, stale certificate print and CSV blocked after actor switch, recovery works, original grade unchanged');
 await Promise.all([teacher,student,guest].map(c=>c.close()));
}}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
