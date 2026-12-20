import { mainPostgresTestEnabled } from '../qa/testDbGuard';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { authService,getAuthUser } from '@/server/authService';
import { issueRecoveryCode,recoverPassword } from '@/server/recoveryCodes';

const enabled = mainPostgresTestEnabled(process.env);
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

import {prisma} from '@/server/prisma';
import {mutateAccounts} from '@/server/accountMutation';
import {accountEditRevision} from '@/server/accountRevision';

describe.skipIf(!enabled)('Admin account mutation (disposable localhost PostgreSQL)',()=>{
  const fresh=async(role='USER')=>{
    const account=await create();
    const row=await prisma.user.update({where:{id:account.user.id},data:{role}});
    return {account,row};
  };
  it('rolls back a password change if the combined identity update is rejected',async()=>{
    const [owner,target,other]=await Promise.all([fresh('OWNER'),fresh(),fresh()]);
    const before=target.row;
    await expect(mutateAccounts(owner.row.id,[before.id],{newPassword,phone:other.row.phone},[{id:before.id,revision:accountEditRevision(before)}])).rejects.toMatchObject({code:'USER_IDENTITY_CONFLICT'});
    expect(await prisma.user.findUnique({where:{id:before.id}})).toEqual(before);
    expect((await getAuthUser(tokenRequest(target.account.token)))?.userId).toBe(before.id);
    const result=await mutateAccounts(owner.row.id,[before.id],{fullName:'New QA Name',newPassword},[{id:before.id,revision:accountEditRevision(before)}]);
    expect(result.user?.fullName).toBe('New QA Name');
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(await getAuthUser(tokenRequest(target.account.token))).toBeNull();
    expect((await authService.loginUser(before.phone,newPassword)).user.id).toBe(before.id);
  });
  it('waits for a concurrent actor demotion, then rejects a privileged write',async()=>{
    const [owner,target]=await Promise.all([fresh('OWNER'),fresh()]);
    let ready!:()=>void,release!:()=>void;
    const started=new Promise<void>(r=>{ready=r});
    const hold=new Promise<void>(r=>{release=r});
    const writing=prisma.$transaction(async tx=>{
      await tx.user.update({where:{id:owner.row.id},data:{role:'USER'}});ready();await hold;
    });
    await started;
    const result=mutateAccounts(owner.row.id,[target.row.id],{role:'ADMIN'}).then(()=> 'updated',e=>e.code);
    try{await new Promise(r=>setTimeout(r,150));}finally{release();}
    await writing;
    expect(await result).toBe('USER_MUTATION_FORBIDDEN');
    expect(await prisma.user.findUnique({where:{id:target.row.id}})).toEqual(target.row);
  });
  it('aborts stale bulk role changes, then updates all current targets in one transaction',async()=>{
    const [owner,a,b]=await Promise.all([fresh('OWNER'),fresh(),fresh()]);
    const revisions=[a.row,b.row].map(row=>({id:row.id,revision:accountEditRevision(row)}));
    const changed=await prisma.user.update({where:{id:b.row.id},data:{fullName:'Changed QA'}});
    await expect(mutateAccounts(owner.row.id,[a.row.id,b.row.id],{role:'ADMIN'},revisions,{ownerOnly:true,bulk:true})).rejects.toMatchObject({code:'USER_EDIT_CONFLICT'});
    expect(await prisma.user.findUnique({where:{id:a.row.id}})).toEqual(a.row);
    expect(await prisma.user.findUnique({where:{id:b.row.id}})).toEqual(changed);
    const result=await mutateAccounts(owner.row.id,[a.row.id,b.row.id],{role:'ADMIN'},[a.row,changed].map(row=>({id:row.id,revision:accountEditRevision(row)})),{ownerOnly:true,bulk:true});
    expect(result.count).toBe(2);
    expect(await prisma.user.count({where:{id:{in:[a.row.id,b.row.id]},role:'ADMIN'}})).toBe(2);
  });
});
