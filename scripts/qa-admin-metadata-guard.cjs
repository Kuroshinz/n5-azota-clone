// Disposable localhost DB, synthetic accounts only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PrismaClient}=require('@prisma/client');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const teacher=await browser.newContext({viewport}),owner=await browser.newContext({viewport}),guest=await browser.newContext({viewport});
   const tag=String(viewport.width).padStart(5,'0'),id='qa-admin-metadata-'+tag,ownerPhone='09535'+tag;
   const reg=async(ctx,phone,name)=>{const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:name,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());};
   await reg(teacher,'09536'+tag,'QA Metadata Teacher');await reg(owner,ownerPhone,'QA Metadata Owner');
   await prisma.user.update({where:{phone:ownerPhone},data:{role:'OWNER'}});
   let r=await owner.request.post(base+'/api/auth/login',{data:{identifier:ownerPhone,password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());
   const startTime=new Date(Date.now()+60*60*1000).toISOString(),endTime=new Date(Date.now()+120*60*1000).toISOString();
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),settings:{showResultAfterSubmit:'hidden',startTime,endTime,password:'local-pin'},questions:[{id:1,type:'multiple_choice',content:'QA Metadata?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
   r=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam}});assert.equal(r.status(),200,await r.text());
   const getRow=()=>prisma.exam.findUnique({where:{id}});
   const original=await getRow(),initialSettings=JSON.parse(original.settingsJson);
   const put=patch=>owner.request.put(base+'/api/admin/exams',{data:{examId:id,...patch}});
   for(const patch of [{durationMinutes:0},{durationMinutes:301},{durationMinutes:'20'},{title:'  '},{isPublic:'false'},{settings:{startTime:'2026-02-30T00:00:00Z'}},{settings:{startTime:new Date(Date.now()+180*60*1000).toISOString()}},{settings:{showResultAfterSubmit:'oops'}},{settings:{pinDigest:'bad'}},{settings:{maxViolations:-1}},{authorId:'missing-'+tag}]){
    r=await put(patch);assert.equal(r.status(),400,await r.text());assert.deepEqual(await getRow(),original);
   }
   r=await teacher.request.put(base+'/api/admin/exams',{data:{examId:id,durationMinutes:30}});assert.equal(r.status(),403);
   const page=await owner.newPage();await page.goto(base+'/admin');await page.getByRole('button',{name:/^Đề thi/}).first().click();
   const search=page.getByPlaceholder('Tìm theo Tiêu đề, Mã đề thi hoặc Tên giáo viên...');await search.fill(id);await search.press('Enter');
   await page.getByText(id,{exact:true}).filter({visible:true}).first().waitFor();
   const quick=viewport.width>768?page.getByTitle('Sửa nhanh thông tin & Tác giả đề thi'):page.getByTitle('Sửa nhanh',{exact:true});
   await quick.filter({visible:true}).first().click();
   const dialog=page.getByRole('dialog',{name:'Sửa nhanh thông tin đề thi'}),duration=dialog.getByLabel('Thời gian làm bài (phút)');
   await duration.fill('0');await dialog.getByRole('button',{name:'Lưu thay đổi'}).click();
   await dialog.getByRole('alert').getByText(/1–300 phút/).waitFor();
   assert.equal(await duration.inputValue(),'0');assert.deepEqual(await getRow(),original);
   await duration.fill('30');await dialog.getByLabel('Tiêu đề đề thi').fill(id+' revised');
   const saved=page.waitForResponse(res=>res.url().endsWith('/api/admin/exams')&&res.request().method()==='PUT');
   await dialog.getByRole('button',{name:'Lưu thay đổi'}).click();r=await saved;assert.equal(r.status(),200,await r.text());await dialog.waitFor({state:'hidden'});
   const after=await getRow(),settings=JSON.parse(after.settingsJson);
   assert.equal(after.durationMinutes,30);assert.equal(after.title,id+' revised');assert.equal(after.authorId,original.authorId);assert.equal(after.isPublic,false);assert.equal(after.questionsJson,original.questionsJson);
   assert.equal(settings.pinDigest,initialSettings.pinDigest);assert.equal(settings.startTime,startTime);assert.equal(settings.endTime,endTime);assert.equal(settings.showResultAfterSubmit,'hidden');
   assert.equal((await guest.request.get(base+'/api/exams/'+id)).status(),403);
   const [sw,w]=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'admin malformed metadata refused without DB mutation, invalid form retained, valid duration/title saved without changing PIN, hidden policy, schedule, visibility or paper');
   await teacher.close();await owner.close();await guest.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
