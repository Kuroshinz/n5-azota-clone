import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { authService,getAuthUser } from '@/server/authService';
import { issueRecoveryCode,recoverPassword } from '@/server/recoveryCodes';

const enabled=process.env.ZENOX_QA_LOCAL_DB==='1' &&
  /^postgresql:\/\/[^/]+@127\.0\.0\.1:\d+\/zenox_qa_delete(?:\?|$)/.test(process.env.DATABASE_URL||'');
const tokenRequest=(token:string)=>new NextRequest('http://localhost/api/test',{headers:{Authorization:'Bearer '+token}});
const oldPassword='LocalFixture-123';
const newPassword='LocalFixture-456';
const create=()=>authService.registerSession({fullName:'QA Credential',phone:'qa-'+crypto.randomUUID(),password:oldPassword});
describe.skipIf(!enabled)('Credential session binding (disposable localhost PostgreSQL)',()=>{
  it('uses the persisted credential and only one concurrent change succeeds',async()=>{
    const account=await create();
    const attempts=await Promise.allSettled([
      authService.changePassword(account.user.id,{oldPassword,newPassword}),
      authService.changePassword(account.user.id,{oldPassword,newPassword:'OtherLocal-789'}),
    ]);
    expect(attempts.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    expect(attempts.filter(r=>r.status==='rejected')).toHaveLength(1);
    const winner=attempts.find(r=>r.status==='fulfilled')!;
    expect((await getAuthUser(tokenRequest(winner.value.token)))?.userId).toBe(account.user.id);
    expect(await getAuthUser(tokenRequest(account.token))).toBeNull();
  });
  it('recovery-code reset revokes a login session while a fresh login works',async()=>{
    const account=await create();
    const login=await authService.loginUser(account.user.phone,oldPassword);
    const code=await issueRecoveryCode(account.user.id,oldPassword);
    expect(code).toBeTruthy();
    expect(await recoverPassword(account.user.phone,code!,newPassword)).toBe(true);
    expect(await getAuthUser(tokenRequest(login.token))).toBeNull();
    expect(await getAuthUser(tokenRequest(account.token))).toBeNull();
    expect(await recoverPassword(account.user.phone,code!,oldPassword)).toBe(false);
    const fresh=await authService.loginUser(account.user.phone,newPassword);
    expect((await getAuthUser(tokenRequest(fresh.token)))?.userId).toBe(account.user.id);
  });
});
