// Disposable localhost only. This regression is prepared but not yet executed.
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const { PrismaClient }=require('@prisma/client');
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const db=new URL(process.env.DATABASE_URL);
assert.equal(db.protocol,'postgresql:');assert.equal(db.hostname,'127.0.0.1');
assert.ok(db.port);assert.equal(db.pathname,'/zenox_qa_delete');assert.equal(db.search,'');assert.equal(db.hash,'');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
const prisma=new PrismaClient();
(async()=>{
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try{
    for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
      const teacher=await browser.newContext({viewport,serviceWorkers:'block'});
      const guest=await browser.newContext({viewport,serviceWorkers:'block'});
      const tag=String(viewport.width).padStart(5,'0'),id='qa-practice-same-tab-'+tag;
      let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09387'+tag,fullName:'QA Practice Teacher',password:'QA-Practice-12345'}});
      assert.equal(r.status(),200,await r.text());
      const questions=[{id:1,type:'multiple_choice',rawText:'QA',content:'QA practice',score:10,options:[{key:'A',content:'First answer'},{key:'B',content:'Second answer'}],correctAnswer:'A'}];
      r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,isPublic:true,createdAt:new Date().toISOString(),durationMinutes:20,totalQuestions:1,questions,settings:{enableProctoring:false}}}});
      assert.equal(r.status(),200,await r.text());
      const page=await guest.newPage();
      await page.goto(base+'/exam/'+id);
      async function begin(name){await page.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);await page.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();}
      async function submit(answer){await page.getByText(answer,{exact:true}).click();await page.getByRole('button',{name:'Nộp bài',exact:true}).click();await page.getByRole('button',{name:'Xác nhận nộp bài'}).click();await page.waitForURL('**/result/**');return page.url();}
      const name='QA Practice '+tag;
      await begin(name);const first=await submit('First answer');
      assert.equal(await prisma.submission.count({where:{examId:id}}),1);
      await page.getByRole('link',{name:'Làm lại đề',exact:true}).click();
      await page.waitForURL('**/exam/'+id+'?practiceFrom=*');
      assert.equal(guest.pages().length,1);
      await begin(name);
      // Reloading must resume the new slot, not reopen the first grade.
      await page.getByText('Second answer',{exact:true}).click();
      await page.reload();
      await begin(name);
      const second=await submit('Second answer');
      assert.notEqual(first,second);
      const grades=await prisma.submission.findMany({where:{examId:id}});
      assert.equal(grades.length,2);assert.deepEqual(grades.map(x=>x.score).sort((a,b)=>a-b),[0,10]);
      await teacher.close();await guest.close();
      console.log('PASS',viewport,'two completed practice grades in one tab, reload isolated');
    }
  }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
