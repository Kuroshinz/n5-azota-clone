// Local disposable database only. Exercise actual UI and API authorization.
const assert=require('node:assert/strict'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
const db=new URL(process.env.DATABASE_URL);assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/zenox_qa_classroom');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const student=await browser.newContext({viewport:{width:390,height:844}}),teacher=await browser.newContext({viewport:{width:1280,height:800}}),old=await browser.newContext();
 const s=await student.newPage(),t=await teacher.newPage(),o=await old.newPage();
 await s.goto(base+'/register');await s.getByRole('radio',{name:/Học sinh/}).check();
 await s.getByPlaceholder('Ví dụ: Nguyễn Văn A').fill('QA Student Role');
 await s.getByPlaceholder('Ví dụ: 0988776655').fill('0964400061');
 await s.getByPlaceholder('Tạo mật khẩu...').fill('QA-Account-12345');await s.getByPlaceholder('Nhập lại mật khẩu...').fill('QA-Account-12345');
 await s.getByRole('button',{name:'Hoàn tất đăng ký'}).click();await s.waitForURL('**/classroom');
 await s.getByText('Không gian học tập',{exact:true}).waitFor();
 assert.equal(await s.getByRole('link',{name:'Tạo đề mới',exact:true}).count(),0);assert.equal(await s.getByRole('link',{name:'Tổng quan giáo viên',exact:true}).count(),0);
 const role=await (await student.request.get(base+'/api/classroom?roleOnly=1')).json();assert.equal(role.role,'student');
 await s.goto(base+'/teacher/create');await s.waitForURL('**/classroom');
 const exam={id:'qa-role-denied',title:'QA role denied',durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
 const denied=await student.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(denied.status(),403,await denied.text());
 const dashboard=await student.request.get(base+'/api/teacher/dashboard');assert.equal(dashboard.status(),403);
 const teacherRegistration=await teacher.request.post(base+'/api/auth/register',{data:{phone:'0964400062',fullName:'QA Teacher Role',password:'QA-Account-12345',classroomRole:'teacher'}});assert.equal(teacherRegistration.status(),200,await teacherRegistration.text());
 await t.goto(base+'/teacher/dashboard');await t.getByRole('link',{name:'Tạo đề mới',exact:true}).waitFor();
 const created=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:{...exam,id:'qa-role-teacher'}}});assert.equal(created.status(),200,await created.text());
 const legacy=await old.request.post(base+'/api/auth/register',{data:{phone:'0964400063',fullName:'QA Legacy Role',password:'QA-Account-12345'}});assert.equal(legacy.status(),200,await legacy.text());
 await o.goto(base+'/');await o.waitForURL('**/classroom');await o.getByRole('button',{name:'Học sinh',exact:true}).click();await o.getByRole('button',{name:'Xác nhận vai trò',exact:true}).click();await o.getByText('Không gian học tập',{exact:true}).waitFor();
 const fixed=await old.request.post(base+'/api/classroom',{data:{action:'set_role',role:'teacher'}});assert.equal(fixed.status(),409);
 console.log('PASS mandatory account role on registration/legacy onboarding, distinct navigation and server authorization');
 await student.close();await teacher.close();await old.close();
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
