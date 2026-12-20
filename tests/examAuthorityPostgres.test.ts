import {mainPostgresTestEnabled} from '../qa/testDbGuard';
import {describe,it,expect} from 'vitest';
import {prisma} from '@/server/prisma';
import {examService} from '@/server/examService';
import {deleteEmptyExams} from '@/server/examDeletion';
import {updateExamVisibility} from '@/server/examVisibility';
import {ExamMutationForbidden} from '@/server/examAuthority';
import {rowEditRevision} from '@/server/examVersion';
import type {Exam} from '@/types/exam';
const enabled=mainPostgresTestEnabled(process.env);
const user=(role:string)=>prisma.user.create({data:{phone:'qa-'+crypto.randomUUID(),fullName:'Synthetic QA',role,passwordHash:'fake'}});
const fixture=async()=>{
  const [actor,teacher]=await Promise.all([user('ADMIN'),user('USER')]);
  const exams:Exam[]=[];
  for(let i=0;i<2;i++){
    const e:Exam={id:crypto.randomUUID(),title:'QA authority '+i,authorId:teacher.id,durationMinutes:20,totalQuestions:1,isPublic:false,createdAt:new Date().toISOString(),questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}]};
    await examService.saveExam(e,{durable:true});
    exams.push(e);
  }
  const rows=await prisma.exam.findMany({where:{id:{in:exams.map(e=>e.id)}},orderBy:{id:'asc'}});
  return {actor,teacher,exams,rows,ids:rows.map(r=>r.id),revisions:rows.map(r=>({id:r.id,revision:rowEditRevision(r)}))};
};
describe.skipIf(!enabled)('PostgreSQL exam mutation current authority',()=>{
 for(const kind of ['bulk-delete','bulk-visibility','metadata','clone'] as const){
  it('refuses '+kind+' after concurrent actor demotion and preserves all source rows',async()=>{
   const {actor,exams,rows,ids,revisions}=await fixture(),authority={actorId:actor.id,adminOnly:true};
   const clone={...exams[0],id:crypto.randomUUID(),authorId:actor.id,title:'QA clone'};
   let started!:()=>void,release!:()=>void;
   const ready=new Promise<void>(r=>{started=r}),hold=new Promise<void>(r=>{release=r});
   const writing=prisma.$transaction(async tx=>{await tx.user.update({where:{id:actor.id},data:{role:'USER'}});started();await hold;});
   await ready;
   const run=()=>kind==='bulk-delete'?deleteEmptyExams(ids,revisions,authority):
     kind==='bulk-visibility'?updateExamVisibility(ids,true,revisions,authority):
     kind==='metadata'?examService.saveExam({...exams[0],title:'Changed'},{durable:true,expected:exams[0],authority}):
     examService.saveExam(clone,{durable:true,source:exams[0].id,sourceRevision:exams[0].editRevision,createOnly:true,authority});
   const pending=run().then(()=>null,e=>e);
   try{await new Promise(r=>setTimeout(r,150));}finally{release();}
   await writing;
   expect(await pending).toBeInstanceOf(ExamMutationForbidden);
   expect(await prisma.exam.findMany({where:{id:{in:ids}},orderBy:{id:'asc'}})).toEqual(rows);
   expect(await prisma.exam.findUnique({where:{id:clone.id}})).toBeNull();
  });
 }
 it('permits ordinary author edits and rechecks cross-author override, without deadlock with concurrent grade insert',async()=>{
   const {actor,teacher,exams}=await fixture(),paper=exams[0];
   const authority={actorId:actor.id};
   await prisma.user.update({where:{id:actor.id},data:{role:'USER'}});
   await expect(examService.saveExam({...paper,title:'Denied'},{durable:true,expected:paper,authority})).rejects.toBeInstanceOf(ExamMutationForbidden);
   await expect(examService.deleteExam(paper.id,paper.editRevision,authority)).rejects.toBeInstanceOf(ExamMutationForbidden);
   const owned={...paper,title:'Teacher edit'};
   await examService.saveExam(owned,{durable:true,expected:paper,authority:{actorId:teacher.id}});
   await prisma.user.update({where:{id:actor.id},data:{role:'ADMIN'}});
   let started!:()=>void,release!:()=>void;
   const ready=new Promise<void>(r=>{started=r}),hold=new Promise<void>(r=>{release=r});
   const writing=prisma.$transaction(async tx=>{
    // Match grading lock order: exam row then FK key-share on student.
    await tx.$queryRaw`SELECT id FROM exams WHERE id=${paper.id} FOR UPDATE`;
    started();await hold;
    await tx.submission.create({data:{id:crypto.randomUUID(),examId:paper.id,userId:actor.id,score:10,totalScore:10,answersJson:'{"1":"A"}',proctoringReportJson:'{}'}});
   });
   await ready;
   const edit=examService.saveExam({...owned,title:'Admin edit'},{durable:true,expected:owned,authority});
   try{await new Promise(r=>setTimeout(r,150));}finally{release();}
   await writing;await expect(edit).resolves.toMatchObject({title:'Admin edit'});
   expect(await prisma.submission.count({where:{examId:paper.id}})).toBe(1);
 });
});
