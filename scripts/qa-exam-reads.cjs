// Disposable PostgreSQL localhost only. Browser intercepts 503; verifies real DB scopes and UI recovery.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const [teacher,other,guest]=await Promise.all(Array.from({length:3},()=>browser.newContext({viewport,timezoneId:'Asia/Ho_Chi_Minh'})));
   const tag=String(viewport.width).padStart(5,'0');
   async function register(ctx,prefix,name){const r=await ctx.request.post(base+'/api/auth/register',{data:{phone:prefix+tag,fullName:name,password:'FakeLocal-12345'}});assert.equal(r.status(),200,await r.text());}
   await register(teacher,'09674','QA Exam Read Teacher');await register(other,'09675','QA Exam Read Other');
   const id='qa-exam-reads-'+tag,privateId=id+'-private',otherId=id+'-other';
   async function publish(ctx,id,isPublic){
    const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA exam reads?',rawText:'SECRET QA KEY',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}],correctAnswer:'A'}]};
    const r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   }
   await publish(teacher,id,true);await publish(teacher,privateId,false);await publish(other,otherId,false);
   const owned=await (await teacher.request.get(base+'/api/exams')).json();assert.deepEqual(new Set(owned.exams.map(e=>e.id)),new Set([id,privateId]));
   const publicList=await guest.request.get(base+'/api/exams?public=true');assert.equal(publicList.status(),200);assert.match(publicList.headers()['cache-control'],/no-store/);
   const publicRows=(await publicList.json()).exams;
   for(const forbidden of [privateId,otherId])assert.ok(!publicRows.some(e=>e.id===forbidden));
   const summary=publicRows.find(e=>e.id===id);assert.ok(summary);assert.equal(summary.questions,undefined);assert.equal(summary.settings,undefined);assert.equal(summary.authorId,undefined);
   assert.equal((await other.request.get(base+'/api/exams/'+privateId)).status(),403);
   const failure=route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,error:'QA temporary outage'})});
   const home=await teacher.newPage();const listUrl='**/api/exams';
   await home.route(listUrl,failure);await home.goto(base+'/');
   await home.getByText('Không tải được danh sách đề thi.',{exact:false}).waitFor();
   assert.equal(await home.getByText('Bạn chưa tạo đề thi nào',{exact:true}).count(),0);
   await home.unroute(listUrl,failure);await home.getByRole('button',{name:'Thử lại danh sách đề'}).click();
   await home.getByText(privateId,{exact:true}).first().waitFor();assert.equal(await home.getByText(otherId,{exact:true}).count(),0);
   const t=await teacher.newPage();await t.route(listUrl,failure);await t.goto(base+'/teacher/exams');
   await t.getByText('Không tải được danh sách đề.',{exact:false}).waitFor();
   await t.unroute(listUrl,failure);await t.getByRole('button',{name:'Thử lại'}).click();await t.getByText(privateId,{exact:true}).first().waitFor();
   const s=await other.newPage();const detailUrl='**/api/exams/'+id;
   await s.route(detailUrl,failure);await s.goto(base+'/exam/'+id);
   await s.getByRole('heading',{name:'Chưa thể mở đề thi'}).waitFor();
   await s.unroute(detailUrl,failure);await s.getByRole('button',{name:'Kiểm tra lại đề thi'}).click();await s.getByRole('button',{name:'Bắt đầu làm bài thi'}).waitFor();
   for(const pg of [home,t,s]){const [sw,w]=await pg.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1,'Overflow '+sw+' '+w);}
   console.log('PASS',viewport,'public summary and owner scope, home/list/detail 503 recovery, private paper denied');
   await Promise.all([teacher,other,guest].map(c=>c.close()));
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
