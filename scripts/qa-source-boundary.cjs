// Production localhost only, synthetic direct text input and existing exam draft.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
const oversizedInput=locator=>locator.evaluate(el=>{
  // Simulate an oversized direct paste without transferring millions of
  // fixture bytes through the browser protocol. This is not real user data.
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'A'.repeat(8*1024*1024+1));
  el.dispatchEvent(new Event('input',{bubbles:true}));
});
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09769'+tag;
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Source Boundary',password:'QA-Source-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id,p=await ctx.newPage();let alerts=[];
  p.on('dialog',async d=>{if(d.type()==='alert')alerts.push(d.message());await d.accept();});
  const originalSource='Câu 1: QA H2O + CO2?\n*A. Đúng\nB. Sai';
  await p.goto(base+'/teacher/create');
  await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
  const source=p.getByLabel('Văn bản nguồn của đề thi');
  await source.fill(originalSource);
  await oversizedInput(source);
  assert.equal(alerts.length,1);assert.match(alerts[0],/8 triệu/);assert.equal(await source.inputValue(),originalSource);
  await p.reload();await source.waitFor();assert.equal(await source.inputValue(),originalSource);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  const id='qa-source-boundary-'+tag,q={id:1,type:'multiple_choice',score:10,content:'QA existing',rawText:'QA existing',options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'};
  r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[q]}}});assert.equal(r.status(),200,await r.text());
  const original=await prisma.exam.findUnique({where:{id}});
  await p.goto(base+'/teacher/edit/'+id);
  await p.getByTitle('Nạp lại hoặc bổ sung câu hỏi từ file Word, PDF hoặc TXT').click();
  const dlg=p.getByRole('dialog',{name:'Nạp câu hỏi từ tệp'});
  await dlg.getByRole('button',{name:'Dán nội dung trực tiếp'}).click();
  const input=dlg.locator('textarea'),apply=dlg.getByRole('button',{name:'Nạp 1 câu hỏi vào đề',exact:true});
  await input.fill(originalSource);await oversizedInput(input);
  await dlg.getByText(/8 triệu ký tự/).waitFor();
  assert.equal(await input.inputValue(),originalSource);assert.equal(await apply.isDisabled(),true);
  await dlg.getByRole('button',{name:'Dùng nội dung trước'}).click();
  assert.equal(await apply.isEnabled(),true);
  await apply.click();await dlg.waitFor({state:'hidden'});
  assert.deepEqual(await prisma.exam.findUnique({where:{id}}),original);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'oversized direct source rejected without truncation; exact source restored, edit retains preview and requires explicit reuse, no automatic save');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
