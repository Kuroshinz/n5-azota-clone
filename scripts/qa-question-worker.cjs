// Disposable localhost only: actual parser worker and cancellation in edit import.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),id='qa-question-worker-'+tag;
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone:'09376'+tag,fullName:'QA Question Worker',password:'QA-Worker-12345'}});assert.equal(r.status(),200,await r.text());
  const q={id:1,type:'multiple_choice',score:10,content:'QA existing',rawText:'QA existing',options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'};
  r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[q]}}});assert.equal(r.status(),200,await r.text());
  const original=await prisma.exam.findUnique({where:{id}}),p=await ctx.newPage();
  p.on('dialog',d=>d.accept());
  await p.addInitScript(()=>{
    const Native=window.Worker;window.qaQuestion={created:0,terminated:0,hold:true,held:0};
    window.Worker=class extends Native{
      constructor(url,options){super(url,options);this.qa=options?.name==='zenox-question-parser';if(this.qa)window.qaQuestion.created++;}
      postMessage(...args){if(this.qa&&window.qaQuestion.hold){window.qaQuestion.held++;return;}return super.postMessage(...args);}
      terminate(){if(this.qa)window.qaQuestion.terminated++;return super.terminate();}
    };
  });
  await p.goto(base+'/teacher/edit/'+id);
  await p.getByTitle('Nạp lại hoặc bổ sung câu hỏi từ file Word, PDF hoặc TXT').click();
  const dlg=p.getByRole('dialog',{name:'Nạp câu hỏi từ tệp'});
  await dlg.getByRole('button',{name:'Dán nội dung trực tiếp'}).click();
  const source=dlg.locator('textarea'),prior='Câu 1: QA prior\n*A. Yes\nB. No';
  await source.fill(prior);
  await dlg.getByRole('button',{name:'Tải tệp tin lên'}).click();
  const file={name:'qa-worker.txt',mimeType:'text/plain',buffer:Buffer.from('Câu 1: QA new worker\nA. No\n*B. Yes')};
  await dlg.locator('input[type=file][accept*=\".docx\"]').setInputFiles(file);
  await p.waitForFunction(()=>window.qaQuestion.held===1);
  assert.equal(await dlg.getByRole('button',{name:'Nạp 1 câu hỏi vào đề',exact:true}).isDisabled(),true);
  await dlg.getByRole('button',{name:'Hủy đọc tệp'}).click();
  assert.deepEqual(await p.evaluate(()=>[window.qaQuestion.created,window.qaQuestion.terminated]),[1,1]);
  await dlg.getByRole('button',{name:'Dán nội dung trực tiếp'}).click();assert.equal(await source.inputValue(),prior);
  await dlg.getByRole('button',{name:'Tải tệp tin lên'}).click();await p.evaluate(()=>window.qaQuestion.hold=false);
  await dlg.locator('input[type=file][accept*=\".docx\"]').setInputFiles(file);
  await dlg.getByText('qa-worker.txt',{exact:true}).waitFor();
  assert.deepEqual(await p.evaluate(()=>[window.qaQuestion.created,window.qaQuestion.terminated]),[2,2]);
  await dlg.getByRole('button',{name:'Dán nội dung trực tiếp'}).click();assert.ok((await source.inputValue()).includes('QA new worker'));
  await dlg.getByRole('button',{name:'Nạp 1 câu hỏi vào đề',exact:true}).click();await dlg.waitFor({state:'hidden'});
  assert.deepEqual(await prisma.exam.findUnique({where:{id}}),original);
  assert.equal(await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).last().innerText(),'B');
  console.log('PASS',viewport,'actual question parser worker cancels held file analysis, retains previous preview; next file succeeds and appends without saving');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
