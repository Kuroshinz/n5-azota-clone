// Disposable localhost only, with fake teacher and paper.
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
   const ctx=await browser.newContext({viewport}),tag=String(viewport.width).padStart(5,'0'),phone='09756'+tag,title='QA Publish Receipt '+tag;
   let r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Receipt Teacher',password:'LocalFake-98765'}});assert.equal(r.status(),200,await r.text());
   const actor=await prisma.user.findUnique({where:{phone}}),key='zenox:publish-receipt:1:'+actor.id;
   const p=await ctx.newPage();p.on('dialog',d=>d.accept());await p.goto(base+'/teacher/create');
   await p.getByPlaceholder('Ví dụ: Đề kiểm tra giữa học kỳ 1 môn Toán 12').fill(title);
   await p.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
   await p.getByLabel('Văn bản nguồn của đề thi').fill('Câu 1: QA hai cộng hai?\nA. Ba\n*B. Bốn');
   let posted,confirmed,posts=0;
   await p.route('**/api/exams',async route=>{
    if(route.request().method()!=='POST')return route.continue();
    posts++;posted=route.request().postDataJSON().exam;
    const res=await route.fetch();assert.equal(res.status(),200,await res.text());confirmed=(await res.json()).exam;
    await route.abort('failed');
   });
   const lost=p.waitForEvent('requestfailed',{predicate:req=>req.url().endsWith('/api/exams')&&req.method()==='POST'});
   await p.getByRole('button',{name:'Xuất bản đề',exact:true}).click();
   await lost;await p.getByText('Không thể xác nhận đề đã được lưu. Kiểm tra kết nối rồi thử lại.').waitFor();
   assert.equal(posts,1);assert.equal(confirmed.id,posted.id);
   const stored=JSON.parse(await p.evaluate(key=>sessionStorage.getItem(key),key));
   assert.deepEqual(stored,{actorId:actor.id,id:posted.id,createdAt:posted.createdAt});
   const row=await prisma.exam.findUnique({where:{id:posted.id}});
   assert.equal(row.title,title);assert.equal(await prisma.exam.count({where:{authorId:actor.id}}),1);
   await p.unrouteAll({behavior:'wait'});await p.reload();
   await p.getByRole('button',{name:'Kiểm tra đề đã lưu'}).waitFor();
   const checked=p.waitForResponse(res=>res.url().endsWith('/api/exams/'+posted.id)&&res.request().method()==='GET');
   await p.getByRole('button',{name:'Kiểm tra đề đã lưu'}).click();r=await checked;assert.equal(r.status(),200,await r.text());
   await p.getByText('Đã tìm thấy đề đã lưu:',{exact:false}).waitFor();
   const link=p.getByRole('link',{name:'Mở đề đã lưu'});assert.equal(await link.getAttribute('href'),'/teacher/edit/'+posted.id);
   assert.ok(await p.getByRole('button',{name:'Xuất bản đề',exact:true}).isDisabled());
   // Creation draft recovery now keeps the receipt attached to retained
   // unsent work across another reload; it must not silently allocate a new ID.
   assert.deepEqual(JSON.parse(await p.evaluate(key=>sessionStorage.getItem(key),key)),stored);
   await p.reload();await p.getByRole('button',{name:'Kiểm tra đề đã lưu'}).waitFor();
   assert.deepEqual(JSON.parse(await p.evaluate(key=>sessionStorage.getItem(key),key)),stored);
   await p.getByRole('button',{name:'Kiểm tra đề đã lưu'}).click();
   await p.getByText('Đã tìm thấy đề đã lưu:',{exact:false}).waitFor();
   await p.getByRole('button',{name:'Xóa bản nháp',exact:true}).click();
   assert.equal(await p.evaluate(key=>sessionStorage.getItem(key),key),null);
   assert.equal(await p.evaluate(actor=>sessionStorage.getItem('zenox:teacher-create:1:'+actor),actor.id),null);
   assert.equal(await prisma.exam.count({where:{authorId:actor.id}}),1);assert.deepEqual(await prisma.exam.findUnique({where:{id:posted.id}}),row);
   const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
   console.log('PASS',viewport,'lost create response, reload metadata-only receipt, current owned GET binds retained draft to receipt across reload until deliberate discard; no extra POST or changes');
   await ctx.close();
  }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(error=>{console.error(error);process.exitCode=1});
