import { afterAll,beforeAll,describe,it,expect,vi } from 'vitest';
import { NextRequest } from 'next/server';
import { Prisma, type PrismaClient } from '@prisma/client';
import { authService } from '@/server/authService';
import { deleteEmptyExams, ExamHasAssignments } from '@/server/examDeletion';
import { deleteUnusedAccounts } from '@/server/accountDeletion';
import { DELETE as teacherDelete } from '@/app/api/exams/[id]/route';
import { DELETE as adminDeleteExam, POST as adminExam } from '@/app/api/admin/exams/route';
import { DELETE as adminDeleteUser, POST as adminUser } from '@/app/api/admin/users/route';
import { POST as classroom } from '@/app/api/qa/classroom/route';
import { classroomQaEnabled } from './guard';
import { localClassroomDb } from './service';
import { hasClassroomAccountDependencies, hasClassroomExamDependencies } from './deletionDependencies';

it('does not query classroom tables without exact disposable opt-in',async()=>{
  const query=vi.fn();
  const tx={$queryRaw:query} as unknown as Prisma.TransactionClient;
  vi.stubEnv('ZENOX_QA_LOCAL_DB','1');
  vi.stubEnv('ZENOX_CLASSROOM_QA_URL','postgresql://qa@127.0.0.1:55438/zenox_qa_classroom');
  vi.stubEnv('DATABASE_URL','postgresql://qa@never-connect.invalid:5432/production');
  try{
    expect(await hasClassroomExamDependencies(tx,['exam'])).toBe(false);
    expect(await hasClassroomAccountDependencies(tx,['user'])).toBe(false);
    expect(query).not.toHaveBeenCalled();
  }finally{vi.unstubAllEnvs();}
});

describe.skipIf(!classroomQaEnabled())('Classroom deletion boundaries (disposable localhost only)',()=>{
  let db:PrismaClient;
  beforeAll(()=>{db=localClassroomDb();});
  afterAll(async()=>{await db?.$disconnect();});
  const password='LocalFake-123456';
  const account=async(role='USER')=>{
    const registered=await authService.registerSession({fullName:'QA deletion fixture',phone:'097'+Math.random().toString().slice(2,9),password});
    if(role==='USER')return registered;
    await db.user.update({where:{id:registered.user.id},data:{role}});
    return authService.loginUser(registered.user.phone,password);
  };
  const question={id:1,type:'multiple_choice',rawText:'QA',content:'QA?',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
  const exam=(authorId:string)=>db.exam.create({data:{id:crypto.randomUUID(),title:'QA deletion paper',authorId,questionsJson:JSON.stringify([question]),totalQuestions:1,durationMinutes:10}});
  const req=(token:string,path:string,body?:object)=>new NextRequest('http://localhost'+path,{headers:{authorization:'Bearer '+token},method:body?'POST':'DELETE',...(body?{body:JSON.stringify(body)}:{})});
  const post=(token:string,body:object)=>classroom(req(token,'/api/qa/classroom',body));
  const classCode=async(classId:string)=>(await db.$queryRaw<{join_code:string}[]>`SELECT join_code FROM qa_classrooms WHERE id=${classId}`)[0].join_code;
  const enroll=async(teacher:{token:string},student:{token:string},classId:string)=>{
    const requested=await post(student.token,{action:'request_join',joinCode:await classCode(classId)});expect(requested.status).toBe(200);
    const {requestId}=await requested.json();expect(requestId).toBeTruthy();return post(teacher.token,{action:'approve_join',requestId});
  };
  const createClass=async(token:string)=>{const res=await post(token,{action:'create_class',name:'QA deletion class'});expect(res.status).toBe(200);return (await res.json()).id as string;};
  const code=async(res:Response,status:number,value:string)=>{expect(res.status).toBe(status);expect(await res.json()).toMatchObject({code:value,success:false});};

  it('retains assigned and cancelled snapshots in teacher/admin single and bulk deletion',async()=>{
    const teacher=await account(),manager=await account('OWNER'),student=await account();
    const [assigned,empty]=await Promise.all([exam(teacher.user.id),exam(teacher.user.id)]);
    const classId=await createClass(teacher.token);
    expect((await enroll(teacher,student,classId)).status).toBe(200);
    const r=await post(teacher.token,{action:'assign',examId:assigned.id,classId,opensAt:new Date(Date.now()-60000).toISOString(),closesAt:new Date(Date.now()+600000).toISOString()});
    expect(r.status).toBe(200);const {id:assignmentId}=await r.json();
    await code(await teacherDelete(req(teacher.token,'/api/exams/'+assigned.id),{params:{id:assigned.id}}),409,'EXAM_HAS_ASSIGNMENTS');
    expect((await post(teacher.token,{action:'cancel_assignment',assignmentId})).status).toBe(200);
    await code(await adminDeleteExam(req(manager.token,'/api/admin/exams?examId='+assigned.id)),409,'EXAM_HAS_ASSIGNMENTS');
    await code(await adminExam(req(manager.token,'/api/admin/exams',{action:'bulk_delete',examIds:[assigned.id,empty.id]})),409,'EXAM_HAS_ASSIGNMENTS');
    expect(await db.exam.count({where:{id:{in:[assigned.id,empty.id]}}})).toBe(2);
    expect(await db.$queryRaw`SELECT exam_id FROM qa_assignments WHERE id=${assignmentId}`).toEqual([{exam_id:assigned.id}]);
    expect((await teacherDelete(req(teacher.token,'/api/exams/'+empty.id),{params:{id:empty.id}})).status).toBe(200);
  });

  it('retains class owner and inactive member even without any main exam/submission',async()=>{
    const manager=await account('OWNER'),teacher=await account(),student=await account(),empty=await account();
    const classId=await createClass(teacher.token);
    expect((await enroll(teacher,student,classId)).status).toBe(200);
    expect((await post(teacher.token,{action:'remove_member',classId,studentId:student.user.id})).status).toBe(200);
    for(const target of [teacher,student]){
      await code(await adminDeleteUser(req(manager.token,'/api/admin/users?userId='+target.user.id)),409,'USER_HAS_CLASSROOM_RECORDS');
    }
    await code(await adminUser(req(manager.token,'/api/admin/users',{action:'bulk_delete',userIds:[student.user.id,empty.user.id]})),409,'USER_HAS_CLASSROOM_RECORDS');
    expect(await db.user.count({where:{id:{in:[teacher.user.id,student.user.id,empty.user.id]}}})).toBe(3);
    expect(await db.$queryRaw`SELECT active FROM qa_class_members WHERE classroom_id=${classId} AND user_id=${student.user.id}`).toEqual([{active:false}]);
    expect((await adminDeleteUser(req(manager.token,'/api/admin/users?userId='+empty.user.id))).status).toBe(200);
  });

  it('refuses account deletion for a pending consent request without adding a member',async()=>{
    const manager=await account('OWNER'),teacher=await account(),student=await account();
    const classId=await createClass(teacher.token);
    expect((await post(student.token,{action:'request_join',joinCode:await classCode(classId)})).status).toBe(200);
    expect(await db.$queryRaw`SELECT user_id FROM qa_class_members WHERE classroom_id=${classId}`).toEqual([]);
    await code(await adminDeleteUser(req(manager.token,'/api/admin/users?userId='+student.user.id)),409,'USER_HAS_CLASSROOM_RECORDS');
  });
  it('waits for an uncommitted class enrollment and retains linked account',async()=>{
    const manager=await account('OWNER'),teacher=await account(),student=await account();
    const classId=await createClass(teacher.token);
    let inserted!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{inserted=r;});
    const hold=new Promise<void>(r=>{release=r;});
    const writing=db.$transaction(async tx=>{
      await tx.$executeRaw`INSERT INTO qa_class_members(classroom_id,user_id) VALUES (${classId},${student.user.id})`;
      inserted();await hold;
    });
    await ready;
    const deletion=deleteUnusedAccounts(manager.user.id,[student.user.id]).then(()=> 'deleted',error=>error.code);
    try{await new Promise(r=>setTimeout(r,150));}finally{release();}
    await writing;
    expect(await deletion).toBe('USER_HAS_CLASSROOM_RECORDS');
    expect(await db.user.count({where:{id:student.user.id}})).toBe(1);
  });

  it('waits for uncommitted assignment and retains exam',async()=>{
    const teacher=await account();
    const paper=await exam(teacher.user.id),classId=await createClass(teacher.token);
    const assignmentId=crypto.randomUUID();
    let inserted!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{inserted=r;});
    const hold=new Promise<void>(r=>{release=r;});
    const writing=db.$transaction(async tx=>{
      await tx.$executeRaw`INSERT INTO qa_assignments(id,classroom_id,exam_id,title,questions,result_policy,version,duration_minutes,opens_at,closes_at)
        VALUES (${assignmentId},${classId},${paper.id},'QA concurrent','[]'::jsonb,'hidden',${'a'.repeat(64)},10,now(),now()+interval '1 hour')`;
      await tx.$executeRaw`INSERT INTO qa_assignment_roster_seals(assignment_id) VALUES (${assignmentId})`;
      inserted();await hold;
    });
    await ready;
    const deletion=deleteEmptyExams([paper.id]).then(()=>false,error=>error instanceof ExamHasAssignments);
    try{await new Promise(r=>setTimeout(r,150));}finally{release();}
    await writing;
    expect(await deletion).toBe(true);
    expect(await db.exam.count({where:{id:paper.id}})).toBe(1);
  });
});
