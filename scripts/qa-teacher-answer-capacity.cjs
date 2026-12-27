// Disposable localhost: publication cannot exceed the already-existing student answer contract.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const teacher=await browser.newContext({viewport,serviceWorkers:'block'}),guest=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),title='QA capacity '+tag;
  let r=await teacher.request.post(base+'/api/auth/register',{data:{phone:'09388'+tag,fullName:'QA Capacity Teacher',password:'QA-Capacity-12345'}});assert.equal(r.status(),200,await r.text());const actor=(await r.json()).user.id;
  const huge='á'.repeat(16385),short={id:1,type:'short_answer',rawText:'QA',content:'QA Capacity',score:10,options:[],acceptedAnswers:[huge]};
  const make=(id,questions)=>({id,title:id,durationMinutes:20,totalQuestions:questions.length,isPublic:true,createdAt:new Date().toISOString(),questions});
  const tooMany=Array.from({length:5001},(_,i)=>({id:i+1,type:'multiple_choice',rawText:'QA',content:'QA',score:1,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}));
  for(const exam of [make('qa-capacity-key-'+tag,[short]),make('qa-capacity-count-'+tag,tooMany)]){
    r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),400,await r.text());assert.equal(await prisma.exam.count({where:{id:exam.id}}),0);
  }
  // Existing records remain readable/editable in metadata without altering question bytes.
  const historic='qa-capacity-historic-'+tag,raw=JSON.stringify([short]);
  await prisma.exam.create({data:{id:historic,title:historic,authorId:actor,isPublic:true,durationMinutes:20,totalQuestions:1,questionsJson:raw}});
  r=await teacher.request.put(base+'/api/exams/'+historic,{data:{title:historic+' renamed'}});assert.equal(r.status(),200,await r.text());assert.equal((await prisma.exam.findUnique({where:{id:historic}})).questionsJson,raw);
  const p=await teacher.newPage();await p.goto(base+'/teacher/create');
  await p.getByPlaceholder('Ví dụ: Đề kiểm tra giữa học kỳ 1 môn Toán 12').fill(title);await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
  await p.getByLabel('Văn bản nguồn của đề thi').fill('Câu 1: QA Capacity UI\nĐáp số: 12');
  const answer=p.getByPlaceholder('Ví dụ: 12,5; 25/2');await answer.fill(huge);
  const warning=p.getByText('Cần ít nhất một đáp án chấp nhận không vượt quá 16.384 ký tự để học sinh có thể nộp bài.',{exact:true});await warning.waitFor();assert.equal(await answer.inputValue(),huge);
  const publish=p.getByRole('button',{name:'Xuất bản đề',exact:true});let posts=0;p.on('request',x=>{if(x.url().endsWith('/api/exams')&&x.method()==='POST')posts++;});
  if(await publish.isEnabled()){await publish.click();await p.getByText('Hoàn tất các câu cần sửa trước khi xuất bản.',{exact:true}).waitFor();}
  assert.equal(posts,0);assert.equal(await prisma.exam.count({where:{authorId:actor}}),1);
  await answer.fill('12');await warning.waitFor({state:'hidden'});const sent=p.waitForResponse(x=>x.url().endsWith('/api/exams')&&x.request().method()==='POST');await publish.click();r=await sent;assert.equal(r.status(),200,await r.text());const exam=(await r.json()).exam;assert.deepEqual(exam.questions[0].acceptedAnswers,['12']);
  const s=await guest.newPage();await s.goto(base+'/exam/'+exam.id);await s.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill('QA Capacity Guest '+tag);await s.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();await s.locator('#question-1 input').fill('12');
  await s.getByRole('button',{name:'Nộp bài',exact:true}).click();const grade=s.waitForResponse(x=>x.url().endsWith('/api/submissions')&&x.request().method()==='POST');await s.getByRole('button',{name:'Xác nhận nộp bài'}).click();r=await grade;assert.equal(r.status(),200,await r.text());await s.waitForURL('**/result/**');
  const rows=await prisma.submission.findMany({where:{examId:exam.id}});assert.equal(rows.length,1);assert.equal(rows[0].score,10);
  console.log('PASS',viewport,'teacher review/API refuse unreachable answer and excessive papers; historical question bytes retained; corrected paper publishes and grades');
  await teacher.close();await guest.close();
 }
}finally{await browser.close();await prisma.$disconnect();}})().catch(e=>{console.error(e);process.exitCode=1});
