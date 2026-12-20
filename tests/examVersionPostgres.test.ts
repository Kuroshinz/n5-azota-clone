import {updateExamVisibility,InvalidExamPublication} from '@/server/examVisibility';
import { mainPostgresTestEnabled } from '../qa/testDbGuard';
import { describe, it, expect } from 'vitest';
import { prisma } from '../src/server/prisma';
import { InvalidExamScore } from '../src/server/submissionScore';
import { examService } from '../src/server/examService';
import { examVersion, ExamEditConflict, ExamVersionChanged, rowEditRevision } from '../src/server/examVersion';
import { ExamScheduleConflict } from '../src/server/examAttempt';
import { type Exam } from '../src/types/exam';

const enabled = mainPostgresTestEnabled(process.env);
const delay = (ms:number) => new Promise(resolve => setTimeout(resolve,ms));
const create = async () => {
  const exam:Exam = {id:crypto.randomUUID(),title:'Local version QA',durationMinutes:20,totalQuestions:1,createdAt:new Date().toISOString(),isPublic:true,questions:[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'Yes'},{key:'B',content:'No'}],correctAnswer:'A'}]};
  await examService.saveExam(exam,{durable:true});
  return exam;
};
const changed = (exam:Exam):Exam => ({...exam,questions:[{...exam.questions[0],correctAnswer:'B'}]});
const params = (exam:Exam,attemptId=crypto.randomUUID()) => ({examId:exam.id,examVersion:examVersion(exam),attemptId,answers:{1:'A'},studentName:'QA',proctoringReport:{outScreenCount:0,fullscreenExitCount:0,totalOutDurationSeconds:0,events:[]}});

describe.skipIf(!enabled)('PostgreSQL exam version concurrency (disposable localhost)',() => {
  it('serializes confirmed bulk publication against concurrent paper revisions',async()=>{
    const ids=(await Promise.all([create(),create()])).map(e=>e.id).sort();
    await prisma.exam.updateMany({where:{id:{in:ids}},data:{isPublic:false}});
    const snapshots=await prisma.exam.findMany({where:{id:{in:ids}}});
    const revisions=snapshots.map(r=>({id:r.id,revision:rowEditRevision(r)}));
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r});const hold=new Promise<void>(r=>{release=r});
    const editing=prisma.$transaction(async tx=>{
      await tx.exam.update({where:{id:ids[1]},data:{questionsJson:'[]',totalQuestions:0}});
      entered();await hold;
    });
    await ready;
    const stale=updateExamVisibility(ids,true,revisions).then(()=>null,e=>e);
    await delay(150);release();await editing;
    expect(await stale).toBeInstanceOf(ExamEditConflict);
    const after=await prisma.exam.findMany({where:{id:{in:ids}}});
    await expect(updateExamVisibility(ids,true,after.map(r=>({id:r.id,revision:rowEditRevision(r)})))).rejects.toBeInstanceOf(InvalidExamPublication);
    expect(await prisma.exam.count({where:{id:{in:ids},isPublic:true}})).toBe(0);
  });
  it('refuses a clone whose source revision changes while waiting for the source lock',async()=>{
    const exam=await create(),source=(await examService.getExam(exam.id))!;
    const draft={...source,id:crypto.randomUUID(),title:'QA private copy',isPublic:false};
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r});const hold=new Promise<void>(r=>{release=r});
    const editor=prisma.$transaction(async tx=>{
      await tx.exam.update({where:{id:exam.id},data:{title:'New source revision'}});
      entered();await hold;
    });
    await ready;
    const clone=examService.saveExam(draft,{durable:true,createOnly:true,source:exam.id,sourceRevision:source.editRevision}).then(()=>null,e=>e);
    await delay(150);release();await editor;
    expect(await clone).toBeInstanceOf(ExamEditConflict);
    expect(await prisma.exam.findUnique({where:{id:draft.id}})).toBeNull();
    expect((await examService.getExam(exam.id))?.title).toBe('New source revision');
  });
  it('refuses a concurrent edit after an uncommitted submission is finalized',async()=>{
    const exam=await create();
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r});const hold=new Promise<void>(r=>{release=r});
    const writer=prisma.$transaction(async tx=>{
      await tx.submission.create({data:{id:crypto.randomUUID(),examId:exam.id,score:10,totalScore:10,answersJson:'{"1":"A"}',proctoringReportJson:'{}'}});
      entered();await hold;
    });
    await ready;
    const edit=examService.saveExam(changed(exam),{durable:true}).then(()=>null,e=>e);
    await delay(150);release();await writer;
    expect(await edit).toBeInstanceOf(ExamEditConflict);
    expect((await examService.getExam(exam.id))?.questions[0].correctAnswer).toBe('A');
    expect(await prisma.submission.count({where:{examId:exam.id}})).toBe(1);
  });
  it('waits for an editing transaction, rejects old-version grading and accepts the new version',async()=>{
    const exam=await create();
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r});const hold=new Promise<void>(r=>{release=r});
    const editing=prisma.$transaction(async tx=>{
      await tx.exam.update({where:{id:exam.id},data:{questionsJson:JSON.stringify(changed(exam).questions)}});
      entered();await hold;
    });
    await ready;
    const stale=examService.submitExam(params(exam),{durable:true}).then(()=>null,e=>e);
    await delay(150);release();await editing;
    expect(await stale).toBeInstanceOf(ExamVersionChanged);
    expect(await prisma.submission.count({where:{examId:exam.id}})).toBe(0);
    const result=await examService.submitExam({...params(changed(exam)),answers:{1:'B'}},{durable:true});
    expect(result.score).toBe(10);
  });
  it('deduplicates simultaneous retries under the same attempt ID and retains original answers',async()=>{
    const exam=await create();
    const data=params(exam);
    const [a,b]=await Promise.all([examService.submitExam(data,{durable:true}),examService.submitExam(data,{durable:true})]);
    expect(a.id).toBe(b.id);expect(a.score).toBe(10);expect(b.score).toBe(10);
    expect([Boolean(a.alreadySubmitted),Boolean(b.alreadySubmitted)].sort()).toEqual([false,true]);
    const retry=await examService.submitExam({...data,answers:{1:'B'}},{durable:true});
    expect(retry.alreadySubmitted).toBe(true);expect(retry.answers).toEqual({1:'A'});expect(retry.score).toBe(10);
    expect(await prisma.submission.count({where:{examId:exam.id}})).toBe(1);
  });
  it('rejects invalid stored scoring without writing a new grade or changing an existing receipt',async()=>{
    const exam=await create();
    const data=params(exam);
    const first=await examService.submitExam(data,{durable:true});
    const invalid={...exam,questions:[{...exam.questions[0],score:0.001}]};
    // Synthetic historical paper corruption, disposable DB guard above.
    await prisma.exam.update({where:{id:exam.id},data:{questionsJson:JSON.stringify(invalid.questions)}});
    await expect(examService.submitExam(params(invalid),{durable:true})).rejects.toBeInstanceOf(InvalidExamScore);
    const retry=await examService.submitExam(data,{durable:true});
    expect(retry).toMatchObject({id:first.id,score:10,totalScore:10,alreadySubmitted:true});
    expect(await prisma.submission.count({where:{examId:exam.id}})).toBe(1);
  });
  it('checks the committed schedule under the same lock as grading',async()=>{
    const exam=await create();
    const receivedAt=Date.now();
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r});const hold=new Promise<void>(r=>{release=r});
    const closing=prisma.$transaction(async tx=>{
      await tx.exam.update({where:{id:exam.id},data:{settingsJson:JSON.stringify({endTime:new Date(receivedAt-60000).toISOString()})}});
      entered();await hold;
    });
    await ready;
    const late=examService.submitExam(params(exam),{durable:true,receivedAt}).then(()=>null,e=>e);
    await delay(150);release();await closing;
    expect(await late).toBeInstanceOf(ExamScheduleConflict);
    expect(await prisma.submission.count({where:{examId:exam.id}})).toBe(0);
  });

  it('rejects a metadata edit made from a snapshot preceding a concurrent committed schedule edit',async()=>{
    const exam=await create();
    const snapshot=await examService.getExam(exam.id);
    expect(snapshot?.editRevision).toMatch(/^[a-f0-9]{64}$/);
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r});const hold=new Promise<void>(r=>{release=r});
    const startTime=new Date(Date.now()+60_000).toISOString();
    const opening=prisma.$transaction(async tx=>{
      await tx.exam.update({where:{id:exam.id},data:{settingsJson:JSON.stringify({startTime})}});
      entered();await hold;
    });
    await ready;
    const stale=examService.saveExam({...snapshot!,title:'Stale rename'},{durable:true,expected:snapshot!}).then(()=>null,e=>e);
    await delay(150);release();await opening;
    expect(await stale).toBeInstanceOf(ExamEditConflict);
    const current=await examService.getExam(exam.id);
    expect(current).toMatchObject({title:'Local version QA',settings:{startTime}});
    expect(current?.editRevision).not.toBe(snapshot!.editRevision);
    await examService.saveExam({...current!,title:'Fresh rename'},{durable:true,expected:current!});
    expect((await examService.getExam(exam.id))?.title).toBe('Fresh rename');
  });

  it('refuses a new grade after a concurrent transaction commits private visibility',async()=>{
    const exam=await create();
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r});const hold=new Promise<void>(r=>{release=r});
    const closing=prisma.$transaction(async tx=>{
      await tx.exam.update({where:{id:exam.id},data:{isPublic:false}});
      entered();await hold;
    });
    await ready;
    const denied=examService.submitExam(params(exam),{durable:true,access:{manager:false}}).then(()=>null,e=>e);
    await delay(150);release();await closing;
    expect(await denied).toMatchObject({code:'EXAM_ACCESS_CHANGED'});
    expect(await prisma.submission.count({where:{examId:exam.id}})).toBe(0);
  });

});
