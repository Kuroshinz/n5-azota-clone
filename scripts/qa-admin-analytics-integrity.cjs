// Disposable local DB only; simulates historical damaged rows and confirms analytics never rewrites them.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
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
   const tag=String(viewport.width).padStart(5,'0'),id='qa-analytics-'+tag,phone='09681'+tag;
   const register=async(ctx,phone,fullName)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName,password:'FakeLocal-12345'}});assert.equal(r.status(),200,await r.text());};
   await register(owner,phone,'QA Analytics Owner');await prisma.user.update({where:{phone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:phone,password:'FakeLocal-12345'}});assert.equal(r.status(),200,await r.text());
   await register(teacher,'09682'+tag,'QA Analytics Teacher');
   const exam={id,title:id,durationMinutes:20,totalQuestions:2,isPublic:true,createdAt:new Date().toISOString(),questions:[
    {id:1,type:'multiple_choice',content:'QA multiple?',rawText:'QA',score:2,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'},
    {id:2,type:'short_answer',content:'QA short?',rawText:'QA',score:3,options:[],acceptedAnswers:['2.5']}]};
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   async function submit(answers){
    const data={examId:id,attemptId:require('node:crypto').randomUUID(),studentName:'QA analytics guest',answers};
    const res=await guest.request.post(base+'/api/submissions',{data});assert.equal(res.status(),200,await res.text());return (await res.json()).submission;
   }
   const partial=await submit({1:' a ',2:'wrong'});assert.equal(partial.score,2);assert.equal(partial.totalScore,5);
   const full=await submit({1:'A',2:'2,5'});assert.equal(full.score,5);
   const blank=await submit({});assert.equal(blank.score,0);
   const invalid=await submit({});await prisma.submission.update({where:{id:invalid.id},data:{score:9}});
   await prisma.submission.update({where:{id:full.id},data:{answersJson:'{bad json'}});
   const endpoint=base+'/api/admin/exams?id='+id+'&analytics=true';
   r=await teacher.request.get(endpoint);assert.equal(r.status(),403);
   r=await owner.request.get(endpoint);assert.equal(r.status(),200,await r.text());assert.match(r.headers()['cache-control'],/no-store/);
   const a=(await r.json()).analytics;
   assert.equal(a.totalSubmissions,4);assert.equal(a.scoreSampleCount,3);assert.equal(a.answersSampleCount,3);
   assert.equal(a.averageScore,4.67);assert.equal(a.highestScore,10);assert.equal(a.lowestScore,0);
   assert.equal(a.invalidScoreCount,1);assert.equal(a.unreadableAnswerCount,1);
   assert.deepEqual(a.scoreDistribution,{'0-2':1,'2-4':0,'4-6':1,'6-8':0,'8-10':1});
   assert.equal(a.questionStats[0].correctCount,1);assert.equal(a.questionStats[0].accuracy,33);assert.equal(a.questionStats[1].correctCount,0);
   const p=await owner.newPage();await p.goto(base+'/admin');await p.getByRole('button',{name:/^Đề thi/}).first().click();
   await p.getByText(id,{exact:true}).filter({visible:true}).first().waitFor();
   await p.locator('button[title="Phân tích phổ điểm & Độ khó câu hỏi"]:visible,button[title="Phổ điểm & Độ khó"]:visible').first().click();
   await p.getByText('1 lượt có dữ liệu câu trả lời không đọc được, không tính vào tỷ lệ đúng. Điểm đã ghi nhận không thay đổi.',{exact:true}).waitFor();
   await p.getByText('1 lượt có điểm/thang điểm không xác minh được, không tính vào phổ điểm.',{exact:true}).waitFor();
   await p.getByText('Thang điểm 10 · 3 lượt hợp lệ',{exact:true}).waitFor();
   await p.getByText('4.67',{exact:true}).waitFor();await p.getByText('1 / 3',{exact:true}).waitFor();
   const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Analytics overflow '+sw+' '+w);
   assert.equal((await prisma.submission.findUnique({where:{id:full.id}})).answersJson,'{bad json');
   assert.equal((await prisma.submission.findUnique({where:{id:invalid.id}})).score,9);
   console.log('PASS',viewport,'normalized scores, separate readable sample, blank counted, corrupt excluded honestly, original grade rows unchanged');
   await owner.close();await teacher.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
