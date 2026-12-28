import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { classroomQaEnabled } from './guard';
import { ClassroomQA, localClassroomDb } from './service';

it('refuses non-local connection strings even when explicitly opted in',()=>{
  vi.stubEnv('ZENOX_QA_LOCAL_DB','1');vi.stubEnv('ZENOX_CLASSROOM_QA_URL','postgresql://qa@remote.invalid:5432/zenox_qa_classroom');
  try{expect(()=>localClassroomDb()).toThrow('Requires explicitly enabled disposable localhost');}
  finally{vi.unstubAllEnvs();}
});
const enabled=classroomQaEnabled();
describe.skipIf(!enabled)('Classroom and immutable assignments — isolated PostgreSQL',()=>{
  let db:PrismaClient,service:ClassroomQA;
  beforeAll(()=>{db=localClassroomDb();service=new ClassroomQA();});
  afterAll(async()=>{await service?.close();await db?.$disconnect();});
  const user=()=>db.user.create({data:{phone:'qa-'+randomUUID(),fullName:'QA Fixture',passwordHash:'not-a-real-password'}});
  const questions=[{id:1,type:'multiple_choice',content:'QA?',rawText:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A',explanation:'Hidden'}];
  async function fixture(openOffset=-60000,closeOffset=600000){
    const [teacher,other,student,outsider]=await Promise.all([user(),user(),user(),user()]);
    const paper=await db.exam.create({data:{id:randomUUID(),title:'QA',authorId:teacher.id,questionsJson:JSON.stringify(questions),durationMinutes:5,totalQuestions:1}});
    const classId=await service.createClass(teacher.id,'Lớp QA');
    await service.enroll(teacher.id,classId,student.id);
    const assignmentId=await service.assign(teacher.id,classId,paper.id,new Date(Date.now()+openOffset),new Date(Date.now()+closeOffset));
    return {teacher,other,student,outsider,paper,classId,assignmentId};
  }
  it('isolates classroom ownership and snapshots the assigned roster',async()=>{
    const f=await fixture();
    await expect(service.enroll(f.other.id,f.classId,f.outsider.id)).rejects.toThrow('CLASS_ACCESS_DENIED');
    const otherClass=await service.createClass(f.other.id,'Lớp khác');
    await expect(service.assign(f.other.id,otherClass,f.paper.id,new Date(),new Date(Date.now()+60000))).rejects.toThrow('EXAM_ACCESS_DENIED');
    await expect(service.start(f.outsider.id,f.assignmentId)).rejects.toThrow('ASSIGNMENT_ACCESS_DENIED');
    await service.enroll(f.teacher.id,f.classId,f.outsider.id);
    await expect(service.start(f.outsider.id,f.assignmentId)).rejects.toThrow('ASSIGNMENT_ACCESS_DENIED');
    await service.removeMember(f.teacher.id,f.classId,f.student.id);
    expect((await service.start(f.student.id,f.assignmentId)).questions).toHaveLength(1);
    const next=await service.assign(f.teacher.id,f.classId,f.paper.id,new Date(Date.now()-1000),new Date(Date.now()+60000));
    await expect(service.start(f.student.id,next)).rejects.toThrow('ASSIGNMENT_ACCESS_DENIED');
    expect((await service.start(f.outsider.id,next)).questions).toHaveLength(1);
  });
  it('refuses an invalid source exam before storing an assignment',async()=>{
    const f=await fixture();
    await db.exam.update({where:{id:f.paper.id},data:{questionsJson:JSON.stringify([{...questions[0],correctAnswer:'D'}])}});
    await expect(service.assign(f.teacher.id,f.classId,f.paper.id,new Date(),new Date(Date.now()+60000))).rejects.toThrow('INVALID_EXAM');
  });
  it('starts one durable attempt with an unchanged deadline across concurrent requests and never returns keys',async()=>{
    const f=await fixture();
    const [first,second]=await Promise.all([service.start(f.student.id,f.assignmentId),service.start(f.student.id,f.assignmentId)]);
    expect(first.id).toBe(second.id);expect(first.deadline).toEqual(second.deadline);
    expect(first.questions[0]).not.toHaveProperty('correctAnswer');expect(first.questions[0]).not.toHaveProperty('explanation');
    expect(first.version).toMatch(/^[0-9a-f]{64}$/);
    const restarted=new ClassroomQA();try{expect((await restarted.start(f.student.id,f.assignmentId)).id).toBe(first.id);}finally{await restarted.close();}
  });
  it('limits retakes per member, preserves both grades and deduplicates a replay',async()=>{
    const z=await fixture();
    const id=await service.assign(z.teacher.id,z.classId,z.paper.id,new Date(Date.now()-1000),new Date(Date.now()+60000),undefined,undefined,false,2);
    const first=await service.start(z.student.id,id);
    await expect(service.start(z.student.id,id,first.id)).rejects.toThrow('RETAKE_DENIED');
    await service.submit(z.student.id,first.id,{1:'A'});
    const [second,replay]=await Promise.all([service.start(z.student.id,id,first.id),service.start(z.student.id,id,first.id)]);
    expect(second.id).not.toBe(first.id);expect(replay.id).toBe(second.id);
    await service.submit(z.student.id,second.id,{1:'B'});
    await expect(service.start(z.student.id,id,second.id)).rejects.toThrow('ATTEMPT_LIMIT_REACHED');
    const history=await service.history(z.student.id,id,z.student.id);
    expect(history.rows.map(r=>[r.attempt_no,r.score])).toEqual([[2,0],[1,10]]);
    expect((await service.history(z.teacher.id,id,z.student.id)).rows).toEqual(history.rows);
    await expect(service.history(z.outsider.id,id,z.student.id)).rejects.toThrow('ASSIGNMENT_ACCESS_DENIED');
    const owner=await service.workspace(z.teacher.id);
    expect((owner.owned as {id:string;submitted_count:number}[]).find(a=>a.id===id)?.submitted_count).toBe(1);
    expect(await service.gradebook(z.teacher.id,id)).toHaveLength(1);
  });
  it('allows multiple unlimited attempts, pages history and hides scores from learners when configured',async()=>{
    const z=await fixture();
    await db.exam.update({where:{id:z.paper.id},data:{settingsJson:JSON.stringify({showResultAfterSubmit:'hidden'})}});
    const id=await service.assign(z.teacher.id,z.classId,z.paper.id,new Date(Date.now()-1000),new Date(Date.now()+600000),undefined,undefined,false,null);
    let current=await service.start(z.student.id,id);
    for(let i=1;i<=21;i++){
      await service.submit(z.student.id,current.id,{1:'A'});
      if(i<21)current=await service.start(z.student.id,id,current.id);
    }
    const page=await service.history(z.student.id,id,z.student.id);
    expect(page.rows).toHaveLength(20);expect(page.nextBefore).toBe(2);
    expect(page.rows.every(r=>r.score===null&&r.total_score===null)).toBe(true);
    const last=await service.history(z.student.id,id,z.student.id,page.nextBefore!);
    expect(last.rows.map(r=>r.attempt_no)).toEqual([1]);expect(last.nextBefore).toBeNull();
    expect((await service.history(z.teacher.id,id,z.student.id)).rows[0].score).toBe(10);
  });
  it('retains the assigned answer key when source exam changes; simultaneous retries store one result',async()=>{
    const f=await fixture();
    const attempt=await service.start(f.student.id,f.assignmentId);
    await expect(db.$executeRaw`UPDATE qa_assignments SET title='changed' WHERE id=${f.assignmentId}`).rejects.toThrow();
    await db.exam.update({where:{id:f.paper.id},data:{questionsJson:JSON.stringify([{...questions[0],correctAnswer:'B'}])}});
    await expect(service.submit(f.outsider.id,attempt.id,{1:'A'})).rejects.toThrow('ASSIGNMENT_ACCESS_DENIED');
    const [a,b]=await Promise.all([service.submit(f.student.id,attempt.id,{1:'A'}),service.submit(f.student.id,attempt.id,{1:'A'})]);
    expect(a).toMatchObject({score:10,totalScore:10});expect(b).toMatchObject({score:10,totalScore:10});
    expect([a.alreadySubmitted,b.alreadySubmitted].sort()).toEqual([false,true]);
    expect(await service.submit(f.student.id,attempt.id,{1:'B'})).toMatchObject({score:10,totalScore:10,alreadySubmitted:true});
    expect((await service.start(f.student.id,f.assignmentId)).questions).toHaveLength(0);
    const [row]=await db.$queryRaw<{count:bigint}[]>`SELECT count(*) FROM qa_assignment_attempts WHERE assignment_id=${f.assignmentId}`;
    expect(row.count).toBe(1n);
    await expect(db.exam.delete({where:{id:f.paper.id}})).rejects.toThrow();
    await expect(db.user.delete({where:{id:f.student.id}})).rejects.toThrow();
  });
  it('rejects future or closed assignments and expired attempts without saving a grade',async()=>{
    const future=await fixture(60000,120000);
    await expect(service.start(future.student.id,future.assignmentId)).rejects.toThrow('ASSIGNMENT_CLOSED');
    const closed=await fixture(-120000,-60000);
    await expect(service.start(closed.student.id,closed.assignmentId)).rejects.toThrow('ASSIGNMENT_CLOSED');
    const f=await fixture(-120000,-60000);const attempt={id:randomUUID()};
    await db.$executeRaw`INSERT INTO qa_assignment_attempts(id,assignment_id,user_id,started_at,deadline) VALUES(${attempt.id},${f.assignmentId},${f.student.id},now()-interval '2 minutes',now()-interval '1 minute')`;
    await expect(service.submit(f.student.id,attempt.id,{1:'A'})).rejects.toThrow('ASSIGNMENT_EXPIRED');
    const [row]=await db.$queryRaw<{score:number|null}[]>`SELECT score FROM qa_assignment_attempts WHERE id=${attempt.id}`;
    expect(row.score).toBeNull();
  });
  it('serializes cancellation with a concurrent submit without rewriting existing attempts',async()=>{
    const f=await fixture();const attempt=await service.start(f.student.id,f.assignmentId);
    let pending:Promise<unknown>|undefined;
    await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM qa_assignments WHERE id=${f.assignmentId} FOR UPDATE`;
      await tx.$executeRaw`INSERT INTO qa_assignment_cancellations(assignment_id,actor_id) VALUES (${f.assignmentId},${f.teacher.id})`;
      // A competing submit must wait for the parent row lock and then see the committed cancellation.
      pending=service.submit(f.student.id,attempt.id,{1:'A'}).catch(e=>e);
      await new Promise(resolve=>setTimeout(resolve,150));
    });
    expect(await pending).toEqual(expect.objectContaining({message:'ASSIGNMENT_CANCELLED'}));
    const [row]=await db.$queryRaw<{score:number|null;submitted_at:Date|null}[]>`SELECT score,submitted_at FROM qa_assignment_attempts WHERE id=${attempt.id}`;
    expect(row).toEqual({score:null,submitted_at:null});
    await expect(db.$executeRaw`DELETE FROM qa_assignment_cancellations WHERE assignment_id=${f.assignmentId}`).rejects.toThrow();
  });

  it('prevents creation of an attempt after an individual revocation before start',async()=>{
    const f=await fixture();
    await service.revokeStudent(f.teacher.id,f.assignmentId,f.student.id);
    await expect(service.start(f.student.id,f.assignmentId)).rejects.toThrow('ASSIGNMENT_REVOKED');
    const [counts]=await db.$queryRaw<{count:bigint}[]>`SELECT count(*) FROM qa_assignment_attempts WHERE assignment_id=${f.assignmentId}`;
    expect(counts.count).toBe(0n);
  });
  it('serializes an individual revocation against submit, never both a new grade and revocation',async()=>{
    const f=await fixture();const attempt=await service.start(f.student.id,f.assignmentId);
    const [revoke,submit]=await Promise.allSettled([service.revokeStudent(f.teacher.id,f.assignmentId,f.student.id),service.submit(f.student.id,attempt.id,{1:'A'})]);
    const [row]=await db.$queryRaw<{score:number|null;revoked_at:Date|null}[]>`SELECT t.score,r.revoked_at FROM qa_assignment_attempts t LEFT JOIN qa_assignment_revocations r ON r.assignment_id=t.assignment_id AND r.user_id=t.user_id WHERE t.id=${attempt.id}`;
    if(revoke.status==='fulfilled'){
      expect(submit).toMatchObject({status:'rejected',reason:{message:'ASSIGNMENT_REVOKED'}});expect(row.score).toBeNull();expect(row.revoked_at).toBeInstanceOf(Date);
    }else{
      expect(revoke.reason).toMatchObject({message:'ATTEMPT_ALREADY_SUBMITTED'});expect(submit).toMatchObject({status:'fulfilled',value:{score:10,totalScore:10}});expect(row.score).toBe(10);expect(row.revoked_at).toBeNull();
    }
  });

  it('enforces immutable roster, original attempt timing and submitted grade even through direct SQL',async()=>{
    const f=await fixture();
    const unsealed=randomUUID();
    await expect(db.$executeRaw`INSERT INTO qa_assignments(id,classroom_id,exam_id,title,questions,result_policy,version,duration_minutes,opens_at,closes_at)
      SELECT ${unsealed},classroom_id,exam_id,title,questions,result_policy,version,duration_minutes,opens_at,closes_at FROM qa_assignments WHERE id=${f.assignmentId}`).rejects.toThrow();
    await expect(db.$executeRaw`INSERT INTO qa_assignment_roster(assignment_id,user_id) VALUES(${f.assignmentId},${f.outsider.id})`).rejects.toThrow();
    await expect(db.$executeRaw`DELETE FROM qa_assignment_roster_seals WHERE assignment_id=${f.assignmentId}`).rejects.toThrow();
    await expect(db.$executeRaw`DELETE FROM qa_assignment_roster WHERE assignment_id=${f.assignmentId} AND user_id=${f.student.id}`).rejects.toThrow();
    await expect(db.$executeRaw`UPDATE qa_assignment_roster SET user_id=${f.outsider.id} WHERE assignment_id=${f.assignmentId} AND user_id=${f.student.id}`).rejects.toThrow();
    const attempt=await service.start(f.student.id,f.assignmentId);
    await expect(db.$executeRaw`DELETE FROM qa_assignment_attempts WHERE id=${attempt.id}`).rejects.toThrow();
    await expect(db.$executeRaw`UPDATE qa_assignment_attempts SET deadline=deadline+interval '1 minute' WHERE id=${attempt.id}`).rejects.toThrow();
    expect(await service.submit(f.student.id,attempt.id,{1:'A'})).toMatchObject({score:10,totalScore:10,alreadySubmitted:false});
    await expect(db.$executeRaw`UPDATE qa_assignment_attempts SET score=0 WHERE id=${attempt.id}`).rejects.toThrow();
    await expect(db.$executeRaw`UPDATE qa_assignment_attempts SET answers='{}'::jsonb WHERE id=${attempt.id}`).rejects.toThrow();
    await expect(db.$executeRaw`DELETE FROM qa_assignment_attempts WHERE id=${attempt.id}`).rejects.toThrow();
    const [row]=await db.$queryRaw<{score:number;answers:object;deadline:Date}[]>`SELECT score,answers,deadline FROM qa_assignment_attempts WHERE id=${attempt.id}`;
    expect(row).toEqual({score:10,answers:{1:'A'},deadline:attempt.deadline});
    expect(await service.submit(f.student.id,attempt.id,{1:'B'})).toMatchObject({score:10,totalScore:10,alreadySubmitted:true});
  });

});
