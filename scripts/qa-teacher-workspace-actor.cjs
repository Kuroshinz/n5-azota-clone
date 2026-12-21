// Only synthetic data on a fresh disposable PostgreSQL service.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');
const url=new URL(process.env.DATABASE_URL);
assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_delete');assert.equal(url.search,'');assert.equal(url.hash,'');
const prisma=new PrismaClient(),password='QA-Teacher-123456';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const a=await browser.newContext({viewport}),b=await browser.newContext({viewport});
  const tag=String(viewport.width).padStart(5,'0'),id='qa-workspace-'+tag,createdTitle=id+' new';
  const reg=async(ctx,phone)=>{
   const r=await ctx.request.post(base+'/api/auth/register',{data:{phone,fullName:'QA Workspace '+phone,password}});
   assert.equal(r.status(),200,await r.text());return (await r.json()).user;
  };
  const actor=await reg(a,'09466'+tag),other=await reg(b,'09467'+tag);
  await prisma.user.update({where:{id:other.id},data:{role:'ADMIN'}});
  const login=await b.request.post(base+'/api/auth/login',{data:{identifier:'09467'+tag,password}});assert.equal(login.status(),200,await login.text());
  const cookieA=(await a.cookies(base)).find(c=>c.name==='azota_token'),cookieB=(await b.cookies(base)).find(c=>c.name==='azota_token');assert.ok(cookieA&&cookieB);
  const exam={id,title:id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
  for(const [ctx,record] of [[a,exam],[b,{...exam,id:id+'-other',title:id+'-other'}]]){
   const r=await ctx.request.post(base+'/api/exams',{data:{publish:true,exam:record}});assert.equal(r.status(),200,await r.text());
  }
  const list=await a.newPage(),draft=await a.newPage();
  await list.goto(base+'/teacher/exams');await list.getByRole('heading',{name:id,exact:true}).waitFor();
  await draft.goto(base+'/teacher/create');const title=draft.getByPlaceholder('Ví dụ: Đề kiểm tra giữa học kỳ 1 môn Toán 12');
  await title.fill(createdTitle);await draft.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
  const source=draft.getByLabel('Văn bản nguồn của đề thi'),text='Câu 1: Hai cộng hai?\nA. Ba\n*B. Bốn';
  await source.fill(text);
  await list.getByTitle('Cấu hình đề thi').click();
  const dialog=list.getByRole('dialog',{name:'Cấu hình đề thi'});await dialog.getByRole('checkbox',{name:'Đảo thứ tự câu hỏi'}).check();
  await a.addCookies([cookieB]);
  const response=(p,path,method)=>p.waitForResponse(r=>r.url().endsWith(path)&&r.request().method()===method);
  const rejected=async p=>{const r=await p;assert.equal(r.status(),409,await r.text());assert.equal((await r.json()).code,'EXAM_EDITOR_IDENTITY_CHANGED');return r;};
  let pending=response(list,'/api/exams/'+id,'PUT');await dialog.getByRole('button',{name:'Lưu cấu hình'}).click();await rejected(pending);
  await dialog.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();assert.ok(await dialog.getByRole('checkbox',{name:'Đảo thứ tự câu hỏi'}).isChecked());
  await dialog.getByRole('button',{name:'Hủy'}).click();
  pending=response(list,'/api/exams/'+id,'POST');await list.getByRole('button',{name:'Nhân bản',exact:true}).click();await rejected(pending);
  await list.getByTitle('Xóa đề thi',{exact:true}).click();
  pending=response(list,'/api/exams/'+id,'DELETE');await list.getByRole('button',{name:'Xóa vĩnh viễn'}).click();await rejected(pending);
  const before=await prisma.exam.findUniqueOrThrow({where:{id}});assert.equal(before.title,id);assert.equal(JSON.parse(before.settingsJson).shuffleQuestions,false);
  await list.getByRole('button',{name:'Tải lại danh sách'}).click();
  await list.getByText('Không tải được danh sách đề.',{exact:false}).waitFor();
  assert.equal(await list.getByRole('heading',{name:id,exact:true}).count(),0);
  assert.equal(await list.getByRole('heading',{name:id+'-other',exact:true}).count(),0);
  pending=response(draft,'/api/exams','POST');await draft.getByRole('button',{name:'Xuất bản đề',exact:true}).click();await rejected(pending);
  await draft.getByText(/Phiên đăng nhập đã thay đổi/).waitFor();
  assert.equal(await title.inputValue(),createdTitle);assert.equal(await source.inputValue(),text);
  assert.equal(await prisma.exam.count({where:{title:createdTitle}}),0);
  await a.addCookies([cookieA]);
  await list.getByRole('button',{name:'Thử lại'}).click();await list.getByRole('heading',{name:id,exact:true}).waitFor();
  assert.equal(await list.getByRole('heading',{name:id+'-other',exact:true}).count(),0);
  // Source edits made elsewhere require a fresh version before duplicating.
  const original=(await (await a.request.get(base+'/api/exams/'+id)).json()).exam;
  const edit=await a.request.put(base+'/api/exams/'+id,{data:{title:id+' updated',editRevision:original.editRevision}});assert.equal(edit.status(),200);
  pending=response(list,'/api/exams/'+id,'POST');await list.getByRole('button',{name:'Nhân bản',exact:true}).click();const stale=await pending;assert.equal(stale.status(),409);assert.equal((await stale.json()).code,'EXAM_EDIT_CONFLICT');
  assert.equal(await prisma.exam.count({where:{authorId:actor.id}}),1);
  await list.reload();await list.getByRole('heading',{name:id+' updated',exact:true}).waitFor();
  pending=response(list,'/api/exams/'+id,'POST');await list.getByRole('button',{name:'Nhân bản',exact:true}).click();const copied=await pending;assert.equal(copied.status(),200,await copied.text());
  const copy=(await copied.json()).exam;assert.equal(copy.isPublic,false);assert.equal(copy.authorId,actor.id);
  pending=response(draft,'/api/exams','POST');await draft.getByRole('button',{name:'Xuất bản đề',exact:true}).click();const published=await pending;assert.equal(published.status(),200,await published.text());
  assert.equal((await prisma.exam.findFirstOrThrow({where:{title:createdTitle}})).authorId,actor.id);
  for(const page of [list,draft]){
   const dims=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth,overflow:[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(el=>({tag:el.tagName,classes:String(el.className),right:el.getBoundingClientRect().right}))}));
   assert.ok(dims.scroll<=dims.width+1,JSON.stringify({page:page.url(),viewport,dims}));
  }
  console.log('PASS',viewport,'teacher actions and creation reject switched account; no wrong account list or writes; draft preserved; stale clone refused; correct session creates and clones');
  await a.close();await b.close();
 }
 }finally{await browser.close();await prisma.$disconnect()}
})().catch(e=>{console.error(e);process.exitCode=1});
