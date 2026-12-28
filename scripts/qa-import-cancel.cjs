// Real production localhost; controlled file reader completion (no production inputs).
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient();
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),phone='09762'+tag;
  let r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Import Cancel',password:'QA-Import-12345'}});assert.equal(r.status(),200,await r.text());
  const actor=await prisma.user.findUnique({where:{phone}});
  const p=await ctx.newPage();
  let decline=false,alerts=0;
  p.on('dialog',async d=>{if(d.type()==='confirm'&&decline){decline=false;await d.dismiss();}else{if(d.type()==='alert')alerts++;await d.accept();}});
  await p.addInitScript(()=>{
    const original=File.prototype.text;
    window.qaFileReads={};
    File.prototype.text=function(){
      if(!this.name.startsWith('qa-'))return original.call(this);
      return new Promise(resolve=>{window.qaFileReads[this.name]=resolve;});
    };
  });
  await p.goto(base+'/teacher/create');
  const source=p.getByLabel('Văn bản nguồn của đề thi'),tab=p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}),upload=p.getByRole('button',{name:'Kéo thả file (PDF / Word)'}),file=p.locator('input[type=file][accept*=\".docx\"]'),save=p.getByRole('button',{name:'Xuất bản đề',exact:true});
  const first='Câu 1: QA original draft?\n*A. Đúng\nB. Sai';
  const newer='Câu 1: QA typed after cancel?\nA. Sai\n*B. Đúng';
  const final='Câu 1: QA second file?\n*A. Đúng\nB. Sai';
  const set=async(name)=>{await file.setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from('controlled read')});await p.waitForFunction(name=>typeof window.qaFileReads[name]==='function',name)};
  const release=async(name,text)=>p.evaluate(([n,t])=>{window.qaFileReads[n](t);delete window.qaFileReads[n]},[name,text]);
  await p.getByPlaceholder('Ví dụ: Đề kiểm tra giữa học kỳ 1 môn Toán 12').fill('QA Import '+tag);
  await tab.click();await source.fill(first);await upload.click();
  await set('qa-old.txt');assert.equal(await save.isDisabled(),true);
  await p.getByRole('button',{name:'Hủy đọc tệp · Giữ bản nháp'}).click();assert.equal(await source.inputValue(),first);
  await source.fill(newer);await upload.click();await set('qa-new.txt');
  await release('qa-old.txt','Câu 1: QA stale overwrite?\n*A. Wrong\nB. Right');
  await p.getByText('Đang phân tích cấu trúc tài liệu...',{exact:true}).waitFor();
  assert.equal(await save.isDisabled(),true);
  // The old completion cannot change persisted source or dismiss the newer progress.
  const getDraft=()=>p.evaluate(()=>Object.entries(sessionStorage).filter(([k])=>k.startsWith('zenox:teacher-create:')).map(([,v])=>JSON.parse(v)));
  const pending=await getDraft();assert.equal(pending.length,1);assert.equal(pending[0].rawText,newer);
  await release('qa-new.txt',final);await source.waitFor();assert.equal(await source.inputValue(),final);
  assert.equal((await getDraft())[0].rawText,final);assert.equal(await save.isEnabled(),true);
  // Change-file must actually open the picker from the text tab. Declining
  // replacement leaves the exact source and the prior successful filename.
  const picker=p.waitForEvent('filechooser');await p.getByRole('button',{name:'Đổi file',exact:true}).click();const chooser=await picker;decline=true;
  await chooser.setFiles({name:'qa-declined.txt',mimeType:'text/plain',buffer:Buffer.from('ignored')});
  assert.equal(await source.inputValue(),final);assert.equal(await p.getByText('qa-new.txt',{exact:true}).count(),1);
  // Switch to editing while the next read is pending (second cancellation path).
  await upload.click();await set('qa-tab-cancel.txt');await tab.click();await source.fill(newer);await release('qa-tab-cancel.txt',first);
  assert.equal(await source.inputValue(),newer);assert.equal((await getDraft())[0].rawText,newer);
  // Failed import never clears the source and remains recoverable.
  await upload.click();await set('qa-empty.txt');await release('qa-empty.txt','   ');
  await p.waitForFunction(()=>!document.body.innerText.includes('Đang phân tích cấu trúc tài liệu...'));
  assert.equal(alerts,1);await tab.click();assert.equal(await source.inputValue(),newer);
  await p.reload();await source.waitFor();assert.equal(await source.inputValue(),newer);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  assert.equal(await prisma.exam.count({where:{authorId:actor.id}}),0);
  console.log('PASS',viewport,'cancelled import cannot overwrite newer source or finish a later import; explicit replacement, working picker, failure and reload preserve draft');
  await ctx.close();
}
}finally{await browser.close();await prisma.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
