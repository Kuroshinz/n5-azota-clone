import {mainPostgresTestEnabled} from '../qa/testDbGuard';
import {describe,it,expect} from 'vitest';
import {prisma} from '@/server/prisma';
import {createManagedAccount} from '@/server/accountMutation';
const enabled=mainPostgresTestEnabled(process.env);
describe.skipIf(!enabled)('Managed account creation PostgreSQL',()=>{
 const actor=()=>prisma.user.create({data:{fullName:'Synthetic owner',phone:'qa-'+crypto.randomUUID(),passwordHash:'fake',role:'OWNER'}});
 const input=(role='ADMIN')=>({fullName:'Synthetic account',phone:'qa-'+crypto.randomUUID().replaceAll('-','').slice(0,24),email:crypto.randomUUID()+'@example.test',password:'LocalFake-98765',role});
 for(const role of ['ADMIN','USER']){
  it('rejects creation of '+role+' after concurrent privilege loss',async()=>{
   const owner=await actor(),data=input(role);
   let started!:()=>void,release!:()=>void;
   const ready=new Promise<void>(r=>{started=r}),hold=new Promise<void>(r=>{release=r});
   const write=prisma.$transaction(async tx=>{await tx.user.update({where:{id:owner.id},data:{role:role==='ADMIN'?'ADMIN':'USER'}});started();await hold;});
   await ready;
   const creating=createManagedAccount(owner.id,data).then(()=> 'created',e=>e.code);
   try{await new Promise(r=>setTimeout(r,450));}finally{release();}
   await write;
   expect(await creating).toBe('USER_MUTATION_FORBIDDEN');
   expect(await prisma.user.count({where:{phone:data.phone}})).toBe(0);
  });
 }
 it('concurrent duplicates create exactly one account and return conflict',async()=>{
  const owner=await actor(),data=input('USER');
  const results=await Promise.all([1,2].map(()=>createManagedAccount(owner.id,data).then(()=> 'created',e=>e.code)));
  expect(results.sort()).toEqual(['USER_IDENTITY_CONFLICT','created']);
  expect(await prisma.user.count({where:{phone:data.phone}})).toBe(1);
 });
});
