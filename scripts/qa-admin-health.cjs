// Disposable localhost QA only. Simulate response failure inside the test browser.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const port=Number(process.env.QA_PORT||3107);
assert.ok(Number.isInteger(port)&&port>=1024&&port<=65535);
assert.ok(process.env.QA_TEST_ADMIN_TOKEN);
const base='http://127.0.0.1:'+port;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
   const ctx=await browser.newContext({viewport});
   await ctx.addCookies([{name:'azota_token',value:process.env.QA_TEST_ADMIN_TOKEN,url:base}]);
   const actual=await ctx.request.get(base+'/api/admin/system');
   assert.equal(actual.status(),200,await actual.text());
   assert.equal((await actual.json()).system.databaseStatus,'confirmed');
   assert.equal((await ctx.request.post(base+'/api/admin/system',{data:{action:'clear_cache'}})).status(),409);
   const page=await ctx.newPage();
   await page.goto(base+'/admin');
   await page.getByRole('button',{name:'Khu vực chủ sở hữu'}).click();
   await page.getByText('Đã đọc dữ liệu PostgreSQL',{exact:true}).waitFor();
   await page.getByText('Kiểm tra lúc:',{exact:false}).waitFor();
   let failed=true;
   await page.route('**/api/admin/system',async route=>{
    if(failed&&route.request().method()==='GET')return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({success:false,system:{databaseStatus:'unavailable'}})});
    return route.continue();
   });
   await page.getByRole('button',{name:'Kiểm tra lại hệ thống'}).click();
   await page.getByText('Chưa xác nhận được dữ liệu máy chủ',{exact:true}).waitFor();
   assert.equal(await page.getByText('Đã đọc dữ liệu PostgreSQL',{exact:true}).count(),0);
   await page.getByText('Chưa xác nhận được hoạt động',{exact:true}).waitFor();
   const dims=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
   assert.ok(dims[0]<=dims[1]+1,'Admin error overflow '+dims);
   failed=false;
   await page.getByRole('button',{name:'Kiểm tra lại hệ thống'}).click();
   await page.getByText('Đã đọc dữ liệu PostgreSQL',{exact:true}).waitFor();
   assert.equal(await page.getByRole('button',{name:'Làm mới Cache'}).count(),0);
   console.log('PASS',viewport,'confirmed database, failed refresh hides stale status, recovered read, no fake cache action');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
