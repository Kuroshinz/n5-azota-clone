// Disposable local fixture only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const db=new URL(process.env.DATABASE_URL);assert.equal(db.protocol,'postgresql:');assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/zenox_qa_classroom');assert.ok(db.port);assert.equal(db.search,'');assert.equal(db.hash,'');
async function enterRoom(page,trigger){
 await trigger.waitFor();
 const wasRoom=new URL(page.url()).searchParams.has('room');
 await trigger.click();
 if(!wasRoom){
   await page.locator('.zx-room-preflight').waitFor();
   assert.equal(await page.locator('.zd-side').isVisible(),false);
   await page.getByRole('button',{name:/^(Bắt đầu làm bài|Tiếp tục làm bài|Làm lại bài giao)$/}).click();
 }
}
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const [teacher,student,classmate]=await Promise.all([browser.newContext({viewport}),browser.newContext({viewport}),browser.newContext({viewport})]),tag=String(viewport.width).padStart(5,'0');
  async function register(ctx,phone,name){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'QA-Retake-12345'}});assert.equal(r.status(),200,await r.text());return (await r.json()).user;}
  await register(teacher,'09643'+tag,'QA Retake Teacher');const learner=await register(student,'09644'+tag,'QA Retake Student');
  async function post(ctx,data){const r=await ctx.request.post(base+route,{data});assert.equal(r.status(),200,await r.text());return r.json();}
  await post(teacher,{action:'set_role',role:'teacher'});await post(student,{action:'set_role',role:'student'});
  const created=await post(teacher,{action:'create_class',name:'QA Retake '+tag});
  const ws=await (await teacher.request.get(base+route)).json();
  const request=await post(student,{action:'request_join',joinCode:ws.classes.find(c=>c.id===created.id).join_code});
  await post(teacher,{action:'approve_join',requestId:request.requestId});
  const peer=await register(classmate,'09645'+tag,'QA Classmate');await post(classmate,{action:'set_role',role:'student'});
  const peerRequest=await post(classmate,{action:'request_join',joinCode:ws.classes.find(c=>c.id===created.id).join_code});await post(teacher,{action:'approve_join',requestId:peerRequest.requestId});
  const id='qa-classroom-retake-'+tag;
  const q={id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'};
  const r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[q]}}});assert.equal(r.status(),200,await r.text());
  const t=await teacher.newPage(),s=await student.newPage();
  await t.goto(base+'/classroom');await t.getByRole('navigation',{name:'Menu lớp học'}).getByRole('button',{name:'Giao bài tập, đề thi',exact:true}).click();
  await t.getByLabel('Đề của tôi').selectOption(id);
  await t.getByLabel('Số lượt làm',{exact:true}).selectOption('2');
  await t.getByRole('button',{name:'Giao đề',exact:true}).click();
  await t.getByText('Đã giao đề và lưu phiên bản cố định.',{exact:true}).waitFor();
  const assignment=(await (await teacher.request.get(base+route)).json()).owned.find(a=>a.title===id);
  assert.equal(assignment.attempt_limit,2);assert.equal(assignment.assigned_count,2);
  await s.goto(base+'/classroom');await enterRoom(s,s.getByRole('button',{name:'Bắt đầu bài giao',exact:true}));
  await s.locator('[data-zenox-taking-exam="true"]').waitFor();assert.equal(await s.locator('.zx-snow').isVisible(),false);
  assert.ok(new URL(s.url()).searchParams.get('room'));
  assert.equal(await s.locator('#classroom-assigned').count(),0);
  assert.equal(await s.locator('.zd-side').isVisible(),false);
  if(viewport.width<961)await s.getByRole('button',{name:'Mở danh sách câu hỏi'}).click();
 assert.ok(await s.getByRole('navigation',{name:'Điều hướng câu hỏi'}).isVisible());
 if(viewport.width<961)await s.getByRole('button',{name:'Đóng danh sách câu hỏi'}).click();
  assert.equal(await s.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).click();
  await s.getByRole('button',{name:'Tập trung từng câu'}).click();
 assert.equal(await s.getByRole('button',{name:'Tập trung từng câu'}).getAttribute('aria-pressed'),'true');
 await s.getByRole('button',{name:'Cỡ chữ lớn (115%)'}).click();
 await s.getByRole('button',{name:'Đánh dấu',exact:true}).click();
 if(viewport.width<961)await s.getByRole('button',{name:'Mở danh sách câu hỏi'}).click();
 await s.getByRole('button',{name:'Câu 1, đã xong, gắn cờ'}).click();
  assert.equal(await s.getByRole('progressbar',{name:'Số câu đã hoàn thành'}).getAttribute('value'),'1');
  await s.getByRole('button',{name:'Nộp bài giao'}).click();
  await s.getByText('Đã nộp: 10/10 điểm',{exact:true}).waitFor();
  assert.equal(new URL(s.url()).searchParams.has('room'),false);
  await enterRoom(s,s.getByRole('button',{name:'Làm lại bài giao'}));await s.locator('.zx-class-room [data-option-key="B"]').filter({hasText:'Chọn B'}).click();
  await s.getByRole('button',{name:'Nộp bài giao'}).click();
  await s.getByText('Đã nộp: 0/10 điểm',{exact:true}).waitFor();
  assert.equal(await s.getByRole('button',{name:'Làm lại bài giao'}).count(),0);
  await s.getByRole('button',{name:'Xem lịch sử lượt làm'}).click();await s.getByText('Lịch sử lượt làm',{exact:true}).waitFor();
  const history=await post(teacher,{action:'history',assignmentId:assignment.id,studentId:learner.id});
  assert.deepEqual(history.rows.map(x=>[x.attempt_no,x.score]),[[2,0],[1,10]]);
  await t.getByRole('navigation',{name:'Menu lớp học'}).getByRole('button',{name:'Bài giao và sổ điểm',exact:true}).click();await t.getByRole('button',{name:'Xem sổ điểm'}).click();await t.getByRole('button',{name:'Lịch sử 2 lượt'}).click();
  await t.getByText('Lịch sử lượt làm',{exact:true}).waitFor();
  console.log('PASS',viewport,'two classroom attempts in one tab, cap and teacher/student history');
  // Reproduce a real expired, unsubmitted attempt while an unlimited assignment is still open.
  await t.goto(base+'/classroom');await t.getByRole('navigation',{name:'Menu lớp học'}).getByRole('button',{name:'Giao bài tập, đề thi',exact:true}).click();await t.getByLabel('Đề của tôi').selectOption(id);
  await t.getByRole('group',{name:'Loại bài giao'}).getByRole('button',{name:/Ôn tập/}).click();
  assert.equal(await t.getByLabel('Số lượt làm',{exact:true}).count(),0);
  await t.getByText('Không giới hạn lượt làm cho mỗi học sinh',{exact:true}).waitFor();
  await t.getByLabel('Thời lượng mỗi lượt').fill('1');
  const past=new Date(Date.now()-5*60000-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
  await t.getByLabel('Mở bài',{exact:true}).fill(past);
  await t.getByRole('button',{name:'Giao bài ôn tập',exact:true}).click();
  await t.getByText('Đã giao đề và lưu phiên bản cố định.',{exact:true}).waitFor();
  const second=(await (await teacher.request.get(base+route)).json()).owned.find(a=>a.id!==assignment.id&&a.title===id);
  assert.ok(second);assert.equal(second.attempt_limit,null);assert.equal(second.assigned_count,2);
  const peerWorkspace=await (await classmate.request.get(base+route)).json();assert.equal(peerWorkspace.assigned.find(a=>a.id===second.id).status,'available');
  const {PrismaClient}=require('@prisma/client'),prisma=new PrismaClient(),expiredId=require('node:crypto').randomUUID();
  try{await prisma.$executeRawUnsafe("INSERT INTO zenox_assignment_attempts (id,assignment_id,user_id,started_at,deadline,attempt_no) VALUES ($1,$2,$3,now()-interval '3 minutes',now()-interval '2 minutes',1)",expiredId,second.id,learner.id);}
  finally{await prisma.$disconnect();}
  await s.goto(base+'/classroom');
  await enterRoom(s,s.getByRole('button',{name:'Bắt đầu lượt mới',exact:true}));
  await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).waitFor();
  const wsAfter=(await (await student.request.get(base+route)).json()).assigned.find(a=>a.id===second.id);
  assert.equal(wsAfter.attempt_no,2);
  const denied=await student.request.post(base+route,{data:{action:'start',assignmentId:second.id,retakeFrom:wsAfter.attempt_id}});assert.equal(denied.status(),409);
  const replay=await post(student,{action:'start',assignmentId:second.id,retakeFrom:expiredId});assert.equal(replay.attempt.id,wsAfter.attempt_id);
  await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).click();await s.getByRole('button',{name:'Nộp bài giao'}).click();
  await s.getByText('Đã nộp: 10/10 điểm',{exact:true}).last().waitFor();
  const expiredHistory=await post(teacher,{action:'history',assignmentId:second.id,studentId:learner.id});
  assert.deepEqual(expiredHistory.rows.map(x=>[x.attempt_no,x.score]),[[2,10],[1,null]]);
  // Practice stays in the available learning queue and can be repeated independently by both classmates.
  const practiceCard=s.locator('article[data-assignment-kind="practice"]');await practiceCard.waitFor();assert.equal(await practiceCard.getAttribute('data-assignment-group'),'todo');
  await s.getByRole('group',{name:'Loại bài học'}).getByRole('button',{name:/Ôn tập/}).click();assert.equal(await s.locator('article[data-assignment-kind="exam"]').count(),0);
  await enterRoom(s,practiceCard.getByRole('button',{name:'Ôn tập lại'}));await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).click();await s.getByRole('button',{name:'Nộp bài giao'}).click();await practiceCard.getByText('Đã nộp: 10/10 điểm',{exact:true}).waitFor();
  assert.equal((await post(teacher,{action:'history',assignmentId:second.id,studentId:learner.id})).rows.length,3);
  const peerStart=await post(classmate,{action:'start',assignmentId:second.id});assert.equal(peerStart.attempt.submitted,false);assert.equal((await post(teacher,{action:'history',assignmentId:second.id,studentId:peer.id})).rows.length,1);
  console.log('PASS',viewport,'practice type and exam filter, two classmates receive independent unlimited attempts');
  console.log('PASS',viewport,'expired unlimited assignment permits a fresh attempt, protects live attempt, preserves history');
  await teacher.close();await student.close();await classmate.close();
}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
