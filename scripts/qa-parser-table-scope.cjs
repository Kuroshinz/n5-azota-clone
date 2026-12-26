// Production localhost only, synthetic direct text input and existing exam draft.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09374'+tag;
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Table Scope',password:'QA-Source-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id,p=await ctx.newPage();let alerts=[];
  p.on('dialog',async d=>{if(d.type()==='alert')alerts.push(d.message());await d.accept();});
  const originalSource='Câu 1: QA first\nA. One\nB. Two\nBẢNG ĐÁP ÁN:\nCâu 1: B\nCâu 1: QA second\nA. First\nB. Second\nANSWER KEY: 1 A';
  const conflict='Câu 1: QA conflict A\nA. One\nB. Two\nCâu 1: QA conflict B\nA. First\nB. Second\nBẢNG ĐÁP ÁN:\n1 B';
  await p.goto(base+'/teacher/create');
  await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
  const source=p.getByLabel('Văn bản nguồn của đề thi');
  await source.fill(originalSource);
  const correct=p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true});
  await correct.nth(1).waitFor();assert.deepEqual(await correct.allInnerTexts(),['B','A']);
  await source.fill(conflict);
  await p.getByText('Chưa chọn phương án đúng.',{exact:true}).nth(1).waitFor();
  assert.equal(await correct.count(),0);
  await p.reload();await source.waitFor();assert.equal(await source.inputValue(),conflict);
  await p.getByText('Chưa chọn phương án đúng.',{exact:true}).nth(1).waitFor();
  assert.equal(await correct.count(),0);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  const id='qa-parser-table-scope-'+tag,q={id:1,type:'multiple_choice',score:10,content:'QA existing',rawText:'QA existing',options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'};
  r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[q]}}});assert.equal(r.status(),200,await r.text());
  const original=await prisma.exam.findUnique({where:{id}});
  await p.goto(base+'/teacher/edit/'+id);
  await p.getByTitle('Nạp lại hoặc bổ sung câu hỏi từ file Word, PDF hoặc TXT').click();
  const dlg=p.getByRole('dialog',{name:'Nạp câu hỏi từ tệp'});
  await dlg.getByRole('button',{name:'Dán nội dung trực tiếp'}).click();
  const input=dlg.locator('textarea'),apply=dlg.getByRole('button',{name:'Nạp 2 câu hỏi vào đề',exact:true});
  await input.fill(originalSource);await apply.waitFor();
  assert.equal(await input.inputValue(),originalSource);assert.equal(await apply.isEnabled(),true);
  await apply.click();await dlg.waitFor({state:'hidden'});
  assert.deepEqual(await prisma.exam.findUnique({where:{id}}),original);
  assert.deepEqual(await p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true}).allInnerTexts(),['A','B','A']);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'intermediate answer table retains both questions and scoped answers; duplicate numbering stays unselected after reload; edit appends both without server save');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
