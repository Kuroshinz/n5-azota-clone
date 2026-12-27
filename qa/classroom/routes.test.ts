import { afterAll,beforeAll,describe,it,expect,vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { PrismaClient } from '@prisma/client';
import { authService } from '@/server/authService';
import { GET,POST } from '@/app/api/qa/classroom/route';
import { classroomQaEnabled } from './guard';
import { localClassroomDb } from './service';

const req=(token?:string,body?:object)=>new NextRequest('http://localhost/api/qa/classroom',{
  headers:token?{authorization:'Bearer '+token}:{},
  ...(body?{method:'POST',body:JSON.stringify(body)}:{})
});
it('QA endpoints return 404 before authentication if DB configuration is not explicitly local',async()=>{
  vi.stubEnv('ZENOX_QA_LOCAL_DB','1');vi.stubEnv('ZENOX_CLASSROOM_QA_URL','postgresql://qa@127.0.0.1:55438/zenox_qa_classroom');
  vi.stubEnv('DATABASE_URL','postgresql://qa@remote.invalid:5432/production');
  try{
    expect((await GET(req('invalid'))).status).toBe(404);
    expect((await POST(req(undefined,{action:'create_class',name:'not authorized'}))).status).toBe(404);
  }finally{vi.unstubAllEnvs();}
});
const enabled=classroomQaEnabled();
describe.skipIf(!enabled)('Classroom API permissions (disposable localhost only)',()=>{
  let db:PrismaClient;
  beforeAll(()=>{db=localClassroomDb();});
  afterAll(async()=>{await db?.$disconnect();});
  const account=()=>authService.registerSession({fullName:'QA class fixture',phone:'09'+Math.random().toString().slice(2,12),password:'LocalFake-123'});
  const post=(token:string,body:object)=>POST(req(token,body));
  const get=(token:string)=>GET(req(token));
  const classCode=async(token:string,classId:string)=>(await (await get(token)).json()).classes.find((c:{id:string})=>c.id===classId).join_code as string;
  const enroll=async(teacher:{token:string},learner:{token:string},classId:string)=>{
    const requested=await post(learner.token,{action:'request_join',joinCode:await classCode(teacher.token,classId)});
    expect(requested.status).toBe(200);const {requestId}=await requested.json();
    expect(requestId).toBeTruthy();
    return post(teacher.token,{action:'approve_join',requestId});
  };
  it('serializes concurrent exact class creation and scopes the intent to its authenticated owner',async()=>{
    const [teacher,other]=await Promise.all([account(),account()]);
    const payload={action:'create_class',name:'QA concurrent class',requestId:crypto.randomUUID()};
    const replies=await Promise.all([post(teacher.token,payload),post(teacher.token,payload),post(other.token,payload)]);
    for(const r of replies)expect(r.status).toBe(200);
    const [one,retry,foreign]=await Promise.all(replies.map(r=>r.json()));
    expect(retry).toEqual(one);expect(foreign.id).not.toBe(one.id);
    const rows=await db.$queryRaw<{owner_id:string;join_code:string}[]>`SELECT owner_id,join_code FROM qa_classrooms WHERE id=${one.id}`;
    expect(rows).toHaveLength(1);expect(rows[0].owner_id).toBe(teacher.user.id);
    const conflict=await post(teacher.token,{...payload,name:'QA different name'});expect(conflict.status).toBe(409);
    expect((await conflict.json()).code).toBe('CLASS_CREATION_REQUEST_CHANGED');
    expect(await classCode(teacher.token,one.id)).toBe(rows[0].join_code);
  });
  it('refuses classroom creation and grading when authenticated credentials change before commit',async()=>{
    const [teacher,student]=await Promise.all([account(),account()]);
    const race=async(actorId:string,action:()=>Promise<Response>)=>{
      let ready!:()=>void,release!:()=>void;
      const locked=new Promise<void>(r=>{ready=r}),hold=new Promise<void>(r=>{release=r});
      const writer=db.$transaction(async tx=>{
        await tx.user.update({where:{id:actorId},data:{passwordHash:await authService.hashPassword('LocalReset-12345')}});
        ready();await hold;
      },{timeout:15000});
      await locked;const pending=action();
      try{
        let blocked=false;
        for(let i=0;i<50;i++){
          const [row]=await db.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
          if(row.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
        }
        expect(blocked).toBe(true);
      }finally{release();}
      await writer;const response=await pending;
      expect(response.status).toBe(401);expect((await response.json()).code).toBe('AUTH_SESSION_INVALID');
    };
    await race(teacher.user.id,()=>post(teacher.token,{action:'create_class',name:'QA revoked create'}));
    expect(await db.$queryRaw`SELECT id FROM qa_classrooms WHERE owner_id=${teacher.user.id}`).toEqual([]);
    const fresh=await authService.loginUser(teacher.user.phone,'LocalReset-12345');
    const {id:classId}=await (await post(fresh.token,{action:'create_class',name:'QA current create'})).json();
    expect((await enroll(fresh,student,classId)).status).toBe(200);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'QA credentials',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:20}});
    const assignment=await post(fresh.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-1000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()});
    expect(assignment.status).toBe(200);const {id:assignmentId}=await assignment.json();
    const started=await post(student.token,{action:'start',assignmentId});expect(started.status).toBe(200);
    const {attempt}=await started.json();
    const submit={action:'submit',attemptId:attempt.id,answers:{1:'A'}};
    await race(student.user.id,()=>post(student.token,submit));
    const [stored]=await db.$queryRaw<{submitted_at:Date|null}[]>`SELECT submitted_at FROM qa_assignment_attempts WHERE id=${attempt.id}`;
    expect(stored.submitted_at).toBeNull();
    const login=await authService.loginUser(student.user.phone,'LocalReset-12345');
    const saved=await post(login.token,submit);expect(saved.status).toBe(200);
    expect((await saved.json()).alreadySubmitted).toBe(false);
    expect((await (await post(login.token,submit)).json()).alreadySubmitted).toBe(true);
  },20000);
  it('refuses workspace and gradebook/review reads if credential changes during the snapshot',async()=>{
    const [teacher,student]=await Promise.all([account(),account()]);
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA private class'})).json();
    expect((await enroll(teacher,student,classId)).status).toBe(200);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'QA private class paper',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:20,settingsJson:JSON.stringify({showResultAfterSubmit:'score_and_answers'})}});
    const assigned=await post(teacher.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-1000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()});expect(assigned.status).toBe(200);const {id:assignmentId}=await assigned.json();
    const started=await post(student.token,{action:'start',assignmentId});expect(started.status).toBe(200);const {attempt}=await started.json();
    expect((await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}})).status).toBe(200);
    const race=async(actorId:string,action:()=>Promise<Response>,newPassword:string)=>{
      let ready!:()=>void,release!:()=>void;
      const locked=new Promise<void>(r=>{ready=r}),hold=new Promise<void>(r=>{release=r});
      const hash=await authService.hashPassword(newPassword);
      const writer=db.$transaction(async tx=>{await tx.user.update({where:{id:actorId},data:{passwordHash:hash}});ready();await hold;},{timeout:15000});
      await locked;const pending=action();
      try{
        let blocked=false;
        for(let i=0;i<50;i++){
          const [row]=await db.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%users%FOR %'`;
          if(row.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
        }
        expect(blocked).toBe(true);
      }finally{release();}
      await writer;const response=await pending;expect([401,503]).toContain(response.status);
      const data=await response.json();expect(data.success).toBe(false);
      for(const key of ['classes','members','owned','assigned','rows','review'])expect(data).not.toHaveProperty(key);
    };
    await race(teacher.user.id,()=>get(teacher.token),'QaRead-Reset-12345');
    const fresh=await authService.loginUser(teacher.user.phone,'QaRead-Reset-12345');
    expect((await get(fresh.token)).status).toBe(200);
    await race(teacher.user.id,()=>post(fresh.token,{action:'gradebook',assignmentId}),'QaRead-Reset-67890');
    await race(student.user.id,()=>post(student.token,{action:'review',assignmentId}),'QaRead-Reset-12345');
    const teacherAgain=await authService.loginUser(teacher.user.phone,'QaRead-Reset-67890');
    const studentAgain=await authService.loginUser(student.user.phone,'QaRead-Reset-12345');
    const grades=await post(teacherAgain.token,{action:'gradebook',assignmentId});expect(grades.status).toBe(200);expect((await grades.json()).rows[0].score).toBe(10);
    const review=await post(studentAgain.token,{action:'review',assignmentId});expect(review.status).toBe(200);expect((await review.json()).review.score).toBe(10);
  },25000);
  it('reads class code, membership and frozen roster confirmation from the same snapshot',async()=>{
    const [teacher,student]=await Promise.all([account(),account()]);
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA consistent class'})).json();
    expect((await enroll(teacher,student,classId)).status).toBe(200);
    const before=await (await get(teacher.token)).json();const old=before.classes.find((c:{id:string})=>c.id===classId);
    const code=crypto.randomUUID();let ready!:()=>void,release!:()=>void;
    const locked=new Promise<void>(r=>{ready=r}),hold=new Promise<void>(r=>{release=r});
    const writer=db.$transaction(async tx=>{
      await tx.$executeRawUnsafe('LOCK TABLE qa_class_members IN ACCESS EXCLUSIVE MODE');ready();await hold;
      await tx.$executeRaw`UPDATE qa_classrooms SET join_code=${code} WHERE id=${classId}`;
      await tx.$executeRaw`UPDATE qa_class_members SET active=false WHERE classroom_id=${classId} AND user_id=${student.user.id}`;
    },{timeout:15000});
    await locked;const pending=get(teacher.token);
    try{
      let blocked=false;for(let i=0;i<50;i++){
        const [row]=await db.$queryRaw<{n:number}[]>`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%qa_class_members%'`;
        if(row.n){blocked=true;break;}await new Promise(r=>setTimeout(r,80));
      }expect(blocked).toBe(true);
    }finally{release()}
    await writer;const response=await pending;expect(response.status).toBe(200);const snap=await response.json();
    expect(snap.classes.find((c:{id:string})=>c.id===classId)).toEqual(old);
    expect(snap.members.some((m:{user_id:string})=>m.user_id===student.user.id)).toBe(true);
    const fresh=await (await get(teacher.token)).json();const now=fresh.classes.find((c:{id:string})=>c.id===classId);
    expect(now.join_code).toBe(code);expect(now.rosterRevision).not.toBe(old.rosterRevision);expect(fresh.members).toEqual([]);
  },15000);
  it('requires a verified account, scopes classroom ownership, does not accept actor IDs from request body',async()=>{
    expect((await GET(req())).status).toBe(401);
    const [teacher,student]=await Promise.all([account(),account()]);
    const created=await post(teacher.token,{action:'create_class',name:'Lớp QA 11A',actorId:student.user.id});
    expect(created.status).toBe(200);
    const {id}=await created.json();
    const mine=await (await get(teacher.token)).json();
    expect(mine.classes).toEqual([{id,name:'Lớp QA 11A',join_code:expect.any(String),rosterRevision:expect.any(String)}]);
    expect(mine.classes[0].join_code).not.toBe(id);
    expect((await (await get(student.token)).json()).classes).toEqual([]);
    expect((await post(teacher.token,{action:'enroll',classId:id,phone:student.user.phone})).status).toBe(400);
    expect((await post(student.token,{action:'request_join',joinCode:crypto.randomUUID()})).status).toBe(200);
    const requested=await post(student.token,{action:'request_join',joinCode:mine.classes[0].join_code,actorId:teacher.user.id});
    expect(requested.status).toBe(200);const {requestId}=await requested.json();expect(requestId).toBeTruthy();
    expect((await (await get(teacher.token)).json()).members).toEqual([]);
    expect((await (await get(teacher.token)).json()).joinRequests[0]).not.toHaveProperty('phone');
    expect((await (await get(student.token)).json()).joinRequests).toEqual([]);
    expect((await post(student.token,{action:'approve_join',requestId})).status).toBe(403);
    expect((await post(teacher.token,{action:'approve_join',requestId})).status).toBe(200);
    const member=(await (await get(teacher.token)).json()).members[0];
    expect(member.user_id).toBe(student.user.id);
    expect((await (await get(student.token)).json()).members).toEqual([]);
  });
  it('requires explicit learner consent, scopes request metadata, serializes approval and withdrawal, and prevents stale approval from re-enrolling',async()=>{
    const [teacher,student,outsider]=await Promise.all([account(),account(),account()]);
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA consent'})).json();
    const ask=async()=>(await (await post(student.token,{action:'request_join',joinCode:await classCode(teacher.token,classId)})).json()).requestId;
    let id=await ask();expect(await ask()).toBe(id);
    expect((await (await get(outsider.token)).json()).joinRequests).toEqual([]);
    expect((await (await get(outsider.token)).json()).myRequests).toEqual([]);
    expect((await post(outsider.token,{action:'approve_join',requestId:id})).status).toBe(403);
    expect((await post(teacher.token,{action:'withdraw_join',requestId:id})).status).toBe(403);
    const [approve,withdraw]=await Promise.all([post(teacher.token,{action:'approve_join',requestId:id}),post(student.token,{action:'withdraw_join',requestId:id})]);
    expect([approve.status,withdraw.status].sort()).toEqual([200,409]);
    if(approve.status===200)expect((await post(teacher.token,{action:'remove_member',classId,studentId:student.user.id})).status).toBe(200);
    expect((await (await get(teacher.token)).json()).members).toEqual([]);
    id=await ask();expect(id).toBeTruthy();
    expect((await post(teacher.token,{action:'reject_join',requestId:id})).status).toBe(200);
    expect((await post(teacher.token,{action:'approve_join',requestId:id})).status).toBe(409);
    id=await ask();expect((await post(teacher.token,{action:'approve_join',requestId:id})).status).toBe(200);
    expect((await post(teacher.token,{action:'remove_member',classId,studentId:student.user.id})).status).toBe(200);
    expect((await post(teacher.token,{action:'approve_join',requestId:id})).status).toBe(200);
    expect((await (await get(teacher.token)).json()).members).toEqual([]);
    expect(await ask()).not.toBe(id);
    await expect(db.$executeRaw`UPDATE qa_class_join_requests SET status='pending',decided_at=NULL,decided_by=NULL WHERE id=${id}`).rejects.toThrow();
  });
  it('rotates and disables invitation codes, preserves pending consent and existing membership, refuses stale owner actions',async()=>{
    const [teacher,student,outsider]=await Promise.all([account(),account(),account()]);
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA rotating invite'})).json();
    const original=await classCode(teacher.token,classId);
    expect(original).not.toBe(classId);
    const ask=async(token:string,joinCode:string)=>await (await post(token,{action:'request_join',joinCode})).json();
    expect((await ask(student.token,classId)).requestId).toBeNull();
    const pending=(await ask(student.token,original)).requestId;expect(pending).toBeTruthy();
    const rotate={action:'rotate_join_code',classId,expectedCode:original};
    expect((await post(outsider.token,rotate)).status).toBe(403);
    const race=await Promise.all([post(teacher.token,rotate),post(teacher.token,rotate)]);
    expect(race.map(r=>r.status).sort()).toEqual([200,409]);
    const fresh=await classCode(teacher.token,classId);expect(fresh).not.toBe(original);
    expect((await ask(outsider.token,original)).requestId).toBeNull();
    expect((await ask(student.token,fresh)).requestId).toBe(pending);
    expect((await post(teacher.token,{action:'approve_join',requestId:pending})).status).toBe(200);
    expect((await post(teacher.token,{action:'disable_join_code',classId,expectedCode:original})).status).toBe(409);
    expect((await post(teacher.token,{action:'disable_join_code',classId,expectedCode:fresh})).status).toBe(200);
    expect(await classCode(teacher.token,classId)).toBeNull();
    expect((await ask(outsider.token,fresh)).requestId).toBeNull();
    expect((await (await get(teacher.token)).json()).members[0].user_id).toBe(student.user.id);
    expect((await post(teacher.token,{action:'rotate_join_code',classId,expectedCode:null})).status).toBe(200);
    const reopened=await classCode(teacher.token,classId);expect(reopened).not.toBe(fresh);
    expect((await ask(outsider.token,reopened)).requestId).toBeTruthy();
    const learnerView=await (await get(student.token)).json();
    expect(learnerView.classes).toEqual([]);expect(JSON.stringify(learnerView)).not.toContain(reopened);
  });
  it('learner can leave active membership without erasing assignments, and stale leave cannot revoke a later approval',async()=>{
    const [teacher,student,sibling,outsider]=await Promise.all([account(),account(),account(),account()]);
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA learner exit'})).json();
    for(const learner of [student,sibling])expect((await enroll(teacher,learner,classId)).status).toBe(200);
    const mine=async()=>(await (await get(student.token)).json());
    const membership=(await mine()).myMemberships[0];
    expect(membership).toMatchObject({class_id:classId,class_name:'QA learner exit',approval_id:expect.any(String)});
    expect(membership).not.toHaveProperty('join_code');
    expect((await (await get(outsider.token)).json()).myMemberships).toEqual([]);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'QA exit paper',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:20}});
    const assign={action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-1000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()};
    const first=await post(teacher.token,assign);expect(first.status).toBe(200);const {id:assignmentId}=await first.json();
    const leave={action:'leave_class',classId,expectedApprovalId:membership.approval_id};
    const member=(await (await get(teacher.token)).json()).members.find((m:{user_id:string})=>m.user_id===student.user.id);
    expect(member.approval_id).toBe(membership.approval_id);
    const remove={action:'remove_member',classId,studentId:student.user.id,expectedApprovalId:member.approval_id};
    expect((await post(outsider.token,remove)).status).toBe(403);
    expect((await post(outsider.token,leave)).status).toBe(403);
    expect((await post(teacher.token,leave)).status).toBe(403);
    expect((await post(student.token,{...leave,expectedApprovalId:crypto.randomUUID()})).status).toBe(409);
    expect((await post(student.token,leave)).status).toBe(200);
    expect((await post(student.token,leave)).status).toBe(200);
    expect((await post(teacher.token,remove)).status).toBe(200);
    expect((await mine()).myMemberships).toEqual([]);
    expect((await (await get(teacher.token)).json()).members.map((m:{user_id:string})=>m.user_id)).toEqual([sibling.user.id]);
    const newAssignment=await post(teacher.token,assign);expect(newAssignment.status).toBe(200);const {id:newId}=await newAssignment.json();
    expect((await mine()).assigned.map((a:{id:string})=>a.id)).toEqual([assignmentId]);
    expect((await post(student.token,{action:'start',assignmentId:newId})).status).toBe(403);
    const start=await post(student.token,{action:'start',assignmentId});expect(start.status).toBe(200);const {attempt}=await start.json();
    const graded=await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}});expect(graded.status).toBe(200);expect((await graded.json()).result.score).toBe(10);
    expect((await enroll(teacher,student,classId)).status).toBe(200);
    const renewed=(await mine()).myMemberships[0];expect(renewed.approval_id).not.toBe(membership.approval_id);
    expect((await post(student.token,leave)).status).toBe(409);
    expect((await post(teacher.token,remove)).status).toBe(409);
    expect((await mine()).myMemberships).toEqual([renewed]);
    expect((await mine()).assigned[0].score).toBe(10);
    expect((await post(teacher.token,{...remove,expectedApprovalId:renewed.approval_id})).status).toBe(200);
    expect((await mine()).myMemberships).toEqual([]);
    expect((await mine()).assigned[0].score).toBe(10);
  });
  it('refuses unsupported source settings atomically under lock; valid corrected paper can be assigned',async()=>{
    const [teacher,student,outsider]=await Promise.all([account(),account(),account()]);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'Contract QA',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:20}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'Contract QA'})).json();
    expect((await enroll(teacher,student,classId)).status).toBe(200);
    const assign={action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-1000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()};
    for(const [settingsJson,questionsJson,code] of [
      ['{"enableProctoring":true}',JSON.stringify([question]),'CLASSROOM_PROCTORING_UNSUPPORTED'],
      ['{"shuffleOptions":true}',JSON.stringify([question]),'CLASSROOM_SHUFFLE_UNSUPPORTED'],
      ['{}',JSON.stringify([{...question,audioUrl:'https://example.invalid/fixture'}]),'CLASSROOM_AUDIO_UNSUPPORTED'],
      ['{"showResultAfterSubmit":"typo"}',JSON.stringify([question]),'INVALID_CLASSROOM_SETTINGS'],
      ['{}','{','INVALID_EXAM'],
    ]){
      await db.exam.update({where:{id:exam.id},data:{settingsJson,questionsJson}});
      const res=await post(teacher.token,assign);expect(res.status).toBe(409);expect((await res.json()).code).toBe(code);
      const [row]=await db.$queryRaw<{count:bigint}[]>`SELECT count(*) FROM qa_assignments WHERE classroom_id=${classId}`;
      expect(row.count).toBe(0n);
    }
    await db.exam.update({where:{id:exam.id},data:{settingsJson:'{"showResultAfterSubmit":"hidden","pinDigest":"fake-only"}',questionsJson:JSON.stringify([question])}});
    const accepted=await post(teacher.token,assign);expect(accepted.status).toBe(200);
    const {id:assignmentId}=await accepted.json();
    expect((await post(outsider.token,{action:'start',assignmentId})).status).toBe(403);
    const start=await post(student.token,{action:'start',assignmentId});expect(start.status).toBe(200);
    expect(JSON.stringify(await start.json())).not.toContain('fake-only');
  });
  it('returns only assigned student metadata, preserves assignment version, and grades once from snapshot',async()=>{
    const [teacher,student,outsider]=await Promise.all([account(),account(),account()]);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA ?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A',explanation:'secret answer'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'QA paper',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA 11B'})).json();
    expect((await enroll(teacher,student,classId)).status).toBe(200);
    const schedule={opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()};
    expect((await post(outsider.token,{action:'assign',classId,examId:exam.id,...schedule})).status).toBe(403);
    const empty=await (await post(teacher.token,{action:'create_class',name:'QA empty class'})).json();
    const refused=await post(teacher.token,{action:'assign',classId:empty.id,examId:exam.id,...schedule});
    expect(refused.status).toBe(409);expect((await refused.json()).code).toBe('EMPTY_ASSIGNMENT_ROSTER');
    const [counter]=await db.$queryRaw<{count:bigint}[]>`SELECT count(*) FROM qa_assignments WHERE classroom_id=${empty.id}`;
    expect(counter.count).toBe(0n);
    const assign=await post(teacher.token,{action:'assign',classId,examId:exam.id,...schedule});expect(assign.status).toBe(200);
    const {id:assignmentId}=await assign.json();
    expect((await (await get(outsider.token)).json()).assigned).toEqual([]);
    const assigned=(await (await get(student.token)).json()).assigned[0];
    expect(assigned.id).toBe(assignmentId);expect(assigned).not.toHaveProperty('questions');
    expect((await post(outsider.token,{action:'start',assignmentId})).status).toBe(403);
    const start=await post(student.token,{action:'start',assignmentId});expect(start.status).toBe(200);
    const {attempt}=await start.json();
    expect(attempt).toMatchObject({actorId:student.user.id,assignmentId});
    expect(Number.isFinite(attempt.serverNow)).toBe(true);
    expect(Math.abs(attempt.serverNow-Date.now())).toBeLessThan(10000);
    expect(attempt.questions[0]).not.toHaveProperty('correctAnswer');expect(attempt.questions[0]).not.toHaveProperty('explanation');
    await db.exam.update({where:{id:exam.id},data:{questionsJson:JSON.stringify([{...question,correctAnswer:'B'}])}});
    const resumed=await (await post(student.token,{action:'start',assignmentId})).json();
    expect(resumed.attempt.id).toBe(attempt.id);expect(resumed.attempt.deadline).toBe(attempt.deadline);
    expect((await post(outsider.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}})).status).toBe(403);
    expect((await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:[1]}})).status).toBe(400);
    for(const answers of [{999:'A'},{1:'D'},{1:{a:true}}]){
      const bad=await post(student.token,{action:'submit',attemptId:attempt.id,answers});
      expect(bad.status).toBe(400);expect((await bad.json()).code).toBe('INVALID_ASSIGNMENT_ANSWERS');
    }
    const [ungraded]=await db.$queryRaw<{score:number|null;submitted_at:Date|null}[]>`SELECT score,submitted_at FROM qa_assignment_attempts WHERE id=${attempt.id}`;
    expect(ungraded).toEqual({score:null,submitted_at:null});
    const first=await (await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}})).json();
    expect(first.result).toEqual({score:10,totalScore:10});
    expect(first.receipt).toEqual({actorId:student.user.id,assignmentId,attemptId:attempt.id,version:attempt.version});
    const retry=await (await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'B'}})).json();
    expect(retry.result).toEqual(first.result);expect(retry.receipt).toEqual(first.receipt);expect(first.alreadySubmitted).toBe(false);expect(retry.alreadySubmitted).toBe(true);
    const malformedRetry=await (await post(student.token,{action:'submit',attemptId:attempt.id,answers:{999:'A'}})).json();expect(malformedRetry.result).toEqual(first.result);
    const own=(await (await get(teacher.token)).json()).owned[0];
    expect(own.submitted_count).toBe(1);expect(own.assigned_count).toBe(1);
    expect((await (await get(student.token)).json()).assigned[0].score).toBe(10);
  });
  it('confirms source and active roster before sealing, and recovers only existing old requests',async()=>{
    const [teacher,student,sibling]=await Promise.all([account(),account(),account()]);
    const q={id:1,type:'multiple_choice',rawText:'PRIVATE_QA_SOURCE',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'QA confirmed source',authorId:teacher.user.id,questionsJson:JSON.stringify([q]),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA confirmed roster'})).json();
    await enroll(teacher,student,classId);
    const selection=async()=>{
      const body=await (await get(teacher.token)).json();
      const source=body.exams.find((e:{id:string})=>e.id===exam.id);
      expect(source.editRevision).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.stringify(source)).not.toContain('PRIVATE_QA_SOURCE');
      const roster=body.classes.find((c:{id:string})=>c.id===classId);
      expect(roster.rosterRevision).toMatch(/^[a-f0-9]{64}$/);
      return {sourceRevision:source.editRevision,rosterRevision:roster.rosterRevision};
    };
    const intent={action:'assign',requestId:crypto.randomUUID(),classId,examId:exam.id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()};
    const confirm={...intent,...await selection()};
    // Current UI must not be able to seal a changed paper or a changed roster.
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r}),hold=new Promise<void>(r=>{release=r});
    const editor=db.$transaction(async tx=>{await tx.exam.update({where:{id:exam.id},data:{title:'Changed source'}});entered();await hold;});
    await ready;
    const stale=post(teacher.token,confirm);
    await new Promise(r=>setTimeout(r,150));release();await editor;
    let response=await stale;expect(response.status).toBe(409);expect((await response.json()).code).toBe('ASSIGNMENT_SOURCE_CHANGED');
    const next={...intent,...await selection()};
    await enroll(teacher,sibling,classId);
    response=await post(teacher.token,next);expect(response.status).toBe(409);expect((await response.json()).code).toBe('ASSIGNMENT_ROSTER_CHANGED');
    expect((await (await get(teacher.token)).json()).owned).toHaveLength(0);
    expect((await post(teacher.token,{...intent,sourceRevision:confirm.sourceRevision})).status).toBe(400);
    response=await post(teacher.token,{...intent,recoverOnly:true});expect(response.status).toBe(409);expect((await response.json()).code).toBe('ASSIGNMENT_CONFIRMATION_REQUIRED');
    const fresh={...intent,...await selection()};
    response=await post(teacher.token,fresh);expect(response.status).toBe(200);const acknowledged=await response.json(),{id}=acknowledged;
    expect(acknowledged.receipt).toEqual({actorId:teacher.user.id,requestId:intent.requestId,classId,examId:exam.id,opensAt:intent.opensAt,closesAt:intent.closesAt});
    // An acknowledgement replay returns the immutable original, not new source/roster.
    await db.exam.update({where:{id:exam.id},data:{title:'Changed after sealing'}});
    await post(teacher.token,{action:'remove_member',classId,studentId:sibling.user.id});
    for(const replay of [fresh,{...intent,recoverOnly:true}]){
      response=await post(teacher.token,replay);expect(response.status).toBe(200);expect(await response.json()).toEqual(acknowledged);
    }
    const owned=(await (await get(teacher.token)).json()).owned;
    expect(owned).toHaveLength(1);expect(owned[0]).toMatchObject({id,title:'Changed source',assigned_count:2});
    expect((await post(sibling.token,{action:'start',assignmentId:id})).status).toBe(200);
  });
  it('deduplicates concurrent assignment requests and safely retries sealed roster and paper after changes',async()=>{
    const [teacher,student,sibling,outsider]=await Promise.all([account(),account(),account(),account()]);
    const q={id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'QA assignment request',authorId:teacher.user.id,questionsJson:JSON.stringify([q]),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA idempotent class'})).json();
    const {id:otherClass}=await (await post(teacher.token,{action:'create_class',name:'QA other class'})).json();
    await enroll(teacher,student,classId);await enroll(teacher,sibling,otherClass);
    const opensAt=new Date(Date.now()-60000).toISOString(),closesAt=new Date(Date.now()+600000).toISOString();
    const intent={action:'assign',requestId:crypto.randomUUID(),classId,examId:exam.id,opensAt,closesAt};
    expect((await post(teacher.token,{...intent,requestId:'bad'})).status).toBe(400);
    const [a,b]=await Promise.all([post(teacher.token,intent),post(teacher.token,intent)]);
    expect(a.status).toBe(200);expect(b.status).toBe(200);const first=(await a.json()).id;
    expect((await b.json()).id).toBe(first);
    await db.exam.update({where:{id:exam.id},data:{questionsJson:JSON.stringify([{...q,correctAnswer:'B'}])}});
    await enroll(teacher,sibling,classId);
    const retry=await post(teacher.token,intent);expect(retry.status).toBe(200);expect((await retry.json()).id).toBe(first);
    for(const changed of [{classId:otherClass},{closesAt:new Date(Date.now()+900000).toISOString()}]){
      const conflict=await post(teacher.token,{...intent,...changed});expect(conflict.status).toBe(409);expect((await conflict.json()).code).toBe('ASSIGNMENT_REQUEST_CHANGED');
    }
    expect((await post(outsider.token,intent)).status).toBe(403);
    const list=(await (await get(teacher.token)).json()).owned;expect(list).toHaveLength(1);expect(list[0]).toMatchObject({id:first,assigned_count:1});
    expect((await post(sibling.token,{action:'start',assignmentId:first})).status).toBe(403);
    const {attempt}=await (await post(student.token,{action:'start',assignmentId:first})).json();
    expect((await (await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}})).json()).result.score).toBe(10);
    // Competing classes with one request key yield exactly one new assignment.
    const second={...intent,requestId:crypto.randomUUID()};
    const race=await Promise.all([post(teacher.token,second),post(teacher.token,{...second,classId:otherClass})]);
    expect(race.map(r=>r.status).sort()).toEqual([200,409]);
    expect((await (await get(teacher.token)).json()).owned).toHaveLength(2);
  });
  it('rejects invalid historical assignment score without writing a grade or changing the immutable snapshot',async()=>{
    const [teacher,student]=await Promise.all([account(),account()]);
    const invalid=[{id:1,type:'multiple_choice',rawText:'QA',content:'Invalid historical QA?',score:0.001,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'}];
    const paper=await db.exam.create({data:{id:crypto.randomUUID(),title:'QA score',authorId:teacher.user.id,questionsJson:JSON.stringify(invalid),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA score class'})).json();
    await enroll(teacher,student,classId);
    const opens=new Date(Date.now()-60000),closes=new Date(Date.now()+600000);
    const denied=await post(teacher.token,{action:'assign',classId,examId:paper.id,opensAt:opens.toISOString(),closesAt:closes.toISOString()});
    expect(denied.status).toBe(409);expect((await denied.json()).code).toBe('INVALID_EXAM');
    const assignmentId=crypto.randomUUID();
    // Emulate a historical frozen assignment produced before score validation.
    await db.$transaction(async tx=>{
      await tx.$executeRaw`INSERT INTO qa_assignments (id,classroom_id,exam_id,title,version,questions,result_policy,duration_minutes,opens_at,closes_at)
        VALUES (${assignmentId},${classId},${paper.id},'QA historical',${'a'.repeat(64)},${JSON.stringify(invalid)}::jsonb,'hidden',10,${opens},${closes})`;
      await tx.$executeRaw`INSERT INTO qa_assignment_roster (assignment_id,user_id) VALUES (${assignmentId},${student.user.id})`;
      await tx.$executeRaw`INSERT INTO qa_assignment_roster_seals(assignment_id) VALUES(${assignmentId})`;
    });
    const start=await post(student.token,{action:'start',assignmentId});expect(start.status).toBe(200);
    const {attempt}=await start.json();
    const result=await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}});
    expect(result.status).toBe(409);expect((await result.json()).code).toBe('INVALID_ASSIGNMENT_SCORE');
    const [row]=await db.$queryRaw<{score:number|null;submitted_at:Date|null;answers:unknown}[]>`SELECT score,submitted_at,answers FROM qa_assignment_attempts WHERE id=${attempt.id}`;
    expect(row.score).toBeNull();expect(row.submitted_at).toBeNull();expect(row.answers).toBeNull();
    const reread=await post(student.token,{action:'start',assignmentId});expect(reread.status).toBe(200);expect((await reread.json()).attempt.id).toBe(attempt.id);
  });
  it('shows only the learner’s own submitted snapshot when frozen policy permits answer review',async()=>{
    const [teacher,student,sibling,outsider]=await Promise.all([account(),account(),account(),account()]);
    const question={id:1,type:'multiple_choice',rawText:'PRIVATE_IMPORT_METADATA',content:'Review?',score:10,options:[{key:'A',content:'A',teacherMetadata:'PRIVATE_OPTION_METADATA'},{key:'B',content:'B'}],correctAnswer:'A',explanation:'Frozen explanation',teacherMetadata:'PRIVATE_QUESTION_METADATA'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'QA review',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),settingsJson:JSON.stringify({showResultAfterSubmit:'score_and_answers'}),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA review class'})).json();
    for(const learner of [student,sibling])expect((await enroll(teacher,learner,classId)).status).toBe(200);
    const schedule={opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()};
    const {id:assignmentId}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,...schedule})).json();
    const review=(token:string,id=assignmentId)=>post(token,{action:'review',assignmentId:id});
    for(const actor of [student,sibling,outsider,teacher])expect((await review(actor.token)).status).toBe(403);
    const {attempt}=await (await post(student.token,{action:'start',assignmentId})).json();
    expect(attempt.questions[0]).not.toHaveProperty('correctAnswer');
    expect((await review(student.token)).status).toBe(403);
    await db.exam.update({where:{id:exam.id},data:{questionsJson:JSON.stringify([{...question,correctAnswer:'B',explanation:'New source'}]),settingsJson:JSON.stringify({showResultAfterSubmit:'hidden'})}});
    expect((await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}})).status).toBe(200);
    const res=await review(student.token);expect(res.status).toBe(200);expect(res.headers.get('cache-control')).toContain('no-store');
    const body=(await res.json()).review;
    expect(body).toMatchObject({actorId:student.user.id,assignmentId,version:attempt.version,answers:{1:'A'},score:10,totalScore:10,questions:[{correctAnswer:'A',explanation:'Frozen explanation',rawText:'Review?'}]});
    expect(JSON.stringify(body)).not.toContain('PRIVATE_');
    const [sealed]=await db.$queryRaw<{questions:unknown}[]>`SELECT questions FROM qa_assignments WHERE id=${assignmentId}`;
    expect(JSON.stringify(sealed.questions)).toContain('PRIVATE_IMPORT_METADATA');
    for(const actor of [sibling,outsider,teacher])expect((await review(actor.token)).status).toBe(403);
    expect((await (await get(student.token)).json()).assigned[0]).toMatchObject({version:attempt.version,can_review:true});
    expect((await (await get(sibling.token)).json()).assigned[0].can_review).toBe(false);
    expect((await post(teacher.token,{action:'cancel_assignment',assignmentId})).status).toBe(200);
    expect((await review(student.token)).status).toBe(200);
    // Freeze score_only on another assignment, then relax the source policy.
    await db.exam.update({where:{id:exam.id},data:{settingsJson:JSON.stringify({showResultAfterSubmit:'score_only'})}});
    const {id:scoreOnly}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,...schedule})).json();
    const {attempt:only}=await (await post(student.token,{action:'start',assignmentId:scoreOnly})).json();
    expect((await post(student.token,{action:'submit',attemptId:only.id,answers:{1:'B'}})).status).toBe(200);
    await db.exam.update({where:{id:exam.id},data:{settingsJson:JSON.stringify({showResultAfterSubmit:'score_and_answers'})}});
    expect((await review(student.token,scoreOnly)).status).toBe(403);
    expect((await (await get(student.token)).json()).assigned.find((a:{id:string})=>a.id===scoreOnly).can_review).toBe(false);
  });
  it('freezes hidden score policy and exposes grades only to the assignment owner',async()=>{
    const [teacher,student,outsider]=await Promise.all([account(),account(),account()]);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA ?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'Hidden QA paper',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),settingsJson:JSON.stringify({showResultAfterSubmit:'hidden'}),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA hidden'})).json();
    await enroll(teacher,student,classId);
    const {id:assignmentId}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()})).json();
    const {attempt}=await (await post(student.token,{action:'start',assignmentId})).json();
    await db.exam.update({where:{id:exam.id},data:{settingsJson:JSON.stringify({showResultAfterSubmit:'score_and_answers'})}});
    const first=await (await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}})).json();
    expect(first.result).toEqual({score:null,totalScore:null});
    const retry=await (await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'B'}})).json();
    expect(retry.result).toEqual(first.result);expect(first.alreadySubmitted).toBe(false);expect(retry.alreadySubmitted).toBe(true);
    const assigned=(await (await get(student.token)).json()).assigned[0];
    expect(assigned.score).toBeNull();expect(assigned.total_score).toBeNull();expect(assigned.submitted_at).not.toBeNull();expect(assigned.can_review).toBe(false);expect(assigned).not.toHaveProperty('version');
    expect((await post(student.token,{action:'review',assignmentId})).status).toBe(403);
    for(const actor of [student,outsider])expect((await post(actor.token,{action:'gradebook',assignmentId})).status).toBe(403);
    const report=await (await post(teacher.token,{action:'gradebook',assignmentId})).json();
    expect(report.rows).toEqual([expect.objectContaining({user_id:student.user.id,score:10,total_score:10})]);
    expect(report.rows[0]).not.toHaveProperty('answers');
  });

  it('permits only owner cancellation, keeps submitted grade and rejects unfinished or new attempts',async()=>{
    const [teacher,student,second,third,outsider]=await Promise.all([account(),account(),account(),account(),account()]);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA ?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'Cancel QA',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA cancel'})).json();
    for(const actor of [student,second,third])await enroll(teacher,actor,classId);
    const {id:assignmentId}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()})).json();
    const a=await (await post(student.token,{action:'start',assignmentId})).json();
    const b=await (await post(second.token,{action:'start',assignmentId})).json();
    expect((await post(student.token,{action:'submit',attemptId:a.attempt.id,answers:{1:'A'}})).status).toBe(200);
    for(const actor of [student,outsider])expect((await post(actor.token,{action:'cancel_assignment',assignmentId})).status).toBe(403);
    for(let i=0;i<2;i++)expect((await post(teacher.token,{action:'cancel_assignment',assignmentId})).status).toBe(200);
    const refused=await post(second.token,{action:'submit',attemptId:b.attempt.id,answers:{1:'A'}});expect(refused.status).toBe(409);expect((await refused.json()).code).toBe('ASSIGNMENT_CANCELLED');
    expect((await post(second.token,{action:'start',assignmentId})).status).toBe(409);
    expect((await post(teacher.token,{action:'extend_attempt',assignmentId,attemptId:b.attempt.id,minutes:15})).status).toBe(409);
    expect((await post(third.token,{action:'start',assignmentId})).status).toBe(409);
    const retry=await (await post(student.token,{action:'submit',attemptId:a.attempt.id,answers:{1:'B'}})).json();
    expect(retry.result).toEqual({score:10,totalScore:10});
    const assigned=(await (await get(second.token)).json()).assigned[0];
    expect(assigned.cancelled_at).not.toBeNull();expect(assigned.attempt_id).toBe(b.attempt.id);expect(assigned.submitted_at).toBeNull();
    const report=await (await post(teacher.token,{action:'gradebook',assignmentId})).json();
    expect(report.rows).toHaveLength(3);
    expect(report.rows.find((r:any)=>r.user_id===student.user.id).score).toBe(10);
    expect(report.rows.find((r:any)=>r.user_id===second.user.id).score).toBeNull();
  });

  it('shows authoritative assignment status and retains the attempt reference after deadline',async()=>{
    const [teacher,student]=await Promise.all([account(),account()]);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA ?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'Expiry QA',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA expiry'})).json();
    await enroll(teacher,student,classId);
    async function assign(open:number,close:number){
      const {id}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()+open).toISOString(),closesAt:new Date(Date.now()+close).toISOString()})).json();return id;
    }
    const future=await assign(60000,120000),closed=await assign(-120000,-60000),active=await assign(-60000,600000);
    const getRows=async()=>{const workspace=await (await get(student.token)).json();expect(Number.isSafeInteger(workspace.serverNow)).toBe(true);expect(Math.abs(workspace.serverNow-Date.now())).toBeLessThan(30000);return workspace.assigned as any[];};
    let rows=await getRows();
    expect(rows.find(r=>r.id===future).status).toBe('not_open');
    expect(rows.find(r=>r.id===closed).status).toBe('closed');
    expect(rows.find(r=>r.id===active).status).toBe('available');
    expect(rows.find(r=>r.id===future)).not.toHaveProperty('version');expect(rows.find(r=>r.id===closed)).not.toHaveProperty('version');
    expect(rows.find(r=>r.id===active).version).toMatch(/^[a-f0-9]{64}$/);
    const {attempt}=await (await post(student.token,{action:'start',assignmentId:active})).json();
    rows=await getRows();expect(rows.find(r=>r.id===active).status).toBe('in_progress');
    const expiredId=crypto.randomUUID();
    await db.$executeRaw`INSERT INTO qa_assignment_attempts(id,assignment_id,user_id,started_at,deadline) VALUES(${expiredId},${closed},${student.user.id},now()-interval '2 minutes',now()-interval '1 minute')`;
    rows=await getRows();const expired=rows.find(r=>r.id===closed);
    expect(expired.status).toBe('expired');expect(expired.attempt_id).toBe(expiredId);expect(expired).not.toHaveProperty('version');
    expect(rows.find(r=>r.id===active).attempt_id).toBe(attempt.id);
    expect((await post(student.token,{action:'start',assignmentId:closed})).status).toBe(409);
  });

  it('extends only one owned unfinished attempt once, preserving version, sibling attempts and grade',async()=>{
    const [teacher,student,second,outsider]=await Promise.all([account(),account(),account(),account()]);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA ?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'Extend QA',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA extend'})).json();
    for(const actor of [student,second])await enroll(teacher,actor,classId);
    const {id:assignmentId}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()})).json();
    const ownerWorkspace=(await (await get(teacher.token)).json()).owned.find((a:any)=>a.id===assignmentId);
    const attempt={id:crypto.randomUUID(),version:ownerWorkspace.version};
    await db.$executeRaw`INSERT INTO qa_assignment_attempts(id,assignment_id,user_id,started_at,deadline) VALUES(${attempt.id},${assignmentId},${student.user.id},now()-interval '2 minutes',now()-interval '1 minute')`;
    const sibling=(await (await post(second.token,{action:'start',assignmentId})).json()).attempt;
    const extend={action:'extend_attempt',assignmentId,attemptId:attempt.id,minutes:15};
    for(const actor of [student,outsider])expect((await post(actor.token,extend)).status).toBe(403);
    expect((await post(teacher.token,{...extend,minutes:121})).status).toBe(400);
    const responses=await Promise.all([post(teacher.token,extend),post(teacher.token,extend)]);
    for(const response of responses)expect(response.status).toBe(200);
    const [first,retry]=await Promise.all(responses.map(r=>r.json()));
    expect(first.deadline).toBe(retry.deadline);
    expect(Date.parse(first.deadline)).toBeGreaterThan(Date.now()+14*60000);
    expect((await post(teacher.token,{...extend,minutes:20})).status).toBe(409);
    const reopened=(await (await post(student.token,{action:'start',assignmentId})).json()).attempt;
    expect(reopened.id).toBe(attempt.id);expect(reopened.version).toBe(attempt.version);expect(reopened.deadline).toBe(first.deadline);
    expect(((await (await post(second.token,{action:'start',assignmentId})).json()).attempt).deadline).toBe(sibling.deadline);
    const rows=(await (await get(student.token)).json()).assigned;
    expect(rows[0]).toMatchObject({status:'in_progress',attempt_deadline:first.deadline,extended_minutes:15});
    const report=await (await post(teacher.token,{action:'gradebook',assignmentId})).json();
    expect(report.rows.find((r:any)=>r.user_id===student.user.id)).toMatchObject({deadline:first.deadline,extended_minutes:15});
    expect((await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}})).status).toBe(200);
    await post(second.token,{action:'submit',attemptId:sibling.id,answers:{1:'B'}});
    expect((await post(teacher.token,{...extend,attemptId:sibling.id})).status).toBe(409);
    const grade=await (await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'B'}})).json();
    expect(grade.result).toEqual({score:10,totalScore:10});
    const [audit]=await db.$queryRaw<{count:bigint}[]>`SELECT count(*) FROM qa_attempt_extensions WHERE attempt_id=${attempt.id}`;
    expect(audit.count).toBe(1n);
    expect((await (await post(teacher.token,extend)).json()).deadline).toBe(first.deadline);
    const old=await post(teacher.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-9*86400000).toISOString(),closesAt:new Date(Date.now()-8*86400000).toISOString()});
    expect(old.status).toBe(200);const oldAssignment=(await old.json()).id,oldAttempt=crypto.randomUUID();
    await db.$executeRaw`INSERT INTO qa_assignment_attempts(id,assignment_id,user_id,started_at,deadline) VALUES (${oldAttempt},${oldAssignment},${student.user.id},now()-interval '9 days',now()-interval '8 days')`;
    const stale=await post(teacher.token,{action:'extend_attempt',assignmentId:oldAssignment,attemptId:oldAttempt,minutes:15});
    expect(stale.status).toBe(409);expect((await stale.json()).code).toBe('EXTENSION_WINDOW_CLOSED');
    expect((await post(teacher.token,{...extend,assignmentId:oldAssignment})).status).toBe(403);
  });

  it('grants one makeup window to a rostered student without a prior attempt after original close',async()=>{
    const [teacher,student,other,outsider]=await Promise.all([account(),account(),account(),account()]);
    const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA ?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'Makeup QA',authorId:teacher.user.id,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:10}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA makeup'})).json();
    for(const actor of [student,other])await enroll(teacher,actor,classId);
    const {id:assignmentId}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-120000).toISOString(),closesAt:new Date(Date.now()-60000).toISOString()})).json();
    const grant={action:'grant_makeup',assignmentId,studentId:student.user.id,minutes:15};
    expect((await post(student.token,{action:'start',assignmentId})).status).toBe(409);
    expect((await post(outsider.token,grant)).status).toBe(403);
    expect((await post(teacher.token,{...grant,studentId:outsider.user.id})).status).toBe(403);
    expect((await post(teacher.token,{...grant,minutes:121})).status).toBe(400);
    const results=await Promise.all([post(teacher.token,grant),post(teacher.token,grant)]);
    for(const r of results)expect(r.status).toBe(200);
    const [a,b]=await Promise.all(results.map(r=>r.json()));expect(a.closesAt).toBe(b.closesAt);
    expect((await post(teacher.token,{...grant,minutes:30})).status).toBe(409);
    const rows=(await (await get(student.token)).json()).assigned;
    expect(rows[0]).toMatchObject({status:'available',makeup_closes_at:a.closesAt});
    expect((await post(other.token,{action:'start',assignmentId})).status).toBe(409);
    const {attempt}=await (await post(student.token,{action:'start',assignmentId})).json();
    expect(Date.parse(attempt.deadline)).toBeLessThan(Date.parse(a.closesAt));
    expect((await (await post(student.token,{action:'start',assignmentId})).json()).attempt.id).toBe(attempt.id);
    const submitted=await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}});expect(submitted.status).toBe(200);
    expect((await submitted.json()).result).toEqual({score:10,totalScore:10});
    const report=await (await post(teacher.token,{action:'gradebook',assignmentId})).json();
    expect(report.rows.find((r:any)=>r.user_id===student.user.id)).toMatchObject({makeup_closes_at:a.closesAt,score:10,can_makeup:false});
    expect(report.rows.find((r:any)=>r.user_id===other.user.id)).toMatchObject({makeup_closes_at:null,can_makeup:true});
    await post(teacher.token,{action:'cancel_assignment',assignmentId});
    expect((await post(teacher.token,{...grant,studentId:other.user.id})).status).toBe(409);
    const [count]=await db.$queryRaw<{count:bigint}[]>`SELECT count(*) FROM qa_makeup_grants WHERE assignment_id=${assignmentId}`;
    expect(count.count).toBe(1n);
    const {id:stillOpen}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()})).json();
    const premature=await post(teacher.token,{...grant,assignmentId:stillOpen});expect(premature.status).toBe(409);expect((await premature.json()).code).toBe('MAKEUP_WINDOW_INVALID');
    const {id:past}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,opensAt:new Date(Date.now()-120000).toISOString(),closesAt:new Date(Date.now()-60000).toISOString()})).json();
    await db.$executeRaw`INSERT INTO qa_assignment_attempts (id,assignment_id,user_id,started_at,deadline) VALUES (${crypto.randomUUID()},${past},${student.user.id},now()-interval '2 minutes',now()-interval '1 minute')`;
    const existing=await post(teacher.token,{...grant,assignmentId:past});expect(existing.status).toBe(409);expect((await existing.json()).code).toBe('MAKEUP_ATTEMPT_EXISTS');
  });

  it('revokes a single rostered unfinished student without deleting or regrading any attempt',async()=>{
    const [teacher,student,sibling,outsider]=await Promise.all([account(),account(),account(),account()]);
    const q={id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
    const exam=await db.exam.create({data:{id:crypto.randomUUID(),title:'QA revoke',authorId:teacher.user.id,questionsJson:JSON.stringify([q]),durationMinutes:10,totalQuestions:1}});
    const {id:classId}=await (await post(teacher.token,{action:'create_class',name:'QA revoke'})).json();
    for(const user of [student,sibling])expect((await enroll(teacher,user,classId)).status).toBe(200);
    const schedule={opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()};
    const {id:assignmentId}=await (await post(teacher.token,{action:'assign',classId,examId:exam.id,...schedule})).json();
    const {attempt}=await (await post(student.token,{action:'start',assignmentId})).json();
    const revoke={action:'revoke_student',assignmentId,studentId:student.user.id};
    expect((await post(outsider.token,revoke)).status).toBe(403);
    expect((await post(teacher.token,{...revoke,studentId:outsider.user.id})).status).toBe(403);
    const revoked=await Promise.all([post(teacher.token,revoke),post(teacher.token,revoke)]);
    for(const r of revoked)expect(r.status).toBe(200);
    const [a,b]=await Promise.all(revoked.map(r=>r.json()));expect(a.revokedAt).toBe(b.revokedAt);
    const blocked=await post(student.token,{action:'start',assignmentId});expect(blocked.status).toBe(409);expect((await blocked.json()).code).toBe('ASSIGNMENT_REVOKED');
    const failed=await post(student.token,{action:'submit',attemptId:attempt.id,answers:{1:'A'}});expect(failed.status).toBe(409);expect((await failed.json()).code).toBe('ASSIGNMENT_REVOKED');
    expect((await post(teacher.token,{action:'extend_attempt',assignmentId,attemptId:attempt.id,minutes:15})).status).toBe(409);
    expect((await post(teacher.token,{action:'grant_makeup',assignmentId,studentId:student.user.id,minutes:30})).status).toBe(409);
    const mine=(await (await get(student.token)).json()).assigned[0];expect(mine).toMatchObject({status:'revoked',attempt_id:attempt.id,score:null,revoked_at:a.revokedAt});
    const other=await post(sibling.token,{action:'start',assignmentId});expect(other.status).toBe(200);const otherAttempt=(await other.json()).attempt;
    expect((await (await post(sibling.token,{action:'submit',attemptId:otherAttempt.id,answers:{1:'A'}})).json()).result).toEqual({score:10,totalScore:10});
    const submitted=await post(teacher.token,{...revoke,studentId:sibling.user.id});expect(submitted.status).toBe(409);expect((await submitted.json()).code).toBe('ATTEMPT_ALREADY_SUBMITTED');
    const {rows}=await (await post(teacher.token,{action:'gradebook',assignmentId})).json();
    expect(rows.find((r:any)=>r.user_id===student.user.id)).toMatchObject({revoked_at:a.revokedAt,status:'revoked',can_revoke:false,can_extend:false,can_makeup:false,score:null});
    expect(rows.find((r:any)=>r.user_id===sibling.user.id)).toMatchObject({revoked_at:null,status:'submitted',score:10,can_revoke:false});
    const teacherWorkspace=(await (await get(teacher.token)).json()).owned.find((r:any)=>r.id===assignmentId);
    expect(teacherWorkspace.version).toBe(attempt.version);expect(mine).not.toHaveProperty('version');
    const [raw]=await db.$queryRaw<{score:number|null;submitted_at:Date|null}[]>`SELECT score,submitted_at FROM qa_assignment_attempts WHERE id=${attempt.id}`;expect(raw).toEqual({score:null,submitted_at:null});
    await expect(db.$executeRaw`DELETE FROM qa_assignment_revocations WHERE assignment_id=${assignmentId}`).rejects.toThrow();
    const [roster]=await db.$queryRaw<{count:bigint}[]>`SELECT count(*) FROM qa_assignment_roster WHERE assignment_id=${assignmentId}`;expect(roster.count).toBe(2n);
  });

});
