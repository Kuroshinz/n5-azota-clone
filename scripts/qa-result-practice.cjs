// Disposable localhost fixtures only; never run against production.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);
assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),student=await browser.newContext({viewport,serviceWorkers:'block'});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-practice-'+tag;
   for(const [ctx,phone] of [[teacher,'09533'+tag],[student,'09534'+tag]]){
    const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Practice '+phone,password:'LocalFake-98765'}});
    assert.equal(r.status(),200,await r.text());
   }
   const tf=(id,score)=>({id,score,type:'true_false',rawText:'QA',content:'Practice TF '+id,options:[],subItems:[{key:'a',content:'A',correctAnswer:true},{key:'b',content:'B',correctAnswer:false},{key:'c',content:'C',correctAnswer:true},{key:'d',content:'D',correctAnswer:false}]});
   const mc={id:1,score:1,type:'multiple_choice',rawText:'QA',content:'Practice MC',options:[{key:'A',content:'Practice correct choice'},{key:'B',content:'Practice wrong choice'}],correctAnswer:'A'};
   const exam={id,title:id,durationMinutes:20,totalQuestions:3,isPublic:true,createdAt:new Date().toISOString(),settings:{showResultAfterSubmit:'score_and_answers'},questions:[mc,tf(2,1),tf(3,.006)]};
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});
   assert.equal(r.status(),200,await r.text());
   r=await student.request.post(base+'/api/submissions',{data:{examId:id,attemptId:require('node:crypto').randomUUID(),answers:{1:'B',2:{a:true,b:false,c:false,d:true},3:{a:true,b:false,c:true,d:false}}}});
   assert.equal(r.status(),200,await r.text());
   const sub=(await r.json()).submission;
   assert.equal(sub.score,.26);assert.equal(sub.totalScore,2.01);
   const original=await prisma.submission.findUnique({where:{id:sub.id}});
   const page=await student.newPage();let posts=0;
   page.on('request',req=>{if(req.method()==='POST'&&req.url().endsWith('/api/submissions'))posts++});
   const overflow=async()=>{const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'horizontal overflow '+sw+'/'+w)};
   await page.goto(base+'/exam/'+id+'/result/'+sub.id);
   await page.getByText('ĐÚNG MỘT PHẦN (+0.25 đ)',{exact:true}).waitFor();
   await page.getByText('ĐÚNG (+0.006 đ)',{exact:true}).waitFor();
   await overflow();
   await page.getByRole('button',{name:/Luyện lại 2 câu sai/}).click();
   await page.getByRole('heading',{name:'Luyện lại câu sai'}).waitFor();
   assert.equal(await page.getByText('Practice TF 3',{exact:true}).count(),0);
   await page.getByText('Practice correct choice',{exact:true}).click();
   await page.getByRole('button',{name:'Kiểm tra câu trả lời'}).click();
   await page.getByRole('status').getByText(/Kết quả luyện tập: 1\/2 câu đúng/).waitFor();
   await overflow();
   await page.getByRole('button',{name:'Luyện tập lại'}).click();
   await page.getByRole('button',{name:'Kiểm tra câu trả lời'}).waitFor();
   await page.getByRole('button',{name:'Về kết quả chính thức'}).first().click();
   await page.getByText('ĐÚNG MỘT PHẦN (+0.25 đ)',{exact:true}).waitFor();
   await page.goto(base+'/exam/'+id+'?retry=true');
   await page.getByRole('heading',{name:'Luyện lại câu sai đã chuyển về trang kết quả'}).waitFor();
   assert.equal(await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).count(),0);
   await page.getByRole('button',{name:'Tải bản nháp đã lưu'}).waitFor();
   await overflow();
   assert.equal(posts,0);
   assert.equal(await prisma.submission.count({where:{examId:id}}),1);
   assert.deepEqual(await prisma.submission.findUnique({where:{id:sub.id}}),original);
   console.log('PASS',viewport,'partial and fractional review, wrong-only practice, reset and return, old retry blocked, no grade writes');
   await student.close();await teacher.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
