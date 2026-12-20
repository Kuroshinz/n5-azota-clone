import { mainPostgresTestEnabled } from '../qa/testDbGuard';
import { describe, it, expect } from 'vitest';
import { prisma } from '@/server/prisma';
import { accountEditRevision } from '@/server/accountRevision';
import { deleteUnusedAccounts } from '@/server/accountDeletion';

// Disposable localhost DB only. No production schema or data is accessed.
const enabled = mainPostgresTestEnabled(process.env);

describe.skipIf(!enabled)('Account deletion PostgreSQL concurrency',()=>{
  const user=(role='USER')=>prisma.user.create({data:{fullName:'Local user QA',phone:'qa-'+crypto.randomUUID(),passwordHash:'fake',role}});
  const exam=(authorId?:string)=>prisma.exam.create({data:{id:crypto.randomUUID(),title:'Local account QA',questionsJson:'[]',authorId}});
  it('preserves author, submission owner, and otherwise empty selected users atomically',async()=>{
    const [actor,teacher,student,empty]=await Promise.all([user('OWNER'),user(),user(),user()]);
    const paper=await exam(teacher.id);
    const sub=await prisma.submission.create({data:{id:crypto.randomUUID(),examId:paper.id,userId:student.id,answersJson:'{}',proctoringReportJson:'{}'}});
    await expect(deleteUnusedAccounts(actor.id,[teacher.id,empty.id])).rejects.toMatchObject({code:'USER_HAS_RECORDS'});
    await expect(deleteUnusedAccounts(actor.id,[student.id,empty.id])).rejects.toMatchObject({code:'USER_HAS_RECORDS'});
    expect((await prisma.exam.findUnique({where:{id:paper.id}}))?.authorId).toBe(teacher.id);
    expect((await prisma.submission.findUnique({where:{id:sub.id}}))?.userId).toBe(student.id);
    expect(await prisma.user.count({where:{id:{in:[teacher.id,student.id,empty.id]}}})).toBe(3);
    expect(await deleteUnusedAccounts(actor.id,[empty.id])).toBe(1);
  });
  it('waits for concurrent identity changes and refuses the entire stale selection',async()=>{
    const [actor,a,b]=await Promise.all([user('OWNER'),user(),user()]);
    const revisions=[a,b].map(row=>({id:row.id,revision:accountEditRevision(row)}));
    let ready!:()=>void,release!:()=>void;
    const started=new Promise<void>(resolve=>{ready=resolve;});
    const hold=new Promise<void>(resolve=>{release=resolve;});
    const writing=prisma.$transaction(async tx=>{await tx.user.update({where:{id:b.id},data:{fullName:'Changed identity'}});ready();await hold;});
    await started;
    const deletion=deleteUnusedAccounts(actor.id,[a.id,b.id],revisions).then(()=> 'deleted',error=>error.code);
    try{await new Promise(resolve=>setTimeout(resolve,150));}finally{release();}
    await writing;
    expect(await deletion).toBe('USER_EDIT_CONFLICT');
    expect(await prisma.user.count({where:{id:{in:[a.id,b.id]}}})).toBe(2);
    const current=await prisma.user.findMany({where:{id:{in:[a.id,b.id]}}});
    expect(await deleteUnusedAccounts(actor.id,[a.id,b.id],current.map(row=>({id:row.id,revision:accountEditRevision(row)})))).toBe(2);
  });
  for(const kind of ['exam','submission'] as const){
    it('waits for concurrent '+kind+' insert and preserves the new record',async()=>{
      const [actor,target]=await Promise.all([user('OWNER'),user()]);
      const paper=await exam();
      let inserted!:()=>void,release!:()=>void;
      const ready=new Promise<void>(resolve=>{inserted=resolve;});
      const hold=new Promise<void>(resolve=>{release=resolve;});
      const writing=prisma.$transaction(async tx=>{
        if(kind==='exam')await tx.exam.create({data:{id:crypto.randomUUID(),title:'Local concurrent QA',questionsJson:'[]',authorId:target.id}});
        else await tx.submission.create({data:{id:crypto.randomUUID(),examId:paper.id,userId:target.id,answersJson:'{}',proctoringReportJson:'{}'}});
        inserted();await hold;
      });
      await ready;
      const deletion=deleteUnusedAccounts(actor.id,[target.id]).then(()=> 'deleted',error=>error.code);
      try{await new Promise(resolve=>setTimeout(resolve,150));}
      finally{release();}
      await writing;
      expect(await deletion).toBe('USER_HAS_RECORDS');
      expect(await prisma.user.count({where:{id:target.id}})).toBe(1);
      expect(kind==='exam'?await prisma.exam.count({where:{authorId:target.id}}):await prisma.submission.count({where:{userId:target.id}})).toBe(1);
    });
  }
});
