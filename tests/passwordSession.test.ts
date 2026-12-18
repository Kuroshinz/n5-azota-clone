import { beforeEach, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { authService, clearMemoryUsers, getAuthUser } from '@/server/authService';
import { POST as register } from '@/app/api/auth/register/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as change } from '@/app/api/auth/change-password/route';

const oldPassword='FakePassword-123';
const newPassword='NewPassword-456';
const phone='0960011234';
const request=(body?:object,token?:string)=>new NextRequest('http://localhost/api/test',{
  headers:token?{Authorization:'Bearer '+token}:{},...(body?{method:'POST',body:JSON.stringify(body)}:{})
});
beforeEach(()=>clearMemoryUsers());
async function signup(){
  const r=await register(request({fullName:'QA Student',phone,password:oldPassword}));
  expect(r.status).toBe(200);
  return await r.json();
}
it('changes password, keeps the current browser authenticated, and rejects previously issued registration and login sessions',async()=>{
  const a=await signup();
  const b=await (await login(request({identifier:phone,password:oldPassword}))).json();
  expect(await getAuthUser(request(undefined,a.token))).not.toBeNull();
  expect(await getAuthUser(request(undefined,b.token))).not.toBeNull();
  const response=await change(request({oldPassword,newPassword},a.token));
  expect(response.status).toBe(200);
  const updated=await response.json();
  expect(await getAuthUser(request(undefined,a.token))).toBeNull();
  expect(await getAuthUser(request(undefined,b.token))).toBeNull();
  await expect(getAuthUser(request(undefined,b.token),{rejectInvalid:true})).rejects.toMatchObject({name:'InvalidAuthSession'});
  expect(updated.token).toBeTruthy();
  expect(response.cookies.get('azota_token')?.value).toBe(updated.token);
  expect((await getAuthUser(request(undefined,updated.token)))?.userId).toBe(a.user.id);
  expect((await login(request({identifier:phone,password:oldPassword}))).status).toBe(400);
  expect((await login(request({identifier:phone,password:newPassword}))).status).toBe(200);
});
it('invalidates credential-bound tokens after an Owner reset without changing account identity',async()=>{
  const a=await signup();
  await authService.adminResetPassword(a.user.id,newPassword);
  expect(await getAuthUser(request(undefined,a.token))).toBeNull();
  const b=await (await login(request({identifier:phone,password:newPassword}))).json();
  expect((await getAuthUser(request(undefined,b.token)))?.userId).toBe(a.user.id);
});
it('does not invalidate credential-bound sessions when profile data changes',async()=>{
  const a=await signup();
  await authService.updateProfile(a.user.id,{fullName:'New display name'});
  expect((await getAuthUser(request(undefined,a.token)))?.fullName).toBe('New display name');
});
it('preserves old-format sessions until their original expiry instead of logging all users out on deployment',async()=>{
  const a=await signup();
  const legacy=authService.createToken({userId:a.user.id,role:'USER',fullName:'QA Student'});
  expect((await getAuthUser(request(undefined,legacy)))?.userId).toBe(a.user.id);
});
it('does not accept two concurrent password changes using the same old credential',async()=>{
  const a=await signup();
  const results=await Promise.all([change(request({oldPassword,newPassword},a.token)),change(request({oldPassword,newPassword:'Different-789'},a.token))]);
  expect(results.map(r=>r.status).sort()).toEqual([200,409]);
  const winner=await results.find(r=>r.status===200)!.json();
  expect((await getAuthUser(request(undefined,winner.token)))?.userId).toBe(a.user.id);
});
