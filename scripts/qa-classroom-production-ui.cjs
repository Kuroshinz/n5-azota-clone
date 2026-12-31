// Local disposable PostgreSQL only. No real classes or identities.
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3107);
const route='/api/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const dbUrl=new URL(process.env.DATABASE_URL);
assert.equal(dbUrl.protocol,'postgresql:');assert.equal(dbUrl.hostname,'127.0.0.1');
assert.ok(dbUrl.port);assert.equal(dbUrl.pathname,'/zenox_qa_classroom');
assert.equal(dbUrl.search,'');assert.equal(dbUrl.hash,'');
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
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const contexts=await Promise.all(Array.from({length:3},()=>browser.newContext({viewport,timezoneId:'Asia/Ho_Chi_Minh'})));
   const [teacher,student,outsider]=contexts;
   const tag=String(viewport.width).padStart(5,'0');
   const phone='09812'+tag;
   async function register(ctx,p,name){
    const r=await ctx.request.post(base+'/api/auth/register',{data:{phone:p,fullName:name,password:'LocalFake-123456'}});
    assert.equal(r.status(),200,await r.text());return (await r.json()).user;
   }
   await register(teacher,'09811'+tag,'QA Class Teacher');
   await register(student,phone,'QA Class Student');
   const outsiderUser=await register(outsider,'09813'+tag,'QA Outsider');
   const id='qa-classroom-ui-'+tag;
   const question={id:1,type:'multiple_choice',rawText:'PRIVATE_IMPORT_METADATA',teacherMetadata:'PRIVATE_QUESTION_METADATA',content:'Câu hỏi giao đề QA? $x^2$',score:10,options:[{key:'A',content:'Chọn A',teacherMetadata:'PRIVATE_OPTION_METADATA'},{key:'B',content:'Chọn B'}],correctAnswer:'A'};
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[question]};
   const t=await teacher.newPage(),s=await student.newPage(),o=await outsider.newPage();
   await Promise.all([t,s,o].map(page=>page.goto(base+'/classroom')));
   for(const [page,role] of [[t,'Giáo viên'],[s,'Học sinh'],[o,'Học sinh']]){
    await page.getByRole('button',{name:role,exact:true}).click();
    await page.getByRole('button',{name:'Xác nhận vai trò',exact:true}).click();
    await page.getByText('Đã xác nhận vai trò Classroom.',{exact:true}).waitFor();
   }
   let r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const unsupported={...exam,id:id+'-unsupported',title:id+'-unsupported',settings:{enableProctoring:true}};
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:unsupported}});assert.equal(r.status(),200,await r.text());
   assert.equal(await t.getByLabel('Mã tham gia lớp').count(),0);
   assert.equal(await s.getByLabel('Tên lớp',{exact:true}).count(),0);
   const roleBlocked=await student.request.post(base+route,{data:{action:'create_class',name:'Forbidden'}});
   assert.equal(roleBlocked.status(),403);
   const immutable=await teacher.request.post(base+route,{data:{action:'set_role',role:'student'}});
   assert.equal(immutable.status(),409);
   assert.equal((await (await teacher.request.get(base+route)).json()).role,'teacher');
   await t.getByLabel('Tên lớp',{exact:true}).fill('QA Lớp '+tag);
   const wait=(page,action)=>page.waitForResponse(res=>res.url().endsWith(route)&&res.request().method()==='POST'&&res.request().postDataJSON().action===action);
   let pending=wait(t,'create_class');await t.getByRole('button',{name:'Tạo lớp',exact:true}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());const classId=(await r.json()).id;
   await t.getByText('Đã tạo lớp.',{exact:true}).waitFor();
   const codeField=t.getByLabel('Mã lớp để chia sẻ');
   const original=await codeField.inputValue();assert.notEqual(original,classId);assert.match(original,/^[0-9a-f-]{36}$/);
   t.once('dialog',d=>d.accept());
   pending=wait(t,'rotate_join_code');await t.getByRole('button',{name:'Đổi mã tham gia'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());await t.getByText('Đã tạo mã tham gia mới.',{exact:true}).waitFor();
   let joinCode=await codeField.inputValue();assert.notEqual(joinCode,original);
   r=await outsider.request.post(base+route,{data:{action:'request_join',joinCode:original}});assert.equal(r.status(),200);assert.equal((await r.json()).requestId,null);
   await s.getByLabel('Mã tham gia lớp').fill(joinCode);
   pending=wait(s,'request_join');await s.getByRole('button',{name:'Gửi yêu cầu tham gia'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());const requestId=(await r.json()).requestId;
   await s.getByText(/QA Lớp .* · Chờ duyệt/).waitFor();
   const deniedApprove=await outsider.request.post(base+route,{data:{action:'approve_join',requestId}});assert.equal(deniedApprove.status(),403);
   await t.getByRole('button',{name:'Làm mới danh sách'}).click();
   await t.getByRole('button',{name:'Duyệt tham gia'}).waitFor();
   assert.equal(await t.getByRole('button',{name:'Bỏ khỏi lớp'}).count(),0);
   pending=wait(t,'approve_join');await t.getByRole('button',{name:'Duyệt tham gia'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());await t.getByText('Đã duyệt học sinh vào lớp.',{exact:true}).waitFor();
   const memberSearch=t.getByRole('searchbox',{name:'Tìm học sinh trong lớp'});await memberSearch.fill('khong co ten');
   await t.getByText('Không tìm thấy học sinh.',{exact:true}).waitFor();assert.equal(await t.getByRole('button',{name:'Bỏ khỏi lớp'}).count(),0);
   await memberSearch.fill('class student');await t.getByRole('button',{name:'Bỏ khỏi lớp'}).waitFor();await memberSearch.fill('');

   t.once('dialog',d=>d.accept());
   pending=wait(t,'disable_join_code');await t.getByRole('button',{name:'Đóng nhận yêu cầu',exact:true}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());await t.getByText('Đã đóng nhận yêu cầu mới.',{exact:true}).waitFor();
   assert.equal(await codeField.inputValue(),'');assert.ok(await t.getByRole('button',{name:'Bỏ khỏi lớp'}).isVisible());
   r=await outsider.request.post(base+route,{data:{action:'request_join',joinCode}});assert.equal(r.status(),200);assert.equal((await r.json()).requestId,null);
   pending=wait(t,'rotate_join_code');await t.getByRole('button',{name:'Mở nhận yêu cầu'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());await t.getByText('Đã tạo mã tham gia mới.',{exact:true}).waitFor();
   const openCode=await codeField.inputValue();assert.notEqual(openCode,joinCode);joinCode=openCode;
   const enroll=async(ctx)=>{
    const requested=await ctx.request.post(base+route,{data:{action:'request_join',joinCode}});
    assert.equal(requested.status(),200,await requested.text());const {requestId}=await requested.json();assert.ok(requestId);
    const approved=await teacher.request.post(base+route,{data:{action:'approve_join',requestId}});
    assert.equal(approved.status(),200,await approved.text());return approved;
   };
   await t.getByRole('navigation',{name:'Menu lớp học'}).getByRole('button',{name:'Giao bài tập, đề thi',exact:true}).click();
   await t.getByLabel('Đề của tôi').selectOption(unsupported.id);
   await t.getByText('Bài giao lớp chưa hỗ trợ giám sát thi. Hãy chọn đề không bật giám sát.',{exact:true}).waitFor();
   assert.ok(await t.getByRole('button',{name:'Giao đề',exact:true}).isDisabled());
   r=await teacher.request.post(base+route,{data:{action:'assign',classId,examId:unsupported.id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+3600000).toISOString()}});assert.equal(r.status(),409);assert.equal((await r.json()).code,'CLASSROOM_PROCTORING_UNSUPPORTED');
   assert.equal((await (await teacher.request.get(base+route)).json()).owned.length,0);
   await t.getByLabel('Đề của tôi').selectOption(id);
   const setDuration=async duration=>{
    const e=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
    const result=await teacher.request.put(base+'/api/exams/'+id,{data:{durationMinutes:duration,editRevision:e.editRevision}});
    assert.equal(result.status(),200,await result.text());
   };
   await setDuration(21);
   pending=wait(t,'assign');await t.getByRole('button',{name:'Giao đề',exact:true}).click();
   r=await pending;assert.equal(r.status(),409);assert.equal((await r.json()).code,'ASSIGNMENT_SOURCE_CHANGED');
   await t.getByText('Đề nguồn đã thay đổi. Hãy kiểm tra phiên bản mới trước khi giao đề.',{exact:true}).waitFor();
   assert.equal((await (await teacher.request.get(base+route)).json()).owned.length,0);
   await setDuration(20);await t.reload();await t.getByLabel('Đề của tôi').selectOption(id);
   await enroll(outsider);
   pending=wait(t,'assign');await t.getByRole('button',{name:'Giao đề',exact:true}).click();
   r=await pending;assert.equal(r.status(),409);assert.equal((await r.json()).code,'ASSIGNMENT_ROSTER_CHANGED');
   await t.getByText('Danh sách học sinh đã thay đổi. Hãy kiểm tra danh sách mới trước khi giao đề.',{exact:true}).waitFor();
   assert.equal((await (await teacher.request.get(base+route)).json()).owned.length,0);
   r=await teacher.request.post(base+route,{data:{action:'remove_member',classId,studentId:outsiderUser.id}});assert.equal(r.status(),200,await r.text());
   await t.reload();await t.getByLabel('Đề của tôi').selectOption(id);
   let originalIntent,committedAssignment;
   const lostAssign=async intercepted=>{
    if(intercepted.request().method()==='POST'&&intercepted.request().postDataJSON().action==='assign'){
     originalIntent=intercepted.request().postDataJSON();
     assert.match(originalIntent.sourceRevision,/^[a-f0-9]{64}$/);assert.match(originalIntent.rosterRevision,/^[a-f0-9]{64}$/);
     const actual=await intercepted.fetch();assert.equal(actual.status(),200,await actual.text());committedAssignment=(await actual.json()).id;
     return intercepted.fulfill({status:503,json:{success:false,error:'QA lost assignment acknowledgement'}});
    }
    return intercepted.continue();
   };
   await t.route('**/api/classroom',lostAssign);
   pending=wait(t,'assign');await t.getByRole('button',{name:'Giao đề',exact:true}).click();
   r=await pending;assert.equal(r.status(),503);await t.getByText('Chưa xác nhận yêu cầu giao đề.',{exact:true}).waitFor();
   assert.ok(await t.getByRole('button',{name:'Giao đề',exact:true}).isDisabled());
   assert.equal((await (await teacher.request.get(base+route)).json()).owned.length,1);
   await t.unroute('**/api/classroom',lostAssign);
   await t.reload();await t.getByRole('button',{name:'Kiểm tra lại giao đề',exact:true}).waitFor();
   // A later stale success must not clear the already committed exact intent.
   const foreignReceipt=async intercepted=>{
    if(intercepted.request().method()==='POST'&&intercepted.request().postDataJSON().action==='assign'){
     const actual=await intercepted.fetch();assert.equal(actual.status(),200,await actual.text());const body=await actual.json();assert.equal(body.id,committedAssignment);
     return intercepted.fulfill({status:200,json:{...body,id:'assignment-'+'f'.repeat(64)}});
    }
    return intercepted.continue();
   };
   const storedIntent=await t.evaluate(()=>{const key=Object.keys(sessionStorage).find(k=>k.startsWith('zenox:classroom-assignment-intent:1:'));return {key,raw:sessionStorage.getItem(key)};});
   await t.route('**/api/classroom',foreignReceipt);
   pending=wait(t,'assign');await t.getByRole('button',{name:'Kiểm tra lại giao đề',exact:true}).click();
   r=await pending;assert.equal(r.status(),200);await t.getByText('Mã xác nhận giao đề không khớp với yêu cầu. Hãy kiểm tra lại cùng yêu cầu.',{exact:true}).waitFor();
   assert.equal(await t.evaluate(k=>sessionStorage.getItem(k),storedIntent.key),storedIntent.raw);assert.ok(await t.getByRole('button',{name:'Giao đề',exact:true}).isDisabled());
   await t.unroute('**/api/classroom',foreignReceipt);
   pending=wait(t,'assign');await t.getByRole('button',{name:'Kiểm tra lại giao đề',exact:true}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());const assignmentId=(await r.json()).id;
   assert.equal(assignmentId,committedAssignment);assert.deepEqual(r.request().postDataJSON(),originalIntent);
   await t.getByText('Đã giao đề và lưu phiên bản cố định.',{exact:true}).waitFor();
   assert.equal((await (await teacher.request.get(base+route)).json()).owned.length,1);
   await t.getByRole('navigation',{name:'Menu lớp học'}).getByRole('button',{name:'Bài giao và sổ điểm',exact:true}).click();
   assert.ok(await t.getByText('0/1 đã nộp',{exact:false}).isVisible());
   // The normal teacher dashboard must retain a paper already assigned to a class,
   // even though there are no public submissions yet.
   const examsPage=await teacher.newPage();
   await examsPage.goto(base+'/teacher/exams');
   const examCard=examsPage.locator('div.group').filter({has:examsPage.getByRole('heading',{name:id,exact:true})});
   await examCard.getByRole('button',{name:'Xóa đề thi'}).click();
   const deleteDialog=examsPage.getByRole('dialog',{name:'Xác nhận xóa đề thi?'});
   await deleteDialog.waitFor();
   assert.equal(await deleteDialog.getByRole('button',{name:'Xóa vĩnh viễn'}).isDisabled(),true);
   const source=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
   const blocked=await teacher.request.delete(base+'/api/exams/'+id,{headers:{'x-exam-edit-revision':source.editRevision}});
   assert.equal(blocked.status(),409,await blocked.text());assert.equal((await blocked.json()).code,'EXAM_HAS_ASSIGNMENTS');
   await examsPage.getByRole('button',{name:'Hủy bỏ'}).click();
   assert.ok(await examCard.isVisible());
   await examsPage.close();

   await s.reload();await s.getByRole('button',{name:'Bắt đầu bài giao'}).waitFor();
   await o.reload();await o.getByText('Chưa có bài được giao.',{exact:true}).waitFor();
   r=await outsider.request.post(base+route,{data:{action:'start',assignmentId}});assert.equal(r.status(),403);
   pending=wait(s,'start');await enterRoom(s,s.getByRole('button',{name:'Bắt đầu bài giao'}));
   r=await pending;assert.equal(r.status(),200,await r.text());const first=(await r.json()).attempt;
   assert.equal(first.questions[0].correctAnswer,undefined);
   await s.locator('.katex').first().waitFor();
   await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).click();
   const savedFixture=await s.evaluate(attemptId=>{
     const key=Object.keys(localStorage).find(k=>k.startsWith('zenox:classroom:')&&k.endsWith(attemptId));
     const raw=localStorage.getItem(key);localStorage.setItem(key,'{broken-draft');return {key,raw};
   },first.id);
   await s.reload();await enterRoom(s,s.getByRole('button',{name:'Tiếp tục làm bài'}));
   await s.getByText(/Bản nháp đã lưu bị lỗi/).waitFor();
   assert.ok(await s.getByRole('button',{name:'Nộp bài giao'}).isDisabled());
   assert.ok(await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).isDisabled());
   const rawDownload=s.waitForEvent('download');
   await s.getByRole('button',{name:'Tải bản nháp gốc đã lưu'}).click();
   assert.equal(await fs.readFile(await (await rawDownload).path(),'utf8'),'{broken-draft');
   assert.equal(await s.evaluate(key=>localStorage.getItem(key),savedFixture.key),'{broken-draft');
   // Restore only this synthetic fixture to exercise successful resume.
   await s.evaluate(({key,raw})=>localStorage.setItem(key,raw),savedFixture);
   await s.reload();await s.getByRole('button',{name:'Tiếp tục làm bài'}).waitFor();
   const download=s.waitForEvent('download');
   await s.getByRole('button',{name:'Tải bản nháp đã lưu'}).click();
   const draft=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));
   assert.equal(draft.attemptId,first.id);assert.deepEqual(draft.answers,{1:'A'});
   // Client wall clock is deliberately wrong; the server's deadline remains authoritative.
   await s.evaluate(()=>{const previous=Date.now.bind(Date);Date.now=()=>previous()+3600000;});
   pending=wait(s,'start');await enterRoom(s,s.getByRole('button',{name:'Tiếp tục làm bài'}));
   r=await pending;const resumed=(await r.json()).attempt;
   assert.equal(resumed.id,first.id);assert.equal(resumed.deadline,first.deadline);
   await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).waitFor();assert.ok(await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).getAttribute('aria-pressed')==='true');
   await s.getByRole('button',{name:'Nộp bài giao'}).waitFor();assert.ok(await s.getByRole('button',{name:'Nộp bài giao'}).isEnabled());
   // Membership is a frozen roster for prior assignments.
   const membershipPage=await student.newPage();await membershipPage.goto(base+'/classroom');
   membershipPage.once('dialog',d=>d.accept());
   pending=wait(membershipPage,'leave_class');await membershipPage.getByRole('button',{name:'Rời lớp',exact:true}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());await membershipPage.getByText('Đã rời lớp; các bài được giao trước đó vẫn giữ nguyên.',{exact:true}).waitFor();
   assert.equal(await membershipPage.getByRole('button',{name:'Rời lớp',exact:true}).count(),0);
   await membershipPage.close();await s.bringToFront();
   await s.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Nộp bài giao'&&!b.disabled));
   await t.getByRole('navigation',{name:'Menu lớp học'}).getByRole('button',{name:'Danh sách học sinh',exact:true}).click();
   await t.getByRole('button',{name:'Làm mới danh sách'}).click();await t.getByRole('button',{name:'Bỏ khỏi lớp'}).waitFor({state:'hidden'});
   await enroll(student);
   await t.getByRole('button',{name:'Làm mới danh sách'}).click();await t.getByRole('button',{name:'Bỏ khỏi lớp'}).waitFor();
   // Teacher has an old membership view while the learner leaves and rejoins.
   const currentMembership=(await (await student.request.get(base+route)).json()).myMemberships.find(m=>m.class_id===classId);
   assert.ok(currentMembership.approval_id);
   r=await student.request.post(base+route,{data:{action:'leave_class',classId,expectedApprovalId:currentMembership.approval_id}});assert.equal(r.status(),200,await r.text());
   await enroll(student);
   const renewedMembership=(await (await student.request.get(base+route)).json()).myMemberships.find(m=>m.class_id===classId);
   assert.notEqual(renewedMembership.approval_id,currentMembership.approval_id);
   t.once('dialog',d=>d.accept());
   pending=wait(t,'remove_member');await t.getByRole('button',{name:'Bỏ khỏi lớp'}).click();
   r=await pending;assert.equal(r.status(),409,await r.text());assert.equal(r.request().postDataJSON().expectedApprovalId,currentMembership.approval_id);
   assert.equal((await (await student.request.get(base+route)).json()).myMemberships.find(m=>m.class_id===classId).approval_id,renewedMembership.approval_id);
   await t.getByText('Tư cách thành viên đã thay đổi.',{exact:false}).waitFor();
   t.once('dialog',d=>d.accept());
   pending=wait(t,'remove_member');await t.getByRole('button',{name:'Bỏ khỏi lớp'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().expectedApprovalId,renewedMembership.approval_id);await t.getByText('Đã bỏ khỏi lớp; bài đã giao trước đó vẫn được giữ.',{exact:true}).waitFor();
   const current=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
   r=await teacher.request.put(base+'/api/exams/'+id,{data:{questions:[{...question,correctAnswer:'B'}],editRevision:current.editRevision}});assert.equal(r.status(),200,await r.text());
   // A second tab updates the same draft; stale tab must not overwrite or submit.
   const sibling=await student.newPage();await sibling.goto(base+'/classroom');
   await enterRoom(sibling,sibling.getByRole('button',{name:'Tiếp tục làm bài'}));
   await sibling.locator('.zx-class-room [data-option-key="B"]').filter({hasText:'Chọn B'}).click();
   await s.getByText(/Bản nháp đã lưu bị lỗi/).waitFor();
   assert.ok(await s.getByRole('button',{name:'Nộp bài giao'}).isDisabled());
   assert.deepEqual(await s.evaluate(key=>JSON.parse(localStorage.getItem(key)).answers,savedFixture.key),{1:'B'});
   await sibling.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).click();await sibling.close();
   await s.reload();await enterRoom(s,s.getByRole('button',{name:'Tiếp tục làm bài'}));
   await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).waitFor();assert.ok(await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).getAttribute('aria-pressed')==='true');
   const invalidOnce=async route=>{
    if(route.request().method()==='POST'&&route.request().postDataJSON().action==='submit'){
     const body=route.request().postDataJSON();return route.continue({postData:JSON.stringify({...body,answers:{...body.answers,999:'A'}})});
    }
    return route.continue();
   };
   await s.route('**/api/classroom',invalidOnce);
   pending=wait(s,'submit');await s.getByRole('button',{name:'Nộp bài giao'}).click();
   r=await pending;assert.equal(r.status(),400);assert.equal((await r.json()).code,'INVALID_ASSIGNMENT_ANSWERS');
   await s.getByRole('button',{name:'Nộp bài giao'}).waitFor();
   assert.ok(await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).getAttribute('aria-pressed')==='true');
   assert.ok(await s.locator('.zx-class-room [data-option-key="B"]').filter({hasText:'Chọn B'}).isEnabled());
   assert.deepEqual(await s.evaluate(key=>JSON.parse(localStorage.getItem(key)).answers,savedFixture.key),{1:'A'});
   await s.unroute('**/api/classroom',invalidOnce);
   const failOnce=async route=>{
    if(route.request().method()==='POST'&&route.request().postDataJSON().action==='submit')return route.fulfill({status:503,json:{success:false,error:'QA lost response'}});
    return route.continue();
   };
   await s.route('**/api/classroom',failOnce);
   pending=wait(s,'submit');await s.getByRole('button',{name:'Nộp bài giao'}).click();
   r=await pending;assert.equal(r.status(),503);
   await s.getByRole('button',{name:'Thử nộp lại bài giao'}).waitFor();assert.ok(await s.locator('.zx-class-room [data-option-key="B"]').filter({hasText:'Chọn B'}).isDisabled());
   await s.unroute('**/api/classroom',failOnce);
   await s.reload();await enterRoom(s,s.getByRole('button',{name:'Tiếp tục làm bài'}));
   await s.getByRole('button',{name:'Thử nộp lại bài giao'}).waitFor();assert.ok(await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).getAttribute('aria-pressed')==='true');
   pending=wait(s,'submit');await s.getByRole('button',{name:'Thử nộp lại bài giao'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual((await r.json()).result,{score:10,totalScore:10});
   await s.getByText('Đã nộp bài: 10/10 điểm',{exact:true}).waitFor();
   await s.reload();await s.getByText('Đã nộp: 10/10 điểm',{exact:true}).waitFor();
   pending=wait(s,'review');await s.getByRole('button',{name:'Xem đáp án bài giao'}).click();r=await pending;
   assert.equal(r.status(),200,await r.text());const review=(await r.json()).review;
   assert.equal(review.version,first.version);assert.equal(review.questions[0].correctAnswer,'A');assert.deepEqual(review.answers,{1:'A'});assert.ok(!JSON.stringify(review).includes('PRIVATE_'));
   await s.getByRole('heading',{name:'Đáp án bài giao đã nộp'}).waitFor();
   await s.getByText('Điểm đã ghi nhận: 10/10',{exact:false}).waitFor();
   await s.getByText('Điểm câu: 10.00 / 10.00 · Đúng',{exact:true}).waitFor();
   assert.equal((await outsider.request.post(base+route,{data:{action:'review',assignmentId}})).status(),403);
   const [reviewWidth,viewportWidth]=await s.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(reviewWidth<=viewportWidth+1);
   const reviewOutage=async intercepted=>{
    if(intercepted.request().method()==='POST'&&intercepted.request().postDataJSON().action==='review')
      return intercepted.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,error:'QA đáp án tạm thời không khả dụng'})});
    return intercepted.continue();
   };
   await s.route('**/api/classroom',reviewOutage);
   await s.getByRole('button',{name:'Xem đáp án bài giao'}).click();
   await s.getByText('QA đáp án tạm thời không khả dụng',{exact:true}).waitFor();
   assert.equal(await s.getByRole('heading',{name:'Đáp án bài giao đã nộp'}).count(),0);
   await s.unroute('**/api/classroom',reviewOutage);
   await s.getByRole('button',{name:'Xem đáp án bài giao'}).click();
   await s.getByRole('heading',{name:'Đáp án bài giao đã nộp'}).waitFor();
   await s.getByRole('button',{name:'Đóng đáp án'}).click();

   await t.getByRole('navigation',{name:'Menu lớp học'}).getByRole('button',{name:'Bài giao và sổ điểm',exact:true}).click();
   await t.reload();await t.getByText('1/1 đã nộp',{exact:false}).waitFor();
   await t.getByRole('button',{name:'Xem sổ điểm'}).click();
   await t.getByText('Sổ điểm bài giao',{exact:true}).waitFor();
   await t.getByText('10/10 điểm',{exact:true}).waitFor();
   const gradeSearch=t.getByRole('searchbox',{name:'Tìm học sinh trong sổ điểm'});
   await gradeSearch.fill('nobody');await t.getByText('Không có kết quả phù hợp.',{exact:true}).waitFor();assert.equal(await t.getByText('10/10 điểm',{exact:true}).count(),0);
   await gradeSearch.fill('qa class');await t.getByLabel('Lọc trạng thái sổ điểm').selectOption('submitted');await t.getByLabel('Sắp xếp sổ điểm').selectOption('score');await t.getByText('10/10 điểm',{exact:true}).waitFor();
   await t.getByRole('button',{name:'Đóng',exact:true}).click();
   const assignmentSearch=t.getByRole('searchbox',{name:'Tìm bài giao'});await assignmentSearch.fill('missing title 123');await t.getByText('Không có bài giao phù hợp bộ lọc.',{exact:true}).waitFor();assert.equal(await t.getByRole('button',{name:'Xem sổ điểm'}).count(),0);await assignmentSearch.fill('');await t.getByRole('button',{name:'Xem sổ điểm'}).waitFor();
   console.log('PASS member, assignment and gradebook search/filter');
   r=await enroll(student);assert.equal(r.status(),200);
   const edited=(await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam;
   r=await teacher.request.put(base+'/api/exams/'+id,{data:{settings:{...edited.settings,showResultAfterSubmit:'hidden'},editRevision:edited.editRevision}});assert.equal(r.status(),200,await r.text());
   r=await teacher.request.post(base+route,{data:{action:'assign',classId,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()}});
   assert.equal(r.status(),200,await r.text());const hiddenAssignment=(await r.json()).id;
   await s.reload();await enterRoom(s,s.getByRole('button',{name:'Bắt đầu bài giao'}));
   await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).click();
   const firstDevice=await student.request.post(base+route,{data:{action:'start',assignmentId:hiddenAssignment}});
   assert.equal(firstDevice.status(),200,await firstDevice.text());const hiddenAttempt=(await firstDevice.json()).attempt;
   const official=await student.request.post(base+route,{data:{action:'submit',attemptId:hiddenAttempt.id,answers:{1:'B'}}});
   assert.equal(official.status(),200,await official.text());assert.equal((await official.json()).alreadySubmitted,false);
   pending=wait(s,'submit');await s.getByRole('button',{name:'Nộp bài giao'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());const duplicate=await r.json();assert.deepEqual(duplicate.result,{score:null,totalScore:null});assert.equal(duplicate.alreadySubmitted,true);
   await s.getByText('Đã nộp bài. Điểm chưa được công bố.',{exact:true}).waitFor();
   await s.getByText(/Lượt thi đã có kết quả trước đó/).waitFor();
   for(const label of ['Tải câu trả lời hiện tại','Tải bản nháp đã giữ']){
    const download=s.waitForEvent('download');await s.getByRole('button',{name:label,exact:true}).click();
    assert.deepEqual(JSON.parse(await fs.readFile(await (await download).path(),'utf8')).answers,{1:'A'});
   }
   await s.reload();await s.getByText('Đã nộp. Điểm chưa được công bố.',{exact:true}).waitFor();
   const retained=s.waitForEvent('download');await s.getByRole('button',{name:'Tải bản nháp còn lại của bài đã nộp'}).click();
   assert.deepEqual(JSON.parse(await fs.readFile(await (await retained).path(),'utf8')).answers,{1:'A'});
   assert.equal((await student.request.post(base+route,{data:{action:'review',assignmentId:hiddenAssignment}})).status(),403);
   const hiddenCard=s.locator('article').filter({has:s.getByText('Đã nộp. Điểm chưa được công bố.',{exact:true})});
   assert.equal(await hiddenCard.getByRole('button',{name:'Xem đáp án bài giao'}).count(),0);

   r=await student.request.post(base+route,{data:{action:'gradebook',assignmentId:hiddenAssignment}});assert.equal(r.status(),403);
   r=await outsider.request.post(base+route,{data:{action:'gradebook',assignmentId:hiddenAssignment}});assert.equal(r.status(),403);
   await t.reload();
   // Newest assignment appears first; its hidden score is visible only to the owner.
   await t.getByRole('button',{name:'Xem sổ điểm'}).first().click();
   await t.getByText('Sổ điểm bài giao',{exact:true}).waitFor();await t.getByText('10/10 điểm',{exact:true}).waitFor();
   // Third assignment is cancelled by teacher while a student is answering.
   r=await teacher.request.post(base+route,{data:{action:'assign',classId,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()}});
   assert.equal(r.status(),200,await r.text());const cancelledAssignment=(await r.json()).id;
   await s.reload();pending=wait(s,'start');await enterRoom(s,s.getByRole('button',{name:'Bắt đầu bài giao'}));
   r=await pending;const unfinished=(await r.json()).attempt;
   await s.locator('.zx-class-room [data-option-key="B"]').filter({hasText:'Chọn B'}).click();
   await t.reload();await t.getByRole('button',{name:'Hủy bài giao',exact:true}).first().waitFor();
   // Confirm the destructive-looking action but preserve previously submitted records.
   t.once('dialog',d=>d.accept());pending=wait(t,'cancel_assignment');
   await t.getByRole('button',{name:'Hủy bài giao',exact:true}).first().click();
   r=await pending;assert.equal(r.request().postDataJSON().assignmentId,cancelledAssignment);assert.equal(r.status(),200,await r.text());
   await t.getByText('Đã hủy bài giao; bài đã nộp vẫn được giữ.',{exact:true}).waitFor();
   pending=wait(s,'submit');await s.getByRole('button',{name:'Nộp bài giao'}).click();
   r=await pending;assert.equal(r.status(),409);assert.equal((await r.json()).code,'ASSIGNMENT_CANCELLED');
   await s.getByText('Bài giao đã hủy. Bạn vẫn có thể tải bản nháp.',{exact:true}).waitFor();
   assert.ok(await s.getByRole('button',{name:'Nộp bài giao'}).isDisabled());
   await s.reload();await s.getByText('Bài giao đã hủy',{exact:true}).waitFor();
   assert.ok(await s.getByRole('button',{name:'Tiếp tục làm bài'}).isDisabled());
   const savedDownload=s.waitForEvent('download');await s.getByRole('button',{name:'Tải bản nháp đã lưu'}).click();
   const cancelledDraft=JSON.parse(await fs.readFile(await (await savedDownload).path(),'utf8'));
   assert.equal(cancelledDraft.attemptId,unfinished.id);assert.deepEqual(cancelledDraft.answers,{1:'B'});
   // Prior hidden and visible assignments remain submitted after cancellation of a distinct assignment.
   await s.getByText('Đã nộp. Điểm chưa được công bố.',{exact:true}).waitFor();
   await s.getByText('Đã nộp: 10/10 điểm',{exact:true}).waitFor();
   // Let the immutable deadline expire on the DB clock; freeze only the display clock
   // so we can assert that a stale browser cannot bypass the server gate.
   r=await teacher.request.post(base+route,{data:{action:'assign',classId,examId:id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+12000).toISOString()}});
   assert.equal(r.status(),200,await r.text());const expiryAssignment=(await r.json()).id;
   await s.reload();pending=wait(s,'start');
   await enterRoom(s,s.getByRole('button',{name:'Bắt đầu bài giao'}));
   r=await pending;assert.equal(r.status(),200,await r.text());const expiring=(await r.json()).attempt;
   await s.locator('.zx-class-room [data-option-key="B"]').filter({hasText:'Chọn B'}).click();
   await s.evaluate(()=>{const frozen=performance.now();performance.now=()=>frozen;});
   await new Promise(resolve=>setTimeout(resolve,Math.max(0,Date.parse(expiring.deadline)-Date.now()+600)));
   pending=wait(s,'submit');await s.getByRole('button',{name:'Nộp bài giao'}).click();
   r=await pending;assert.equal(r.status(),409);assert.equal((await r.json()).code,'ASSIGNMENT_EXPIRED');
   await s.getByText('Lượt thi đã hết hạn. Bạn vẫn có thể tải bản nháp.',{exact:true}).waitFor();
   await s.reload();await s.getByText('Lượt thi đã hết hạn',{exact:true}).waitFor();
   const expiredCard=s.locator('article').filter({has:s.getByText('Lượt thi đã hết hạn',{exact:true})});
   assert.ok(await expiredCard.getByRole('button',{name:'Tiếp tục làm bài'}).isDisabled());
   const afterExpiry=s.waitForEvent('download');await expiredCard.getByRole('button',{name:'Tải bản nháp đã lưu'}).click();
   const expiredDraft=JSON.parse(await fs.readFile(await (await afterExpiry).path(),'utf8'));
   assert.equal(expiredDraft.attemptId,expiring.id);assert.deepEqual(expiredDraft.answers,{1:'B'});
   // Teacher grants the expired individual attempt one extension from the gradebook.
   await t.reload();await t.getByRole('button',{name:'Xem sổ điểm'}).first().click();
   await t.getByRole('button',{name:'Gia hạn lượt thi'}).waitFor();
   await t.getByLabel('Số phút gia hạn').selectOption('15');
   t.once('dialog',d=>d.accept());pending=wait(t,'extend_attempt');
   await t.getByRole('button',{name:'Gia hạn lượt thi'}).click();
   r=await pending;assert.equal(r.request().postDataJSON().assignmentId,expiryAssignment);assert.equal(r.request().postDataJSON().attemptId,expiring.id);assert.equal(r.status(),200,await r.text());
   const extended=(await r.json()).deadline;
   await t.getByText('Đã gia hạn lượt thi. Học sinh có thể làm mới và tiếp tục.',{exact:true}).waitFor();
   assert.equal(await t.getByRole('button',{name:'Gia hạn lượt thi'}).count(),0);
   await s.getByRole('button',{name:'Làm mới danh sách'}).click();
   const extendedCard=s.locator('article').filter({has:s.getByText('Đã gia hạn 15 phút cho lượt này',{exact:true})});
   await extendedCard.getByRole('button',{name:'Tiếp tục làm bài'}).waitFor();
   pending=wait(s,'start');await enterRoom(s,extendedCard.getByRole('button',{name:'Tiếp tục làm bài'}));
   r=await pending;const continued=(await r.json()).attempt;
   assert.equal(continued.id,expiring.id);assert.equal(continued.version,expiring.version);assert.equal(continued.deadline,extended);
   await s.locator('.zx-class-room [data-option-key="B"]').filter({hasText:'Chọn B'}).waitFor();assert.ok(await s.locator('.zx-class-room [data-option-key="B"]').filter({hasText:'Chọn B'}).getAttribute('aria-pressed')==='true');
   pending=wait(s,'submit');await s.getByRole('button',{name:'Nộp bài giao'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());
   // This paper uses hidden policy. Teacher sees actual grade, student still cannot see the score.
   await t.getByRole('button',{name:'Xem sổ điểm'}).first().click();
   await t.getByText('10/10 điểm',{exact:true}).waitFor();
   // A missed assignment with no attempt gets one personal makeup window, from the immutable original paper.
   const makeupExam=id+'-makeup';
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id:makeupExam,title:makeupExam,durationMinutes:10,totalQuestions:1,questions:[{...question,correctAnswer:'B'}],isPublic:true,createdAt:new Date().toISOString()}}});
   assert.equal(r.status(),200,await r.text());
   r=await teacher.request.post(base+route,{data:{action:'assign',classId,examId:makeupExam,opensAt:new Date(Date.now()-120000).toISOString(),closesAt:new Date(Date.now()-60000).toISOString()}});
   assert.equal(r.status(),200,await r.text());const missedAssignment=(await r.json()).id;
   await s.reload();const missed=s.locator('article').filter({has:s.getByText(makeupExam,{exact:true})});
   await missed.getByText('Đã hết hạn giao đề',{exact:true}).waitFor();
   assert.ok(await missed.getByRole('button',{name:'Bắt đầu bài giao'}).isDisabled());
   await t.reload();const teacherMissed=t.locator('li').filter({has:t.getByText(makeupExam,{exact:true})}).filter({has:t.getByRole('button',{name:'Xem sổ điểm'})});
   await teacherMissed.getByRole('button',{name:'Xem sổ điểm'}).click();
   await teacherMissed.getByLabel('Số phút mở làm bù').selectOption('30');
   t.once('dialog',d=>d.accept());pending=wait(t,'grant_makeup');await teacherMissed.getByRole('button',{name:'Mở làm bù'}).click();
   r=await pending;assert.equal(r.request().postDataJSON().assignmentId,missedAssignment);assert.equal(r.status(),200,await r.text());const makeupClose=(await r.json()).closesAt;
   await t.getByText('Đã mở cửa sổ làm bù cho học sinh.',{exact:true}).waitFor();
   await s.getByRole('button',{name:'Làm mới danh sách'}).click();
   await missed.getByText('Cửa sổ làm bù đến',{exact:false}).waitFor();
   pending=wait(s,'start');await enterRoom(s,missed.getByRole('button',{name:'Bắt đầu bài giao'}));
   r=await pending;assert.equal(r.status(),200,await r.text());const makeupAttempt=(await r.json()).attempt;
   assert.ok(Date.parse(makeupAttempt.deadline)<Date.parse(makeupClose));
   await s.locator('.zx-class-room [data-option-key="B"]').filter({hasText:'Chọn B'}).click();pending=wait(s,'submit');await s.getByRole('button',{name:'Nộp bài giao'}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual((await r.json()).result,{score:10,totalScore:10});
   await missed.getByText('Đã nộp: 10/10 điểm',{exact:true}).waitFor();
   // Revoke only one rostered student's unfinished assignment, while a second student can still submit.
   const revokeExam=id+'-revoke',otherPhone='09813'+tag;
   r=await enroll(outsider);assert.equal(r.status(),200,await r.text());
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{id:revokeExam,title:revokeExam,durationMinutes:10,totalQuestions:1,questions:[question],isPublic:false,createdAt:new Date().toISOString()}}});assert.equal(r.status(),200,await r.text());
   r=await teacher.request.post(base+route,{data:{action:'assign',classId,examId:revokeExam,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()}});assert.equal(r.status(),200,await r.text());const revokeAssignment=(await r.json()).id;
   await s.reload();const revokeCard=s.locator('article').filter({has:s.getByText(revokeExam,{exact:true})});
   pending=wait(s,'start');await enterRoom(s,revokeCard.getByRole('button',{name:'Bắt đầu bài giao'}));r=await pending;assert.equal(r.status(),200,await r.text());const revokeAttempt=(await r.json()).attempt;
   await s.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).click();
   await t.reload();const teacherRevoke=t.locator('li').filter({has:t.getByText(revokeExam,{exact:true})}).filter({has:t.getByRole('button',{name:'Xem sổ điểm'})});
   await teacherRevoke.getByRole('button',{name:'Xem sổ điểm'}).click();
   const studentRow=teacherRevoke.locator('li').filter({has:t.getByText('QA Class Student',{exact:true})});
   await studentRow.getByRole('button',{name:'Thu hồi bài giao',exact:true}).waitFor();
   t.once('dialog',d=>d.accept());pending=wait(t,'revoke_student');await studentRow.getByRole('button',{name:'Thu hồi bài giao',exact:true}).click();
   r=await pending;assert.equal(r.status(),200,await r.text());assert.equal(r.request().postDataJSON().assignmentId,revokeAssignment);
   await studentRow.getByText('Đã thu hồi',{exact:true}).waitFor();
   await t.getByText('Đã thu hồi riêng bài giao; không xóa lượt hoặc bản nháp.',{exact:true}).waitFor();
   pending=wait(s,'submit');await s.getByRole('button',{name:'Nộp bài giao'}).click();r=await pending;assert.equal(r.status(),409);assert.equal((await r.json()).code,'ASSIGNMENT_REVOKED');
   await s.getByText('Bài giao của bạn đã được thu hồi. Bạn vẫn có thể tải bản nháp.',{exact:true}).waitFor();
   assert.ok(await s.getByRole('button',{name:'Nộp bài giao'}).isDisabled());
   await s.reload();await revokeCard.getByText('Đã thu hồi bài giao của bạn',{exact:true}).waitFor();
   assert.ok(await revokeCard.getByRole('button',{name:'Tiếp tục làm bài'}).isDisabled());
   const revokedDownload=s.waitForEvent('download');await revokeCard.getByRole('button',{name:'Tải bản nháp đã lưu'}).click();
   const revokedDraft=JSON.parse(await fs.readFile(await (await revokedDownload).path(),'utf8'));
   assert.equal(revokedDraft.attemptId,revokeAttempt.id);assert.equal(revokedDraft.version,revokeAttempt.version);assert.deepEqual(revokedDraft.answers,{1:'A'});
   await o.reload();const siblingCard=o.locator('article').filter({has:o.getByText(revokeExam,{exact:true})});
   pending=wait(o,'start');await enterRoom(o,siblingCard.getByRole('button',{name:'Bắt đầu bài giao'}));r=await pending;assert.equal(r.status(),200,await r.text());
   await o.locator('.zx-class-room [data-option-key="A"]').filter({hasText:'Chọn A'}).click();pending=wait(o,'submit');await o.getByRole('button',{name:'Nộp bài giao'}).click();r=await pending;assert.equal(r.status(),200,await r.text());assert.deepEqual((await r.json()).result,{score:10,totalScore:10});
   // Workspace totals can be refreshed before reopening the individual gradebook.
   // The previously open rows must not be presented as a fresh gradebook.
   await teacherRevoke.getByText('Sổ điểm bài giao',{exact:true}).waitFor();
   assert.equal(await teacherRevoke.getByText('10/10 điểm',{exact:true}).count(),0);
   await t.getByRole('button',{name:'Làm mới danh sách'}).click();
   await teacherRevoke.getByText('1/2 đã nộp',{exact:false}).waitFor();
   assert.equal(await teacherRevoke.getByText('Sổ điểm bài giao',{exact:true}).count(),0);
   await teacherRevoke.getByRole('button',{name:'Xem sổ điểm'}).click();await teacherRevoke.getByText('10/10 điểm',{exact:true}).waitFor();
   await teacherRevoke.getByText('Đã thu hồi',{exact:true}).waitFor();
   // Export must re-confirm current gradebook, not download a stale in-memory copy after failure.
   let downloads=0;t.on('download',()=>downloads++);
   const outage=async intercepted=>{
    if(intercepted.request().method()==='POST'&&intercepted.request().postDataJSON().action==='gradebook')
      return intercepted.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,error:'QA sổ điểm tạm thời không khả dụng'})});
    return intercepted.continue();
   };
   await t.route('**/api/classroom',outage);
   await teacherRevoke.getByRole('button',{name:'Xuất sổ điểm (CSV)'}).click();
   await t.getByText('QA sổ điểm tạm thời không khả dụng',{exact:true}).waitFor();assert.equal(downloads,0);
   assert.equal(await teacherRevoke.getByText('Sổ điểm bài giao',{exact:true}).count(),0);
   assert.equal(await teacherRevoke.getByRole('button',{name:'Xuất sổ điểm (CSV)'}).count(),0);
   await t.unroute('**/api/classroom',outage);
   await teacherRevoke.getByRole('button',{name:'Xem sổ điểm'}).click();
   await teacherRevoke.getByText('10/10 điểm',{exact:true}).waitFor();
   const gradesDownload=t.waitForEvent('download');pending=wait(t,'gradebook');
   await teacherRevoke.getByRole('button',{name:'Xuất sổ điểm (CSV)'}).click();r=await pending;assert.equal(r.status(),200,await r.text());
   const gradeRows=(await r.json()).rows;assert.equal(gradeRows.length,2);assert.deepEqual(new Set(gradeRows.map(row=>row.status)),new Set(['revoked','submitted']));
   const downloaded=await gradesDownload;assert.equal(downloaded.suggestedFilename(),'Zenox-so-diem-'+revokeAssignment+'.csv');
   const gradeCsv=await fs.readFile(await downloaded.path(),'utf8');
   assert.ok(gradeCsv.startsWith('\uFEFF'));assert.equal(gradeCsv.split('\r\n').length,3);
   assert.ok(gradeCsv.includes(revokeAttempt.version));assert.ok(gradeCsv.includes('"Đã thu hồi","","",""'));assert.ok(gradeCsv.includes('"Đã nộp",10,10,10'));
   await t.getByText('Đã tải sổ điểm theo danh sách được giao.',{exact:true}).waitFor();
   for(const page of [t,s,o]){
    const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1,'Class page overflow '+dims);
   }
   console.log('PASS',viewport,'stale source and roster refused before sealing; assignment acknowledgement lost, same ID and one sealed roster after reload; duplicate hidden receipt retains divergent answer downloads after reload, rotatable invitation/disable/reopen, stale teacher removal refused after learner rejoin, old attempt retained, teacher class enrollment/assignment, outsider denied, durable attempt/draft reload, frozen roster and key, score retained, hidden result policy, owner-only gradebook, cancellation, expired status, draft retention and individual extension, one makeup window and selective revocation preserving draft and sibling grade, verified CSV export, explicitly refreshing workspace hides older individual grade rows, hides stale review and gradebook after 503 with recovery');
   await Promise.all(contexts.map(c=>c.close()));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
