import {beforeEach,expect,it} from 'vitest';
import {NextRequest} from 'next/server';
import {clearMemoryUsers} from '@/server/authService';
import {POST as register} from '@/app/api/auth/register/route';
import {PUT as profile,GET as me} from '@/app/api/auth/me/route';
import {POST as change} from '@/app/api/auth/change-password/route';
import {GET as status,POST as recovery} from '@/app/api/auth/recovery-code/route';

const password='QA-Settings-12345';
function req(method:string,token?:string,actor?:string,body?:object){
 return new NextRequest('http://localhost/api/auth/test',{method,headers:{
  ...(token?{cookie:'azota_token='+token}:{}),...(actor!==undefined?{'x-zenox-expected-user':actor}:{})
 },...(body?{body:JSON.stringify(body)}:{})});
}
async function account(phone:string,fullName:string){
 const response=await register(req('POST',undefined,undefined,{phone,fullName,password}));
 expect(response.status).toBe(200);return {token:response.cookies.get('azota_token')!.value,user:(await response.json()).user};
}
beforeEach(()=>clearMemoryUsers());
it('rejects switched-account settings requests before reading or mutating private account state',async()=>{
 const a=await account('0980500001','QA Original A'),b=await account('0980500002','QA Original B');
 for(const response of [
  await profile(req('PUT',b.token,a.user.id,{fullName:'Wrong Account'})),
  await change(req('POST',b.token,a.user.id,{oldPassword:password,newPassword:'QA-Changed-12345'})),
  await status(req('GET',b.token,a.user.id)),
  await recovery(req('POST',b.token,a.user.id,{currentPassword:password})),
  await profile(req('PUT',b.token,'',{fullName:'Wrong Account'}))
 ]){
  expect(response.status).toBe(409);expect(response.headers.get('cache-control')).toContain('no-store');
  expect(await response.json()).toMatchObject({code:'ACCOUNT_IDENTITY_CHANGED'});
 }
 expect((await (await me(req('GET',b.token))).json()).user.fullName).toBe('QA Original B');
 expect((await profile(req('PUT',a.token,a.user.id,{fullName:'QA Correct A'}))).status).toBe(200);
 expect((await profile(req('PUT',b.token,undefined,{fullName:'QA Legacy B'}))).status).toBe(200);
 expect((await change(req('POST',b.token,b.user.id,{oldPassword:password,newPassword:'QA-Changed-12345'}))).status).toBe(200);
});
