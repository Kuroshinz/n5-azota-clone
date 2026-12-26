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
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone:'09375'+tag,fullName:'QA Raw API',password:'QA-Source-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=(await r.json()).user.id,p=await ctx.newPage();
  await p.goto(base+'/teacher/create');
  const rejected=await p.evaluate(async()=>{const r=await fetch('/api/exams',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rawText:'X'.repeat(8*1024*1024+1),isPublic:false})});return {status:r.status,body:await r.json()};});
  assert.equal(rejected.status,413);assert.equal(rejected.body.success,false);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),0);
  const accepted=await p.evaluate(async()=>{const r=await fetch('/api/exams',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rawText:'Câu 1: QA raw test\n*A. Yes\nB. No',isPublic:false})});return {status:r.status,body:await r.json()};});
  assert.equal(accepted.status,200,JSON.stringify(accepted.body));assert.equal(accepted.body.exam.totalQuestions,1);
  assert.equal(await prisma.exam.count({where:{authorId:actor}}),1);
  console.log('PASS',viewport,'oversized legacy direct import rejected before creating exam; valid retry confirms one synthetic private exam');
  await ctx.close();
 }
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
