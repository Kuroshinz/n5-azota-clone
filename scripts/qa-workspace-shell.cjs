// Verify computed workspace geometry against the real built UI with a disposable account.
const assert=require('node:assert/strict'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108);
const db=new URL(process.env.DATABASE_URL);assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);assert.equal(db.hostname,'127.0.0.1');assert.equal(db.pathname,'/zenox_qa_classroom');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const ctx=await browser.newContext({viewport:{width:1280,height:800}});
 const res=await ctx.request.post(base+'/api/auth/register',{data:{phone:'0964400051',fullName:'QA Workspace shell',password:'QA-Shell-12345'}});assert.equal(res.status(),200,await res.text());
 const role=await ctx.request.post(base+'/api/classroom',{data:{action:'set_role',role:'teacher'}});assert.equal(role.status(),200,await role.text());
 const page=await ctx.newPage();
 async function shell(path){
  await page.goto(base+path);
  const nav=page.getByRole('navigation',{name:'Điều hướng chính'}),header=page.getByRole('navigation',{name:'Vị trí hiện tại'});
  await nav.waitFor();await header.waitFor();
  await page.waitForFunction(()=>document.querySelector('.zd-side [aria-label="Đăng xuất"]'));
  const snow=page.locator('.zx-snow');assert.equal(await snow.count(),1);assert.equal(await snow.isVisible(),true);assert.equal(await snow.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  const particles=await snow.locator('span').evaluateAll(elements=>elements.filter(el=>getComputedStyle(el).display!=='none').length);assert.equal(particles,(await page.viewportSize()).width<=660?14:30);
  const value=await page.evaluate(()=>{
   const a=document.querySelector('.zd-side'),b=document.querySelector('.zx-bar'),w=document.querySelector('.zd');const r=a.getBoundingClientRect(),q=b.getBoundingClientRect(),s=getComputedStyle(a),t=getComputedStyle(b);
   return {sidebar:[r.x,r.y,r.width,r.height],sidebarColor:s.backgroundColor,sidebarRadius:s.borderTopLeftRadius,header:[q.x,q.width,q.height],headerColor:t.backgroundColor,canvas:getComputedStyle(w).backgroundColor,active:getComputedStyle(a.querySelector('[aria-current="page"]')).backgroundColor,overflow:document.documentElement.scrollWidth>innerWidth+1};
  });
  assert.equal(value.overflow,false,'overflow on '+path);assert.equal(value.sidebarColor,'rgb(255, 255, 255)');assert.equal(value.active,'rgb(234, 240, 255)');assert.equal(value.canvas,'rgb(242, 245, 248)');assert.equal(value.sidebar[0],0);
  // Mobile nav has a fixed position; it may scroll internally, but never the document.
  return value;
 }
 for(const width of [1280,390]){
   await page.setViewportSize({width,height:844});const home=await shell('/');
   for(const path of ['/teacher/dashboard','/classroom','/teacher/exams','/teacher/create','/settings','/#history'])assert.deepEqual(await shell(path),home,'inconsistent workspace at '+width+' '+path);
   console.log('PASS shared sidebar, header, active state, canvas and width across seven workspace routes',width);
 }
 await page.setViewportSize({width:1280,height:800});const expanded=await shell('/');
 await page.getByRole('button',{name:'Thu gọn hoặc mở rộng menu'}).click();await page.waitForFunction(()=>document.querySelector('.zd.small'));
 const compact=await page.locator('.zd-side').evaluate(el=>el.getBoundingClientRect().width);assert.ok(compact<expanded.sidebar[2]);
 await page.goto(base+'/classroom');await page.waitForFunction(()=>document.querySelector('.zd.small'));assert.equal(await page.locator('.zd-side').evaluate(el=>el.getBoundingClientRect().width),compact);
 await page.getByRole('button',{name:'Thu gọn hoặc mở rộng menu'}).click();await page.waitForFunction(()=>!document.querySelector('.zd.small'));
 await page.getByRole('button',{name:'Giao diện tối'}).click();await page.waitForFunction(()=>document.querySelector('.zd')?.getAttribute('data-zx-theme')==='dark');
 assert.equal(await page.locator('.zd').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(17, 30, 43)');
 for(const path of ['/settings','/teacher/create','/teacher/dashboard','/teacher/exams','/classroom','/']){
   await page.goto(base+path);await page.waitForFunction(()=>document.querySelector('.zd')?.getAttribute('data-zx-theme')==='dark');
   assert.equal(await page.locator('.zd').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(17, 30, 43)','dark canvas '+path);
   assert.equal(await page.locator('.zd-side').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(28, 43, 60)','dark sidebar '+path);
 }
 // Promote only the disposable fixture account; never production.
 const {PrismaClient}=require('@prisma/client'),prisma=new PrismaClient();
 try{await prisma.user.update({where:{phone:'0964400051'},data:{role:'ADMIN'}});}finally{await prisma.$disconnect();}
 await page.goto(base+'/admin');await page.getByRole('heading',{name:'Quản trị hệ thống',exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.zd')?.getAttribute('data-zx-theme')==='dark');
 assert.equal(await page.locator('.zd-side').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(28, 43, 60)');
 assert.equal(await page.locator('.zenox-admin-header').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(28, 43, 60)');
 assert.equal(await page.locator('[aria-label="Thao tác quản trị nhanh"]').count(),0);
 assert.ok(await page.getByRole('button',{name:'Hệ thống',exact:true}).isVisible());
 console.log('PASS persistent dark theme across settings, admin, teacher, Classroom and home; single admin navigation');
 await page.goto(base+'/classroom');await page.waitForFunction(()=>document.querySelector('.zd')?.getAttribute('data-zx-theme')==='dark');
 await page.getByRole('button',{name:'Giao diện sáng'}).click();await page.waitForFunction(()=>!document.querySelector('.zd')?.hasAttribute('data-zx-theme'));
 console.log('PASS approved blue/teal palette, shared light theme and selectable dark theme');
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.zx-snow').isVisible(),false);
 await page.emulateMedia({reducedMotion:'no-preference'});assert.equal(await page.locator('.zx-snow').isVisible(),true);
 const guest=await browser.newContext();const login=await guest.newPage();await login.goto(base+'/login');assert.equal(await login.locator('.zx-snow').isVisible(),true);await guest.close();
 console.log('PASS snowfall is non-interactive, responsive, and respects reduced motion');
 await ctx.close();
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
