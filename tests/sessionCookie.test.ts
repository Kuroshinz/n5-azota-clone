import {beforeEach,describe,expect,it} from 'vitest';
import {NextRequest} from 'next/server';
import {clearMemoryUsers,getAuthUser} from '@/server/authService';
import {POST as register} from '@/app/api/auth/register/route';
import {POST as login} from '@/app/api/auth/login/route';
import {POST as change} from '@/app/api/auth/change-password/route';
import {POST as logout} from '@/app/api/auth/logout/route';
const phone='0980400001',password='QA-Cookie-123456',newPassword='QA-Cookie-654321';
function request(body?:object,token?:string,cookieOnly=true,https=true){
 return new NextRequest((https?'https':'http')+'://localhost/api/auth/test',{headers:{...(cookieOnly?{'x-zenox-cookie-session':'1'}:{}),...(token?{cookie:'azota_token='+token}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
}
beforeEach(()=>clearMemoryUsers());
describe('server-owned browser session cookie',()=>{
 it('registers, logs in, rotates and logs out without returning browser bearer tokens',async()=>{
  const reg=await register(request({fullName:'QA Cookie',phone,password}));expect(reg.status).toBe(200);expect(await reg.json()).not.toHaveProperty('token');
  const initial=reg.cookies.get('azota_token')!;expect(initial).toMatchObject({httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:604800});expect(reg.headers.get('cache-control')).toContain('no-store');
  expect(await getAuthUser(request(undefined,initial.value))).not.toBeNull();
  const signedIn=await login(request({identifier:phone,password}));expect(signedIn.status).toBe(200);expect(await signedIn.json()).not.toHaveProperty('token');expect(signedIn.cookies.get('azota_token')?.httpOnly).toBe(true);
  const changed=await change(request({oldPassword:password,newPassword},initial.value));expect(changed.status).toBe(200);expect(await changed.json()).not.toHaveProperty('token');
  const next=changed.cookies.get('azota_token')!;expect(next.httpOnly).toBe(true);expect(await getAuthUser(request(undefined,initial.value))).toBeNull();expect(await getAuthUser(request(undefined,next.value))).not.toBeNull();
  const out=await logout(request());expect(out.cookies.get('azota_token')).toMatchObject({value:'',httpOnly:true,secure:true,maxAge:0,path:'/'});
 });
 it('preserves explicitly legacy API tokens and loopback HTTP sessions',async()=>{
  const res=await register(request({fullName:'QA Cookie',phone,password},undefined,false,false));
  const body=await res.json();expect(body.token).toEqual(expect.any(String));expect(res.cookies.get('azota_token')).toMatchObject({value:body.token,httpOnly:true,secure:false});expect(res.headers.get('cache-control')).toContain('no-store');
 });
});
