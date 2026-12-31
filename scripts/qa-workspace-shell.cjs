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
  await nav.waitFor();await header.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.querySelector('.zd-side [aria-label="Đăng xuất"]') &&
    document.querySelector('.zd-side a[href="/teacher/dashboard"]') &&
    document.querySelector('.zd-side [aria-current="page"]'));
  const snow=page.locator('.zx-snow');assert.equal(await snow.count(),1);assert.equal(await snow.isVisible(),true);assert.equal(await snow.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  const particles=await snow.locator('span').evaluateAll(elements=>elements.filter(el=>getComputedStyle(el).display!=='none').length);assert.equal(particles,(await page.viewportSize()).width<=660?14:30);
  const value=await page.evaluate(()=>{
   const a=document.querySelector('.zd-side'),b=document.querySelector('.zx-bar'),w=document.querySelector('.zd');const r=a.getBoundingClientRect(),q=b?.getBoundingClientRect(),s=getComputedStyle(a),t=b?getComputedStyle(b):null;
   return {sidebar:[r.x,r.y,r.width,r.height],sidebarColor:s.backgroundColor,sidebarRadius:s.borderTopLeftRadius,header:q?[q.x,q.width,q.height]:null,headerColor:t?.backgroundColor??null,canvas:getComputedStyle(w).backgroundColor,active:getComputedStyle(a.querySelector('[aria-current="page"]')).backgroundColor,overflow:document.documentElement.scrollWidth>innerWidth+1};
  });
  assert.equal(value.overflow,false,'overflow on '+path);assert.equal(value.sidebarColor,'rgb(255, 255, 255)');assert.equal(value.active,'rgb(232, 241, 255)');assert.equal(value.canvas,'rgb(248, 247, 244)');assert.equal(value.sidebar[0],(await page.viewportSize()).width>960?12:0);
  // Mobile nav has a fixed position; it may scroll internally, but never the document.
  return value;
 }
 for(const width of [1280,390]){
   await page.setViewportSize({width,height:844});const home=await shell('/');
   assert.equal(home.header,null,'home must not render duplicate breadcrumb');
   const pet=page.getByRole('button',{name:'Chạm vào pet Zenox',exact:true});
   await pet.waitFor();
   await page.waitForFunction(()=>{const img=document.querySelector('.zx-pet-button img');return img?.complete&&img.naturalWidth>0});
   const bounds=await page.locator('.zx-pet-world').evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,pointer:getComputedStyle(el).pointerEvents}});
   assert.equal(bounds.x,0);assert.equal(bounds.y,0);assert.equal(bounds.w,width);assert.equal(bounds.h,844);assert.equal(bounds.pointer,'none');
   await page.waitForFunction(()=>document.querySelector('.zx-pet-button')?.getAttribute('data-motion')==='walk',{},{timeout:10000});
   const initial=await pet.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.left,y:r.top}});
   await page.waitForFunction(previous=>{const r=document.querySelector('.zx-pet-button').getBoundingClientRect();return Math.abs(r.left-previous.x)>8},initial);
   assert.ok(await pet.evaluate((el,previous)=>Math.abs(el.getBoundingClientRect().top-previous.y)<2,initial),'walking sprite travels horizontally along the floor rather than floating');
   assert.equal(await pet.locator('.zx-pet-foot-left').evaluate(el=>getComputedStyle(el).display),'block');
   assert.equal(await pet.locator('.zx-pet-foot-right').evaluate(el=>getComputedStyle(el).display),'block');
   // Cancel the movement engine itself without clicking or hovering over the pet.
   if(width===1280){
     await page.waitForFunction(()=>document.querySelector('.zx-pet-button')?.getAnimations().some(a=>a.playState==='running'));
     const beforeCancel=await pet.evaluate(el=>{const count=Number(el.dataset.walksDone);el.getAnimations().filter(a=>a.playState==='running').forEach(a=>a.cancel());return count});
     await page.waitForFunction(count=>Number(document.querySelector('.zx-pet-button')?.dataset.walksDone)>count,beforeCancel,{timeout:15000});
   }
   await page.emulateMedia({reducedMotion:'reduce'});
   // A system reduced-motion preference must not require clicking the pet to start.
   await page.waitForFunction(()=>document.querySelector('.zx-pet-button')?.dataset.motion==='walk',{},{timeout:10000});
   const gentleStart=await pet.evaluate(el=>el.getBoundingClientRect().left);
   await page.waitForFunction(x=>Math.abs(document.querySelector('.zx-pet-button').getBoundingClientRect().left-x)>8,gentleStart);
   assert.equal(await pet.evaluate(el=>getComputedStyle(el.querySelector('.zx-pet-body')).animationName),'none');
   assert.equal(await pet.locator('.zx-pet-foot-left').evaluate(el=>getComputedStyle(el).display),'block');
   assert.ok(await pet.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}));
   // The full viewport overlay itself must not intercept exam entry.
   assert.ok(await page.getByRole('textbox',{name:'Mã đề hoặc liên kết'}).evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return hit===el||el.contains(hit)}));
   await page.emulateMedia({reducedMotion:'no-preference'});
   for(const path of ['/teacher/dashboard','/classroom','/teacher/exams','/teacher/create','/settings','/#history','/updates']){
     const current=await shell(path);assert.deepEqual(current,home,'inconsistent borderless workspace at '+width+' '+path);
     await pet.waitFor();
   }
   console.log('PASS autonomous pet normal/reduced motion, cancellation recovery, grounded walking and click-safe overlay',width);
   if(width===390){const menu=page.getByRole('button',{name:'Menu khác'});assert.equal(await page.getByRole('link',{name:'Cài đặt',exact:true}).count(),0);await menu.click();await page.getByRole('link',{name:'Cài đặt',exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.keyboard.press('Escape');assert.equal(await menu.getAttribute('aria-expanded'),'false');console.log('PASS compact mobile navigation and secondary menu');}
 console.log('PASS shared sidebar, no top breadcrumb, active state, canvas and width across eight workspace routes',width);
 }
 // Public release history and version-scoped dismissal require no new database tables.
 // Older browser/power-saving environments: fresh load with Web Animations disabled
 // and reduced motion active, no pointer, key, or click needed to start two steps.
 const fallbackCtx=await browser.newContext({storageState:await ctx.storageState(),viewport:{width:1280,height:800},reducedMotion:'reduce'});
 const fallbackPage=await fallbackCtx.newPage();
 await fallbackPage.addInitScript(()=>Object.defineProperty(Element.prototype,'animate',{value:undefined,writable:true,configurable:true}));
 await fallbackPage.goto(base+'/');
 const fallbackPet=fallbackPage.getByRole('button',{name:'Chạm vào pet Zenox',exact:true});
 await fallbackPet.waitFor();
 await fallbackPage.waitForFunction(()=>{const el=document.querySelector('.zx-pet-button');return el?.dataset.engine==='css'&&el.dataset.motion==='walk'},{},{timeout:10000});
 const fallbackX=await fallbackPet.evaluate(el=>el.getBoundingClientRect().left);
 await fallbackPage.waitForFunction(x=>Math.abs(document.querySelector('.zx-pet-button').getBoundingClientRect().left-x)>8,fallbackX);
 await fallbackPage.waitForFunction(()=>Number(document.querySelector('.zx-pet-button')?.dataset.walksDone)>=2,{},{timeout:12000});
 await fallbackCtx.close();
 console.log('PASS autonomous CSS fallback from fresh page with reduced motion, two completed walks');
 const releaseGuest=await browser.newContext();
 const publicRelease=await releaseGuest.newPage();
 await publicRelease.goto(base+'/updates');
 await publicRelease.getByRole('heading',{name:'Lịch sử cập nhật',exact:true}).waitFor();
 const publishedDays=await publicRelease.locator('.zx-release-card time').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('datetime')));
 assert.equal(new Set(publishedDays).size,publishedDays.length);
 assert.deepEqual(publishedDays,[...publishedDays].sort().reverse());
 const dec31=publicRelease.locator('.zx-release-card').filter({has:publicRelease.locator('time[datetime="2026-12-31"]')});
 assert.equal(await dec31.count(),1);
 assert.ok(await dec31.locator('.zx-release-entry').count()>=5);
 assert.ok(await publicRelease.getByText('v2026.12.31.5',{exact:true}).isVisible());
 await releaseGuest.close();
 await page.setViewportSize({width:1280,height:800});
 await shell('/');
 const notice=page.getByRole('complementary',{name:'Thông báo cập nhật mới'});await notice.waitFor();
 await notice.getByRole('button',{name:'Ẩn thông báo cập nhật'}).click();
 await page.reload();await page.getByRole('heading',{name:/^Xin chào/}).waitFor();
 assert.equal(await notice.count(),0);
 await page.getByRole('link',{name:'Lịch sử cập nhật',exact:true}).click();
 await page.getByRole('heading',{name:'Lịch sử cập nhật',exact:true}).waitFor();
 await page.getByRole('button',{name:'Ẩn pet',exact:true}).click();assert.equal(await page.locator('.zx-pet-world').count(),0);
 await page.reload();await page.getByRole('button',{name:'Hiện pet',exact:true}).waitFor();assert.equal(await page.locator('.zx-pet-world').count(),0);
 await page.getByRole('button',{name:'Hiện pet',exact:true}).click();await page.getByRole('button',{name:'Chạm vào pet Zenox',exact:true}).waitFor();
 console.log('PASS daily grouped public update timeline, dismissible notice, persistent pet toggle');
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
 // Short desktop viewport: every label and footer must stay in normal flow.
 await page.setViewportSize({width:1024,height:595});
 await page.goto(base+'/#history');
 await page.getByRole('link',{name:'Lịch sử',exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.zd-side .zd-profile'));
 await page.evaluate(()=>{document.querySelector('.zd-side').scrollTop=0});
 const geometry=await page.locator('.zd-side').evaluate(nav=>{
   const visible=[...nav.children].filter(el=>getComputedStyle(el).display!=='none');
   const bounds=visible.map(el=>el.getBoundingClientRect());
   const credit=nav.querySelector('.zx-dev-credit'),label=nav.querySelector('.zd-nav-label');
   const labelRange=document.createRange();labelRange.selectNodeContents(label);
   return {nonOverlap:bounds.every((r,i)=>!i||r.top>=bounds[i-1].bottom-1),labelFits:labelRange.getBoundingClientRect().bottom<=label.getBoundingClientRect().bottom+1,creditBg:getComputedStyle(credit).backgroundColor,scrollable:nav.scrollHeight>=nav.clientHeight,creditDisplay:getComputedStyle(credit).display};
 });
 assert.equal(geometry.nonOverlap,true);assert.equal(geometry.labelFits,true);assert.equal(geometry.creditBg,'rgba(0, 0, 0, 0)');assert.equal(geometry.creditDisplay,'block');assert.equal(geometry.scrollable,true);
 await page.locator('.zx-dev-credit').scrollIntoViewIfNeeded();
 assert.ok(await page.locator('.zx-dev-credit').evaluate(el=>el.getBoundingClientRect().bottom<=el.parentElement.getBoundingClientRect().bottom+1));
 await page.setViewportSize({width:1280,height:800});
 console.log('PASS short desktop sidebar headings, profile and developer credit without overlap');
 await page.goto(base+'/teacher/create');
 const guideTip=page.getByRole('complementary',{name:'Tạo đề từ tệp hoặc văn bản',exact:true});
 await guideTip.waitFor();assert.ok(await guideTip.getByRole('link',{name:/Xem hướng dẫn/}).isVisible());
 await guideTip.getByRole('button',{name:'Ẩn hướng dẫn: Tạo đề từ tệp hoặc văn bản'}).click();
 await page.reload();await page.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).waitFor();
 assert.equal(await guideTip.count(),0);
 await page.getByRole('link',{name:'Hướng dẫn sử dụng',exact:true}).click();
 await page.getByRole('heading',{name:'Định dạng Word, Markdown và công thức',exact:true}).waitFor();
 const sample=await page.locator('.zx-guide-sample').innerText();
 assert.match(sample,/Đáp số: 2/);
 await page.goto(base+'/teacher/create');
 await page.getByRole('button',{name:'Soạn thảo & Chỉnh sửa'}).click();
 const toolbox=page.getByRole('region',{name:'Công cụ soạn đề theo môn'});
 await toolbox.getByRole('button',{name:'Vật lí',exact:true}).click();
 await toolbox.getByRole('button',{name:'Dùng mẫu Vật lí',exact:true}).click();
 await page.getByText('2 câu đã bóc tách',{exact:true}).waitFor();
 assert.match(await page.getByLabel('Văn bản nguồn của đề thi').inputValue(),/\\cos/);
 await page.getByLabel('Văn bản nguồn của đề thi').fill(sample);
 await page.getByText('3 câu đã bóc tách',{exact:true}).waitFor();
await page.getByLabel('Văn bản nguồn của đề thi').fill('Câu 1: Hai cộng hai bằng bao nhiêu?\n*A. 4\nB. 3\nC. 2\nD. 1');
await page.locator('.zx-key-panel summary').click();
const key=page.getByLabel('Đáp án nhanh câu 1',{exact:true});
assert.equal(await key.inputValue(),'A');
await key.selectOption('B');
assert.equal(await key.inputValue(),'B');
await page.locator('#zx-create-review').getByRole('button',{name:'Hoàn tác',exact:true}).click();
assert.equal(await key.inputValue(),'A');
await page.setViewportSize({width:390,height:844});
assert.ok(await page.locator('.zx-key-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
await page.setViewportSize({width:1280,height:800});
console.log('PASS answer grid, edit, undo, mobile');
 // Promote only the disposable fixture account; never production.
 const {PrismaClient}=require('@prisma/client'),prisma=new PrismaClient();
 try{await prisma.user.update({where:{phone:'0964400051'},data:{role:'ADMIN'}});}finally{await prisma.$disconnect();}
 await page.goto(base+'/admin');await page.getByRole('heading',{name:'Quản trị hệ thống',exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.zd')?.getAttribute('data-zx-theme')==='dark');
 assert.equal(await page.locator('.zd-side').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(28, 43, 60)');
 assert.equal(await page.locator('.zenox-admin-header').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(28, 43, 60)');
 assert.equal(await page.locator('[aria-label="Thao tác quản trị nhanh"]').count(),0);
 assert.ok(await page.getByRole('button',{name:'Hệ thống',exact:true}).isVisible());
 await page.getByRole('button',{name:/^Người dùng( |$)/}).click();
await page.getByLabel('Lọc hoạt động tài khoản').selectOption('unused');
await page.getByLabel('Sắp xếp tài khoản').selectOption('oldest');
await page.locator('tbody').getByText('QA Workspace shell',{exact:true}).first().waitFor();
await page.getByLabel('Lọc hoạt động tài khoản').selectOption('created');
assert.equal(await page.locator('tbody').getByText('QA Workspace shell',{exact:true}).count(),0);
await page.getByRole('button',{name:/^Đề thi( |$)/}).click();
await page.getByLabel('Lọc lượt nộp').selectOption('empty');
await page.getByLabel('Sắp xếp đề thi').selectOption('submissions');
console.log('PASS activity and submission filters');
console.log('PASS persistent dark theme across settings, admin, teacher, Classroom and home; single admin navigation');
 await page.goto(base+'/classroom');await page.waitForFunction(()=>document.querySelector('.zd')?.getAttribute('data-zx-theme')==='dark');
 await page.getByRole('button',{name:'Giao diện sáng'}).click();await page.waitForFunction(()=>!document.querySelector('.zd')?.hasAttribute('data-zx-theme'));
 console.log('PASS approved blue/teal palette, shared light theme and selectable dark theme');
 await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.zx-snow').isVisible(),false);
 await page.emulateMedia({reducedMotion:'no-preference'});assert.equal(await page.locator('.zx-snow').isVisible(),true);
 const guest=await browser.newContext();const login=await guest.newPage();await login.goto(base+'/login');assert.equal(await login.locator('.zx-snow').isVisible(),true);await login.getByRole('link',{name:/Hướng dẫn sử dụng cho người mới/}).waitFor();
 await login.getByText('Dev by Zenox Development',{exact:true}).waitFor();
 await login.waitForFunction(()=>document.querySelector('.zx-auth-brand img')?.naturalWidth===192);
 const icon=await guest.request.get(base+'/icons/zenox-v2-512.png');assert.equal(icon.status(),200);assert.match(icon.headers()['content-type'],/image\/png/);
 await login.goto(base+'/guide#dinh-dang-word');await login.getByRole('heading',{name:'Định dạng Word, Markdown và công thức',exact:true}).waitFor();
 assert.equal(new URL(login.url()).pathname,'/guide');
 assert.equal(await login.getByRole('heading',{name:'Quản trị và xử lý vi phạm',exact:true}).count(),0);
 await guest.close();
 console.log('PASS public guide, role sections, sample import, per-account dismiss and revisit');
 console.log('PASS snowfall is non-interactive, responsive, and respects reduced motion');
 await ctx.close();
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
