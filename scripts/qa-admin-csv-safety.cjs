// Disposable localhost database only; verify raw downloaded CSV does not contain active formula cells.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/zenox_qa_delete');
const prisma=new PrismaClient();
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const owner=await browser.newContext({viewport}),teacher=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-csv-'+tag,phone='09683'+tag,teacherPhone='09684'+tag;
   const register=async(ctx,phone,fullName)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password:'FakeLocal-12345'}});assert.equal(r.status(),200,await r.text());};
   await register(owner,phone,'QA CSV Owner');await prisma.user.update({where:{phone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:phone,password:'FakeLocal-12345'}});assert.equal(r.status(),200,await r.text());
   await register(teacher,teacherPhone,'@QA Author '+tag);
   const title='=1+1,"QA '+tag+'"';
   const exam={id,title,durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA CSV?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   r=await guest.request.post(base+'/api/submissions',{data:{examId:id,attemptId:require('node:crypto').randomUUID(),studentName:'=2+2,"QA Student '+tag+'"',studentPhone:'+1+1',answers:{1:'B'}}});assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).submission.score,0);
   const p=await owner.newPage();await p.goto(base+'/admin');await p.getByRole('button',{name:/^Đề thi/}).first().click();
   await p.getByText(title,{exact:true}).filter({visible:true}).first().waitFor();
   let pending=p.waitForEvent('download');await p.getByRole('button',{name:'Xuất danh sách (CSV)'}).click();let dl=await pending;assert.match(dl.suggestedFilename(),/Danh_Sach_De_Thi_Admin_.*\.csv$/);
   let csv=await fs.readFile(await dl.path(),'utf8');
   assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"\'=1+1,""QA '+tag+'"""'));assert.ok(csv.includes('"\'@QA Author '+tag+'"'));assert.ok(csv.includes('"\''+teacherPhone+'"'));
   assert.ok(!csv.includes(',"=1+1,'));
   await p.getByRole('button',{name:/^Bài nộp/}).first().click();
   await p.getByText('=2+2,"QA Student '+tag+'"',{exact:false}).filter({visible:true}).first().waitFor();
   pending=p.waitForEvent('download');await p.getByRole('button',{name:'Xuất bảng điểm (CSV)'}).click();dl=await pending;assert.match(dl.suggestedFilename(),/Bang_Diem_Toan_He_Thong_.*\.csv$/);
   csv=await fs.readFile(await dl.path(),'utf8');
   assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes('"\'=2+2,""QA Student '+tag+'"""'));assert.ok(csv.includes('"\'+1+1"'));assert.ok(csv.includes('"\'=1+1,""QA '+tag+'""",0,10'));assert.ok(csv.includes('Thiếu nhật ký'));
   assert.ok(!csv.includes(',"=2+2,'));assert.ok(!csv.includes(',"+1+1",'));
   const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Admin CSV overflow '+sw+' '+w);
   console.log('PASS',viewport,'downloaded admin exam and submission CSV safely escapes formulas, quotes, phone prefix, Unicode and preserves score');
   await owner.close();await teacher.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
