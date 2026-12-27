// Actual localhost with disposable class DB only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const base='http://127.0.0.1:'+Number(process.env.QA_PORT||3108),route='/api/qa/classroom';
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(process.env.DATABASE_URL,process.env.ZENOX_CLASSROOM_QA_URL);
const url=new URL(process.env.DATABASE_URL);assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.pathname,'/zenox_qa_classroom');assert.equal(url.search,'');assert.equal(url.hash,'');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{
 for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
  const ctx=await browser.newContext({viewport,serviceWorkers:'block'}),tag=String(viewport.width).padStart(5,'0'),name='QA Create Intent '+tag;
  const reg=await ctx.request.post(base+'/api/auth/register',{data:{phone:'09408'+tag,fullName:'QA Create Intent',password:'QA-Create-12345'}});assert.equal(reg.status(),200,await reg.text());
  const workspace=async()=>{const res=await ctx.request.get(base+route);assert.equal(res.status(),200,await res.text());return res.json();};
  const p=await ctx.newPage();await p.goto(base+'/qa/classroom');await p.getByLabel('Tên lớp').fill(name);
  let original,realReceipt,mode='foreign',calls=0;
  await p.route('**/api/qa/classroom',async intercepted=>{
    if(intercepted.request().method()!=='POST')return intercepted.continue();
    const payload=intercepted.request().postDataJSON();if(payload.action!=='create_class')return intercepted.continue();calls++;
    if(!original)original=payload;else assert.deepEqual(payload,original);
    const actual=await intercepted.fetch();assert.equal(actual.status(),200,await actual.text());const receipt=await actual.json();
    if(!realReceipt)realReceipt=receipt;else assert.deepEqual(receipt,realReceipt);
    if(mode==='foreign'){
      const other=await ctx.request.post(base+route,{data:{...payload,name:'QA Other '+tag,requestId:randomUUID()}});assert.equal(other.status(),200,await other.text());return intercepted.fulfill({status:200,json:await other.json()});
    }
    if(mode==='lost')return intercepted.fulfill({status:503,json:{success:false,error:'QA lost response after commit'}});
    return intercepted.fulfill({response:actual});
  });
  await p.getByRole('button',{name:'Tạo lớp',exact:true}).click();await p.getByText('Mã xác nhận tạo lớp không khớp. Hãy kiểm tra lại cùng yêu cầu.',{exact:true}).waitFor();
  const intentKey=await p.evaluate(()=>Object.keys(sessionStorage).find(k=>k.startsWith('zenox:qa-class-creation:1:'))),raw=await p.evaluate(k=>sessionStorage.getItem(k),intentKey);
  assert.ok(raw);assert.equal(JSON.parse(raw).requestId,original.requestId);assert.equal((await workspace()).classes.filter(c=>c.name===name).length,1);
  mode='lost';await p.getByRole('button',{name:'Kiểm tra lại yêu cầu tạo lớp'}).click();await p.getByText('QA lost response after commit',{exact:true}).waitFor();assert.equal(await p.evaluate(k=>sessionStorage.getItem(k),intentKey),raw);
  await p.reload();await p.getByRole('button',{name:'Kiểm tra lại yêu cầu tạo lớp'}).waitFor();assert.equal(await p.getByLabel('Tên lớp').inputValue(),name);assert.ok(await p.getByLabel('Tên lớp').isDisabled());
  mode='real';await p.getByRole('button',{name:'Kiểm tra lại yêu cầu tạo lớp'}).click();await p.getByText('Đã tạo lớp.',{exact:true}).waitFor();
  assert.equal(calls,3);assert.equal(await p.evaluate(k=>sessionStorage.getItem(k),intentKey),null);
  const rows=(await workspace()).classes.filter(c=>c.name===name);assert.equal(rows.length,1);assert.equal(rows[0].id,realReceipt.id);assert.equal(await p.getByLabel('Lớp đang chọn').inputValue(),realReceipt.id);
  const conflict=await ctx.request.post(base+route,{data:{...original,name:name+' different'}});assert.equal(conflict.status(),409,await conflict.text());assert.equal((await conflict.json()).code,'CLASS_CREATION_REQUEST_CHANGED');
  const final=(await workspace()).classes.filter(c=>c.name===name);assert.equal(final.length,1);assert.equal(final[0].join_code,rows[0].join_code);
  const [sw,w]=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sw<=w+1);
  console.log('PASS',viewport,'class creation survives foreign receipt, lost response and reload; exact replay creates one classroom and keeps invitation unchanged');
  await ctx.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
