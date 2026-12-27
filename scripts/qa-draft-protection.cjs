// Localhost, fixture data and intercepted APIs only. Never writes production.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs/promises');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
const version='a'.repeat(64), name='QA Guest';
const exam={id:'qa-draft-protection',title:'QA draft protection',durationMinutes:20,totalQuestions:1,isPublic:true,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',rawText:'QA',content:'QA question',score:10,options:[{key:'A',content:'Chọn A'},{key:'B',content:'Chọn B'}]}]};
const identity='guest:'+JSON.stringify([name,'']);
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const index='zenox:attempt:index:1:'+hash([exam.id,identity,false]);
const key='zenox:attempt:1:'+hash([exam.id,identity,false,exam.questions.map(q=>[q.id,q.type,q.content,q.options,q.subItems,q.audioUrl])]);
const saved={attemptId:'12345678-1234-1234-1234-123456789abc',examVersion:version,answers:{1:'A'},flags:[],order:[{id:1,options:['A','B']}],current:0,mode:'all'};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport,serviceWorkers:'block'});
   let starts=0;
   await ctx.route('**/api/**',r=>{
    const path=new URL(r.request().url()).pathname;
    const reply=(data,status=200)=>r.fulfill({status,json:data});
    if(path==='/api/auth/me')return reply({success:false},401);
    if(path==='/api/exams/'+exam.id)return reply({success:true,exam,examVersion:version,serverNow:Date.now()});
    if(path==='/api/exams/'+exam.id+'/attempt'){starts++;const now=Date.now();return reply({success:true,examId:exam.id,attemptId:r.request().postDataJSON().attemptId,examVersion:version,userId:null,attemptToken:now+'.'+(now+1200000)+'.'+version,policy:{durationMinutes:exam.durationMinutes,shuffleQuestions:!!exam.settings?.shuffleQuestions,shuffleOptions:!!exam.settings?.shuffleOptions,enableProctoring:!!exam.settings?.enableProctoring,maxViolations:exam.settings?.maxViolations??3},serverNow:now,deadline:now+1200000});}
    return reply({success:false},404);
   });
   const p=await ctx.newPage();
   const launch=async()=>{await p.getByPlaceholder('Nhập họ và tên của bạn để nộp bài...').fill(name);await p.getByRole('button',{name:'Bắt đầu làm bài thi'}).click();};
   const setRaw=raw=>p.evaluate(({key,index,raw})=>{sessionStorage.setItem(key,raw);sessionStorage.removeItem(index);},{key,index,raw});
   const getRaw=()=>p.evaluate(key=>sessionStorage.getItem(key),key);
   const download=async()=>{const pending=p.waitForEvent('download');await p.getByRole('button',{name:'Tải bản nháp đã lưu',exact:true}).click();const d=await pending;return {name:d.suggestedFilename(),text:await fs.readFile(await d.path(),'utf8')};};
   await p.goto(base+'/exam/'+exam.id);
   const raw='{broken QA bytes';await setRaw(raw);await launch();
   await p.getByText('Bản nháp đã lưu không thể tiếp tục',{exact:false}).waitFor();
   assert.equal(starts,0);assert.equal(await getRaw(),raw);const bad=await download();assert.equal(bad.name,'Zenox-ban-nhap-goc.txt');assert.equal(bad.text,raw);
   assert.equal(await p.getByRole('link',{name:'Mở lượt khác trong thẻ mới (giữ bản nháp cũ)'}).getAttribute('rel'),'noopener noreferrer');
   const expired=JSON.stringify({...saved,deadline:Date.now()-90000000});await setRaw(expired);await launch();
   await p.getByText('Bản nháp đã lưu không thể tiếp tục',{exact:false}).waitFor();assert.equal(starts,0);assert.equal(await getRaw(),expired);
   const good=await download();assert.equal(good.name,'Zenox-bai-lam-chua-nop.json');assert.deepEqual(JSON.parse(good.text).answers,{1:'A'});
   const valid=JSON.stringify({...saved,deadline:Date.now()+120000,attemptToken:Date.now()+'.'+(Date.now()+120000)+'.'+version});await setRaw(valid);await launch();
   await p.getByText('Đã khôi phục bài trong thẻ này',{exact:true}).waitFor();await p.getByText('Hoàn thành 1/1 câu',{exact:true}).waitFor();
   assert.equal(starts,0);const persisted=JSON.parse(await getRaw());assert.equal(persisted.attemptId,saved.attemptId);assert.deepEqual(persisted.answers,{1:'A'});
   const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(dims[0]<=dims[1]+1,'Overflow '+dims);
   console.log('PASS',viewport,'unreadable and expired drafts protected/exported even without index; valid draft resumes');await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
