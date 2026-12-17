// Run only against a disposable localhost instance and local QA Owner.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const port=Number(process.env.QA_PORT || 3107);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
assert.ok(process.env.QA_TEST_ADMIN_TOKEN);
const base='http://127.0.0.1:'+port;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.QA_CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 try {
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const owner=await browser.newContext({viewport});
   const teacher=await browser.newContext({viewport});
   const guest=await browser.newContext({viewport});
   await owner.addCookies([{name:'azota_token',value:process.env.QA_TEST_ADMIN_TOKEN,url:base}]);
   const tag=viewport.width;
   const reg=await teacher.request.post(base+'/api/auth/register',{data:{fullName:'QA Export Teacher '+tag,phone:'09711'+String(tag).padStart(5,'0'),password:'FakeQA-123456'}});
   assert.equal(reg.status(),200,await reg.text());
   const id='qa-export-'+tag;
   const exam={id,title:id,durationMinutes:20,totalQuestions:1,questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'Có'},{key:'B',content:'Không'}],correctAnswer:'A'}],isPublic:true,createdAt:new Date().toISOString()};
   for(const item of [exam,{...exam,id:id+'-pin',settings:{password:'QA-private-pin'}}]){
    const published=await teacher.request.post(base+'/api/exams',{data:{publish:true,exam:item}});
    assert.equal(published.status(),200,await published.text());
   }
   const submitted=await guest.request.post(base+'/api/submissions',{data:{examId:id,studentName:'QA Export Student '+tag,answers:{1:'B'}}});
   assert.equal(submitted.status(),200,await submitted.text());
   const sub=(await submitted.json()).submission; assert.equal(sub.score,0);
   const refused=await owner.request.post(base+'/api/admin/system',{data:{action:'restore',backup:{exams:[{...exam,title:'Attempted overwrite'},{...exam,id:id+'-unexpected'}],users:[],submissions:[]}}});
   assert.equal(refused.status(),409,await refused.text());
   assert.equal((await (await teacher.request.get(base+'/api/exams/'+id)).json()).exam.title,id);
   assert.equal((await teacher.request.get(base+'/api/exams/'+id+'-unexpected')).status(),404);
   const page=await owner.newPage();
   await page.goto(base+'/admin');
   await page.getByRole('button',{name:'Khu vực chủ sở hữu'}).click();
   await page.getByText('Tạm khóa khôi phục JSON',{exact:false}).waitFor();
   assert.equal(await page.getByRole('button',{name:'Khôi phục dữ liệu từ bản sao lưu (JSON)'}).count(),0);
   const promise=page.waitForEvent('download');
   await page.getByRole('button',{name:'Xuất dữ liệu (JSON)'}).click();
   const download=await promise;
   assert.match(download.suggestedFilename(),/^Zenox_Exam_Data_Export_/);
   const raw=await fs.readFile(await download.path(),'utf8');
   const data=JSON.parse(raw);
   assert.equal(data.source,'postgresql');assert.equal(data.restorable,false);
   assert.equal(data.backup.exams.find(e=>e.id===id).title,id);
   assert.equal(data.backup.submissions.find(s=>s.id===sub.id).score,0);
   const pin=data.backup.exams.find(e=>e.id===id+'-pin').settingsJson;
   assert.ok(!pin.includes('QA-private-pin')&&!pin.includes('pinDigest'));
   assert.ok(data.backup.users.every(u=>!('passwordHash' in u)));
   const overflow=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
   assert.ok(overflow[0]<=overflow[1]+1,'Owner UI overflow '+overflow);
   console.log('PASS',viewport,'Owner export is consistent and redacted; old restore rejected without changes');
   await owner.close();await teacher.close();await guest.close();
  }
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
