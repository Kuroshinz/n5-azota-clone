// Only disposable localhost, no production access.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0');
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone:'09380'+tag,fullName:'QA Parser Whitespace',password:'QA-Source-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id,p=await ctx.newPage();
  await p.goto(base+'/teacher/create');
  const raw='Câu 1: QA'+ ' '.repeat(250000)+'text\n*A. Yes\nB. No';
  await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
  const source=p.getByLabel('Văn bản nguồn của đề thi');await source.fill(raw);
  const selected=p.getByTitle('Đáp án đúng (Click để đổi)',{exact:true});await selected.waitFor();assert.equal(await selected.innerText(),'A');
  assert.equal(await source.inputValue(),raw);
  const response=await p.evaluate(async text=>{const start=performance.now();const r=await fetch('/api/exams',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rawText:text,isPublic:false})});return {status:r.status,body:await r.json(),elapsed:performance.now()-start};},raw);
  assert.equal(response.status,200);assert.ok(response.elapsed<10000,'server parse must complete within safe test deadline');
  assert.equal(response.body.exam.questions[0].correctAnswer,'A');
  assert.ok(response.body.exam.questions[0].content.includes(' '.repeat(250000)));
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),1);
  console.log('PASS',viewport,'long whitespace source preserves content in actual editor and authenticated local legacy parser returns correct answer without quadratic stall');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
