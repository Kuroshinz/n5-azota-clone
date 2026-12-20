import {mainPostgresTestEnabled} from '../qa/testDbGuard';
import {describe,it,expect} from 'vitest';
import {prisma} from '@/server/prisma';
import {deleteConfirmedSubmission,submissionEditRevision} from '@/server/submissionDeletion';
const enabled=mainPostgresTestEnabled(process.env);
describe.skipIf(!enabled)('Admin confirmed submission PostgreSQL concurrency',()=>{
  const fixture=async()=>{
    const actor=await prisma.user.create({data:{fullName:'Local QA actor',phone:'qa-'+crypto.randomUUID(),passwordHash:'fake',role:'ADMIN'}});
    const paper=await prisma.exam.create({data:{id:crypto.randomUUID(),title:'Local QA paper',questionsJson:'[]'}});
    const row=()=>prisma.submission.create({data:{id:crypto.randomUUID(),examId:paper.id,answersJson:'{}',proctoringReportJson:'{}',score:6}});
    const [target,sibling]=await Promise.all([row(),row()]);
    return {actor,target,sibling};
  };
  for(const change of ['grade','actor'] as const){
    it('waits for concurrent '+change+' change and protects both grades',async()=>{
      const {actor,target,sibling}=await fixture();
      let started!:()=>void,release!:()=>void;
      const ready=new Promise<void>(r=>{started=r}),hold=new Promise<void>(r=>{release=r});
      const write=prisma.$transaction(async tx=>{
        if(change==='grade')await tx.submission.update({where:{id:target.id},data:{score:9}});
        else await tx.user.update({where:{id:actor.id},data:{role:'USER'}});
        started();await hold;
      });
      await ready;
      const deletion=deleteConfirmedSubmission(actor.id,target.id,submissionEditRevision(target)).then(()=> 'deleted',e=>e.code);
      try{await new Promise(r=>setTimeout(r,150));}finally{release();}
      await write;
      expect(await deletion).toBe(change==='grade'?'SUBMISSION_EDIT_CONFLICT':'SUBMISSION_DELETE_FORBIDDEN');
      const current=await prisma.submission.findUniqueOrThrow({where:{id:target.id}});
      expect(current.score).toBe(change==='grade'?9:6);
      expect(await prisma.submission.findUnique({where:{id:sibling.id}})).toEqual(sibling);
      await prisma.user.update({where:{id:actor.id},data:{role:'ADMIN'}});
      await deleteConfirmedSubmission(actor.id,target.id,submissionEditRevision(current));
      expect(await prisma.submission.findUnique({where:{id:target.id}})).toBeNull();
      expect(await prisma.submission.findUnique({where:{id:sibling.id}})).toEqual(sibling);
    });
  }
});
