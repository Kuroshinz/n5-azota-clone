// Disposable local fixture only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const db=new URL(process.env.DATABASE_URL);assert.equal(db.protocol,'postgresql:');assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/zenox_qa_classroom');assert.ok(db.port);assert.equal(db.search,'');assert.equal(db.hash,'');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const [teacher,student]=await Promise.all([browser.newContext({viewport}),browser.newContext({viewport})]),tag=String(viewport.width).padStart(5,'0');
  async function register(ctx,phone,name){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'QA-Retake-12345'}});assert.equal(r.status(),200,await r.text());return (await r.json()).user;}
  await register(teacher,'09643'+tag,'QA Retake Teacher');const learner=await register(student,'09644'+tag,'QA Retake Student');
  async function post(ctx,data){const r=await ctx.request.post(base+route,{data});assert.equal(r.status(),200,await r.text());return r.json();}
  await post(teacher,{action:'set_role',role:'teacher'});await post(student,{action:'set_role',role:'student'});
  const created=await post(teacher,{action:'create_class',name:'QA Retake '+tag});
  const ws=await (await teacher.request.get(base+route)).json();
  const request=await post(student,{action:'request_join',joinCode:ws.classes.find(c=>c.id===created.id).join_code});
  await post(teacher,{action:'approve_join',requestId:request.requestId});
  const id='qa-classroom-retake-'+tag;
  const q={id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'};
  const r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[q]}}});assert.equal(r.status(),200,await r.text());
  const t=await teacher.newPage(),s=await student.newPage();
  await t.goto(base+'/classroom');
  await t.getByLabel('Đề của tôi').selectOption(id);
  await t.getByLabel('Số lượt làm',{exact:true}).selectOption('2');
  await t.getByRole('button',{name:'Giao đề',exact:true}).click();
  await t.getByText('Đã giao đề và lưu phiên bản cố định.',{exact:true}).waitFor();
  const assignment=(await (await teacher.request.get(base+route)).json()).owned.find(a=>a.title===id);
  assert.equal(assignment.attempt_limit,2);
  await s.goto(base+'/classroom');await s.getByRole('button',{name:'Bắt đầu bài giao',exact:true}).click();
  await s.locator('[data-zenox-taking-exam="true"]').waitFor();assert.equal(await s.locator('.zx-snow').isVisible(),false);
  await s.getByRole('radio',{name:'A. Chọn A'}).check();await s.getByRole('button',{name:'Nộp bài giao'}).click();
  await s.getByText('Đã nộp: 10/10 điểm',{exact:true}).waitFor();
  await s.getByRole('button',{name:'Làm lại bài giao'}).click();await s.getByRole('radio',{name:'B. Chọn B'}).check();
  await s.getByRole('button',{name:'Nộp bài giao'}).click();
  await s.getByText('Đã nộp: 0/10 điểm',{exact:true}).waitFor();
  assert.equal(await s.getByRole('button',{name:'Làm lại bài giao'}).count(),0);
  await s.getByRole('button',{name:'Xem lịch sử lượt làm'}).click();await s.getByText('Lịch sử lượt làm',{exact:true}).waitFor();
  const history=await post(teacher,{action:'history',assignmentId:assignment.id,studentId:learner.id});
  assert.deepEqual(history.rows.map(x=>[x.attempt_no,x.score]),[[2,0],[1,10]]);
  await t.getByRole('button',{name:'Xem sổ điểm'}).click();await t.getByRole('button',{name:'Lịch sử 2 lượt'}).click();
  await t.getByText('Lịch sử lượt làm',{exact:true}).waitFor();
  console.log('PASS',viewport,'two classroom attempts in one tab, cap and teacher/student history');
  await teacher.close();await student.close();
}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
