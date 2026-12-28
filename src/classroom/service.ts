/** Authenticated Classroom service. All real requests use the shared application database. */
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { lockSessionActor,type SessionIdentity } from '../server/sessionAuthority';
import { InvalidAuthSession } from '../server/authErrors';
import {attemptLimitOrDefault,hasAnotherAttempt,type AttemptLimit} from './attemptPolicy';
import {prisma} from '../server/prisma';
import { classroomAssignmentContract,validClassroomDuration } from './assignmentContract';
import {classroomAttemptPaper} from './attemptPaper';
import { answersFitQuestions, readStoredAnswers } from '../server/submissionPayload';
import { examVersion, rowEditRevision } from '../server/examVersion';
import { calculateSubmissionScore } from '../server/submissionScore';
import { validExamQuestionSet } from '../utils/examReview';
import type { Exam, Question, StudentAnswerValue } from '../types/exam';

import {readClassroomRole,type ClassroomRole} from './role';
export type {ClassroomRole} from './role';
type Assignment={id:string; exam_id:string; title:string; version:string; questions:Question[];result_policy:string;duration_minutes:number;attempt_limit:AttemptLimit;shuffle_questions:boolean;shuffle_options:boolean;opens_at:Date;closes_at:Date};
// A roster token is a precondition, not authorization. The owner-only list
// derives it from exactly the active members shown in that response.
const rosterRevision=(classId:string,ids:string[])=>createHash('sha256').update(JSON.stringify(['classroom-roster-v1',classId,[...ids].sort()])).digest('hex');
type Attempt={id:string;assignment_id:string;user_id:string;attempt_no:number;started_at:Date;deadline:Date;submitted_at:Date|null;score:number|null;total_score:number|null};
export class ClassroomService {
  private readonly db=prisma;
  constructor(private readonly identity:SessionIdentity){}
  private async current(tx:Prisma.TransactionClient,actorId:string,mode:'share'|'update'='share',required?:ClassroomRole){
    if(this.identity.userId!==actorId)throw new InvalidAuthSession();
    await lockSessionActor(tx,this.identity,mode);
    const role=await readClassroomRole(tx,actorId);
    if(required&&role!==required)throw new Error(role?'CLASSROOM_ROLE_DENIED':'CLASSROOM_ROLE_REQUIRED');
    return role;
  }
  async role(actorId:string){return this.db.$transaction(tx=>this.current(tx,actorId));}
  async setRole(actorId:string,role:ClassroomRole){
    return this.db.$transaction(async tx=>{
      const prior=await this.current(tx,actorId,'update');
      if(prior&&prior!==role)throw new Error('CLASSROOM_ROLE_FIXED');
      await tx.$executeRaw`INSERT INTO zenox_classroom_profiles(user_id,role) VALUES(${actorId},${role}) ON CONFLICT(user_id) DO NOTHING`;
      const [profile]=await tx.$queryRaw<{role:ClassroomRole}[]>`SELECT role FROM zenox_classroom_profiles WHERE user_id=${actorId}`;
      if(profile?.role!==role)throw new Error('CLASSROOM_ROLE_FIXED');
      return role;
    });
  }
  async workspace(actorId:string){
    return this.db.$transaction(async tx=>{
      const role=await this.current(tx,actorId);
      const [classes,members,exams,owned,assigned,joinRequests,myRequests,myMemberships,clock]=await Promise.all([
        role==='teacher'?tx.$queryRaw<{id:string;name:string;join_code:string|null}[]>`SELECT id,name,join_code FROM zenox_classrooms WHERE owner_id=${actorId} ORDER BY created_at DESC`:[],
        role==='teacher'?tx.$queryRaw<{class_id:string;user_id:string;full_name:string;phone:string|null;approval_id:string|null}[]>`SELECT m.classroom_id AS class_id,u.id AS user_id,u."fullName" AS full_name,u.phone,
          (SELECT j.id FROM zenox_class_join_requests j WHERE j.classroom_id=m.classroom_id AND j.user_id=m.user_id AND j.status='approved' ORDER BY j.decided_at DESC,j.id DESC LIMIT 1) AS approval_id
          FROM zenox_class_members m JOIN zenox_classrooms c ON c.id=m.classroom_id JOIN users u ON u.id=m.user_id
          WHERE c.owner_id=${actorId} AND m.active=true ORDER BY u."fullName",u.id`:[],
        role==='teacher'?tx.exam.findMany({where:{authorId:actorId},orderBy:{createdAt:'desc'},select:{id:true,title:true,durationMinutes:true,totalQuestions:true,authorId:true,isPublic:true,createdAt:true,questionsJson:true,settingsJson:true}}):[],
        role==='teacher'?tx.$queryRaw`SELECT a.id,a.classroom_id AS class_id,c.name AS class_name,a.title,a.version,a.opens_at,a.closes_at,a.duration_minutes,a.attempt_limit,a.shuffle_questions,a.shuffle_options,cancel.cancelled_at,
          (SELECT count(*)::int FROM zenox_assignment_roster r WHERE r.assignment_id=a.id) AS assigned_count,
          (SELECT count(*)::int FROM zenox_assignment_revocations r WHERE r.assignment_id=a.id) AS revoked_count,
          (SELECT count(DISTINCT t.user_id)::int FROM zenox_assignment_attempts t WHERE t.assignment_id=a.id AND t.submitted_at IS NOT NULL) AS submitted_count
          FROM zenox_assignments a JOIN zenox_classrooms c ON c.id=a.classroom_id LEFT JOIN zenox_assignment_cancellations cancel ON cancel.assignment_id=a.id WHERE c.owner_id=${actorId} ORDER BY a.opens_at DESC`:[],
        role==='student'?tx.$queryRaw<{status:string;can_review:boolean;version:string;[key:string]:unknown}[]>`SELECT a.id,a.classroom_id AS class_id,c.name AS class_name,a.title,a.version,a.opens_at,a.closes_at,a.duration_minutes,a.attempt_limit,cancel.cancelled_at,
          rev.revoked_at,t.id AS attempt_id,t.attempt_no,t.submitted_at,
          (t.id IS NOT NULL AND (t.submitted_at IS NOT NULL OR now()>COALESCE(ext.deadline,t.deadline)) AND (a.attempt_limit IS NULL OR t.attempt_no<a.attempt_limit) AND cancel.assignment_id IS NULL AND rev.assignment_id IS NULL AND makeup.assignment_id IS NULL AND now()>=a.opens_at AND now()<a.closes_at) AS can_retake,COALESCE(ext.deadline,t.deadline) AS attempt_deadline,ext.minutes AS extended_minutes,makeup.opens_at AS makeup_opens_at,makeup.closes_at AS makeup_closes_at,
          CASE WHEN t.submitted_at IS NOT NULL THEN 'submitted'
            WHEN cancel.cancelled_at IS NOT NULL THEN 'cancelled'
            WHEN rev.revoked_at IS NOT NULL THEN 'revoked'
            WHEN t.id IS NOT NULL AND now()>COALESCE(ext.deadline,t.deadline) THEN 'expired'
            WHEN t.id IS NOT NULL THEN 'in_progress'
            WHEN now()<COALESCE(makeup.opens_at,a.opens_at) THEN 'not_open'
            WHEN now()>=COALESCE(makeup.closes_at,a.closes_at) THEN 'closed'
            ELSE 'available' END AS status,
          CASE WHEN a.result_policy='hidden' THEN NULL ELSE t.score END AS score,
          CASE WHEN a.result_policy='hidden' THEN NULL ELSE t.total_score END AS total_score,
          (a.result_policy='score_and_answers' AND t.submitted_at IS NOT NULL) AS can_review
          FROM zenox_assignment_roster r JOIN zenox_assignments a ON a.id=r.assignment_id
          JOIN zenox_classrooms c ON c.id=a.classroom_id
          LEFT JOIN LATERAL (SELECT * FROM zenox_assignment_attempts x WHERE x.assignment_id=a.id AND x.user_id=r.user_id ORDER BY x.attempt_no DESC LIMIT 1) t ON true
          LEFT JOIN zenox_attempt_extensions ext ON ext.attempt_id=t.id
          LEFT JOIN zenox_makeup_grants makeup ON makeup.assignment_id=r.assignment_id AND makeup.user_id=r.user_id
          LEFT JOIN zenox_assignment_cancellations cancel ON cancel.assignment_id=a.id
          LEFT JOIN zenox_assignment_revocations rev ON rev.assignment_id=r.assignment_id AND rev.user_id=r.user_id
          WHERE r.user_id=${actorId} ORDER BY a.opens_at DESC`:[],
        role==='teacher'?tx.$queryRaw`SELECT j.id,j.classroom_id AS class_id,u."fullName" AS full_name,j.created_at
          FROM zenox_class_join_requests j JOIN zenox_classrooms c ON c.id=j.classroom_id JOIN users u ON u.id=j.user_id
          WHERE c.owner_id=${actorId} AND j.status='pending' ORDER BY j.created_at,j.id`:[],
        role==='student'?tx.$queryRaw`SELECT j.id,c.name AS class_name,j.status,j.created_at,j.decided_at
          FROM zenox_class_join_requests j JOIN zenox_classrooms c ON c.id=j.classroom_id
          WHERE j.user_id=${actorId} ORDER BY j.created_at DESC,j.id DESC LIMIT 30`:[],
        role==='student'?tx.$queryRaw`SELECT m.classroom_id AS class_id,c.name AS class_name,u."fullName" AS teacher_name,
          (SELECT count(*)::int FROM zenox_class_members cm WHERE cm.classroom_id=c.id AND cm.active=true) AS member_count,
          (SELECT j.id FROM zenox_class_join_requests j WHERE j.classroom_id=m.classroom_id AND j.user_id=m.user_id AND j.status='approved' ORDER BY j.decided_at DESC,j.id DESC LIMIT 1) AS approval_id
          FROM zenox_class_members m JOIN zenox_classrooms c ON c.id=m.classroom_id JOIN users u ON u.id=c.owner_id
          WHERE m.user_id=${actorId} AND m.active=true ORDER BY c.name,c.id`:[],
        tx.$queryRaw<{now:Date}[]>`SELECT now() AS now`,
      ]);
      const classSummaries=classes.map(c=>({...c,rosterRevision:rosterRevision(c.id,members.filter(m=>m.class_id===c.id).map(m=>m.user_id))}));
      const examSummaries=exams.map(e=>{
        let editRevision:string|null=null;let eligibility:ReturnType<typeof classroomAssignmentContract>|{ok:false;code:'INVALID_EXAM'}={ok:false,code:'INVALID_EXAM'};
        try{editRevision=rowEditRevision(e);const questions:unknown=JSON.parse(e.questionsJson);
          if(validExamQuestionSet(questions))eligibility=classroomAssignmentContract(e.settingsJson,questions,validClassroomDuration(e.durationMinutes)?e.durationMinutes:45);
        }catch{}
        return {id:e.id,title:e.title,editRevision,durationMinutes:e.durationMinutes,totalQuestions:e.totalQuestions,eligibility};
      });
      // Only an eligible start/continue or permitted review needs the version.
      // Never expose the grading hash to a revoked, closed or not-yet-open learner.
      const assignedSummaries=assigned.map(({version,...row})=>['available','in_progress'].includes(row.status)||row.can_review||row.can_retake?{...row,version}:row);
      return {role,classes:classSummaries,members,exams:examSummaries,owned,assigned:assignedSummaries,joinRequests,myRequests,myMemberships,serverNow:clock[0].now.getTime()};
    },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }
  async review(studentId:string,assignmentId:string){
    return this.db.$transaction(async tx=>{
      await this.current(tx,studentId,'share','student');
      // The submitted attempt and its immutable snapshot are the only sources.
      // No read of the mutable source exam, another learner's answers, or an
      // unsubmitted assignment is permitted.
      const [row]=await tx.$queryRaw<{id:string;title:string;version:string;questions:unknown;answers:unknown;score:number;total_score:number;submitted_at:Date;attempt_id:string;shuffle_questions:boolean;shuffle_options:boolean}[]>`SELECT a.id,a.title,a.version,a.questions,t.answers,t.score,t.total_score,t.submitted_at,t.id AS attempt_id,a.shuffle_questions,a.shuffle_options
        FROM zenox_assignment_attempts t JOIN zenox_assignments a ON a.id=t.assignment_id
        WHERE a.id=${assignmentId} AND t.user_id=${studentId}
          AND t.submitted_at IS NOT NULL AND a.result_policy='score_and_answers' ORDER BY t.attempt_no DESC LIMIT 1`;
      if(!row)throw new Error('ASSIGNMENT_REVIEW_DENIED');
      const stored=readStoredAnswers(JSON.stringify(row.answers));
      if(stored.answersUnavailable||!validExamQuestionSet(row.questions)||!answersFitQuestions(row.questions,stored.answers))throw new Error('ASSIGNMENT_REVIEW_UNAVAILABLE');
      return {assignmentId:row.id,title:row.title,version:row.version,questions:classroomAttemptPaper(row.questions,row.attempt_id,row.shuffle_questions,row.shuffle_options,true),answers:stored.answers,
        score:row.score,totalScore:row.total_score,submittedAt:row.submitted_at};
    },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }
  async gradebook(ownerId:string,assignmentId:string){
    return this.db.$transaction(async tx=>{
      await this.current(tx,ownerId,'share','teacher');
      const found=await tx.$queryRaw<{id:string}[]>`SELECT a.id FROM zenox_assignments a JOIN zenox_classrooms c ON c.id=a.classroom_id WHERE a.id=${assignmentId} AND c.owner_id=${ownerId}`;
      if(!found.length)throw new Error('CLASS_ACCESS_DENIED');
      return tx.$queryRaw`SELECT r.user_id,u."fullName" AS full_name,t.id AS attempt_id,t.attempt_no,t.started_at,COALESCE(ext.deadline,t.deadline) AS deadline,t.submitted_at,t.score,t.total_score,ext.minutes AS extended_minutes,makeup.closes_at AS makeup_closes_at,rev.revoked_at,
        CASE WHEN t.submitted_at IS NOT NULL THEN 'submitted'
          WHEN cancel.cancelled_at IS NOT NULL THEN 'cancelled'
          WHEN rev.revoked_at IS NOT NULL THEN 'revoked'
          WHEN t.id IS NOT NULL AND now()>COALESCE(ext.deadline,t.deadline) THEN 'expired'
          WHEN t.id IS NOT NULL THEN 'in_progress'
          WHEN now()<COALESCE(makeup.opens_at,a.opens_at) THEN 'not_open'
          WHEN now()>=COALESCE(makeup.closes_at,a.closes_at) THEN 'closed'
          ELSE 'available' END AS status,
        ((t.submitted_at IS NULL OR ((a.attempt_limit IS NULL OR t.attempt_no<a.attempt_limit) AND makeup.assignment_id IS NULL)) AND rev.revoked_at IS NULL AND cancel.assignment_id IS NULL) AS can_revoke,
        (t.id IS NULL AND makeup.assignment_id IS NULL AND rev.revoked_at IS NULL AND cancel.assignment_id IS NULL AND now()>=a.closes_at AND now()<=a.closes_at+interval '7 days') AS can_makeup,
        (t.id IS NOT NULL AND t.submitted_at IS NULL AND ext.attempt_id IS NULL AND rev.revoked_at IS NULL AND cancel.assignment_id IS NULL AND now()<=a.closes_at+interval '7 days') AS can_extend
        FROM zenox_assignment_roster r JOIN zenox_assignments a ON a.id=r.assignment_id
        JOIN zenox_classrooms c ON c.id=a.classroom_id JOIN users u ON u.id=r.user_id
        LEFT JOIN LATERAL (SELECT * FROM zenox_assignment_attempts x WHERE x.assignment_id=r.assignment_id AND x.user_id=r.user_id ORDER BY x.attempt_no DESC LIMIT 1) t ON true
        LEFT JOIN zenox_attempt_extensions ext ON ext.attempt_id=t.id
        LEFT JOIN zenox_makeup_grants makeup ON makeup.assignment_id=r.assignment_id AND makeup.user_id=r.user_id
        LEFT JOIN zenox_assignment_cancellations cancel ON cancel.assignment_id=a.id
        LEFT JOIN zenox_assignment_revocations rev ON rev.assignment_id=r.assignment_id AND rev.user_id=r.user_id
        WHERE r.assignment_id=${assignmentId} AND c.owner_id=${ownerId} ORDER BY u."fullName",u.id`;
    },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }
  async history(actorId:string,assignmentId:string,studentId:string,before?:number){
    return this.db.$transaction(async tx=>{
      const role=await this.current(tx,actorId);
      if(!role)throw new Error('CLASSROOM_ROLE_REQUIRED');
      const [access]=await tx.$queryRaw<{owner:boolean;result_policy:string}[]>`SELECT c.owner_id=${actorId} AS owner,a.result_policy
        FROM zenox_assignments a JOIN zenox_classrooms c ON c.id=a.classroom_id JOIN zenox_assignment_roster r ON r.assignment_id=a.id
        WHERE a.id=${assignmentId} AND r.user_id=${studentId} AND ((${role}='teacher' AND c.owner_id=${actorId}) OR (${role}='student' AND r.user_id=${actorId}))`;
      if(!access)throw new Error('ASSIGNMENT_ACCESS_DENIED');
      const visible=access.owner||access.result_policy!=='hidden';
      const rows=await tx.$queryRaw<{id:string;attempt_no:number;started_at:Date;submitted_at:Date|null;score:number|null;total_score:number|null}[]>`
        SELECT id,attempt_no,started_at,submitted_at,CASE WHEN ${visible} THEN score END AS score,CASE WHEN ${visible} THEN total_score END AS total_score
        FROM zenox_assignment_attempts WHERE assignment_id=${assignmentId} AND user_id=${studentId}
          AND (${before??null}::integer IS NULL OR attempt_no<${before??null}) ORDER BY attempt_no DESC LIMIT 21`;
      return {rows:rows.slice(0,20),nextBefore:rows.length>20?rows[19].attempt_no:null};
    },{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
  }
  async requestJoin(studentId:string,joinCode:string){
    return this.db.$transaction(async tx=>{
      const [classroom]=await tx.$queryRaw<{id:string;owner_id:string}[]>`SELECT id,owner_id FROM zenox_classrooms WHERE join_code=${joinCode} FOR UPDATE`;
      // The code condition is rechecked after a concurrent row update. Old,
      // disabled, unknown, active-member and own-class codes do not enroll.
      if(!classroom||classroom.owner_id===studentId)return null;
      const classId=classroom.id;
      await this.current(tx,studentId,'update','student');
      const [student]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM users WHERE id=${studentId} FOR UPDATE`;
      if(!student)throw new Error('CLASS_ACCESS_DENIED');
      const [member]=await tx.$queryRaw<{active:boolean}[]>`SELECT active FROM zenox_class_members WHERE classroom_id=${classId} AND user_id=${studentId}`;
      if(member?.active)return null;
      const [pending]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM zenox_class_join_requests WHERE classroom_id=${classId} AND user_id=${studentId} AND status='pending'`;
      if(pending)return pending.id;
      const [limit]=await tx.$queryRaw<{count:number}[]>`SELECT count(*)::int FROM zenox_class_join_requests WHERE user_id=${studentId} AND created_at>now()-interval '1 day'`;
      if(limit.count>=10)throw new Error('CLASS_JOIN_LIMIT');
      const [queue]=await tx.$queryRaw<{count:number}[]>`SELECT count(*)::int FROM zenox_class_join_requests WHERE classroom_id=${classId} AND status='pending'`;
      if(queue.count>=200)throw new Error('CLASS_JOIN_LIMIT');
      const id=randomUUID();
      await tx.$executeRaw`INSERT INTO zenox_class_join_requests(id,classroom_id,user_id) VALUES(${id},${classId},${studentId})`;
      return id;
    });
  }
  async decideJoin(actorId:string,requestId:string,decision:'approved'|'rejected'|'withdrawn'){
    return this.db.$transaction(async tx=>{
      const [reference]=await tx.$queryRaw<{classroom_id:string}[]>`SELECT classroom_id FROM zenox_class_join_requests WHERE id=${requestId}`;
      if(!reference)throw new Error('CLASS_JOIN_DENIED');
      // Serialize approval, withdrawal, removal and frozen roster creation.
      const [classroom]=await tx.$queryRaw<{owner_id:string}[]>`SELECT owner_id FROM zenox_classrooms WHERE id=${reference.classroom_id} FOR UPDATE`;
      const [request]=await tx.$queryRaw<{user_id:string;status:string}[]>`SELECT user_id,status FROM zenox_class_join_requests WHERE id=${requestId} FOR UPDATE`;
      if(!request||!classroom||(decision==='withdrawn'?request.user_id!==actorId:classroom.owner_id!==actorId))throw new Error('CLASS_JOIN_DENIED');
      await this.current(tx,actorId,'share',decision==='withdrawn'?'student':'teacher');
      if(request.status===decision)return;
      if(request.status!=='pending')throw new Error('CLASS_JOIN_DECIDED');
      if(decision==='approved'){
        const [profile]=await tx.$queryRaw<{role:ClassroomRole}[]>`SELECT role FROM zenox_classroom_profiles WHERE user_id=${request.user_id}`;
        if(profile?.role!=='student')throw new Error('CLASSROOM_ROLE_DENIED');
        await tx.$executeRaw`INSERT INTO zenox_class_members(classroom_id,user_id) VALUES(${reference.classroom_id},${request.user_id}) ON CONFLICT(classroom_id,user_id) DO UPDATE SET active=true`;
      }
      await tx.$executeRaw`UPDATE zenox_class_join_requests SET status=${decision},decided_at=clock_timestamp(),decided_by=${actorId} WHERE id=${requestId}`;
    });
  }
  async createClass(ownerId:string,name:string,requestId?:string){
    return this.db.$transaction(async tx=>{
      await this.current(tx,ownerId,'share','teacher');
      // Reuse the existing class primary key for owner-scoped idempotency.
      // Never overwrite a previously confirmed classroom or rotate its code.
      const id=requestId?'class-'+createHash('sha256').update(JSON.stringify(['classroom-class-v1',ownerId,requestId.toLowerCase()])).digest('hex'):randomUUID(),joinCode=randomUUID();
      const inserted=await tx.$executeRaw`INSERT INTO zenox_classrooms (id,owner_id,name,join_code) VALUES (${id},${ownerId},${name},${joinCode}) ON CONFLICT (id) DO NOTHING`;
      if(!inserted){
        const [prior]=await tx.$queryRaw<{owner_id:string;name:string}[]>`SELECT owner_id,name FROM zenox_classrooms WHERE id=${id}`;
        if(!prior||prior.owner_id!==ownerId||prior.name!==name)throw new Error('CLASS_CREATION_REQUEST_CHANGED');
      }
      return id;
    });
  }
  async changeJoinCode(ownerId:string,classId:string,expectedCode:string|null,enable:boolean){
    return this.db.$transaction(async tx=>{
      const [classroom]=await tx.$queryRaw<{join_code:string|null}[]>`SELECT join_code FROM zenox_classrooms WHERE id=${classId} AND owner_id=${ownerId} FOR UPDATE`;
      if(!classroom)throw new Error('CLASS_ACCESS_DENIED');
      await this.current(tx,ownerId,'share','teacher');
      if(classroom.join_code!==expectedCode)throw new Error('CLASS_JOIN_CODE_CHANGED');
      const joinCode=enable?randomUUID():null;
      await tx.$executeRaw`UPDATE zenox_classrooms SET join_code=${joinCode} WHERE id=${classId}`;
      return joinCode;
    });
  }
  async enroll(ownerId:string,classId:string,studentId:string){
    // Internal prototype helper also takes the class lock used by consent and assignment.
    await this.db.$transaction(async tx=>{
      const [c]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM zenox_classrooms WHERE id=${classId} AND owner_id=${ownerId} FOR UPDATE`;
      if(!c)throw new Error('CLASS_ACCESS_DENIED');
      await this.current(tx,ownerId,'share','teacher');
      const [profile]=await tx.$queryRaw<{role:ClassroomRole}[]>`SELECT role FROM zenox_classroom_profiles WHERE user_id=${studentId}`;
      if(profile?.role!=='student')throw new Error('CLASSROOM_ROLE_DENIED');
      await tx.$executeRaw`INSERT INTO zenox_class_members (classroom_id,user_id) VALUES(${classId},${studentId})
        ON CONFLICT (classroom_id,user_id) DO UPDATE SET active=true`;
    });
  }
  async removeMember(ownerId:string,classId:string,studentId:string,expectedApprovalId?:string|null){
    return this.db.$transaction(async tx=>{
      const [classroom]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM zenox_classrooms WHERE id=${classId} AND owner_id=${ownerId} FOR UPDATE`;
      if(!classroom)throw new Error('CLASS_ACCESS_DENIED');
      await this.current(tx,ownerId,'share','teacher');
      const [member]=await tx.$queryRaw<{active:boolean;approval_id:string|null}[]>`SELECT m.active,
        (SELECT j.id FROM zenox_class_join_requests j WHERE j.classroom_id=m.classroom_id AND j.user_id=m.user_id AND j.status='approved' ORDER BY j.decided_at DESC,j.id DESC LIMIT 1) AS approval_id
        FROM zenox_class_members m WHERE m.classroom_id=${classId} AND m.user_id=${studentId}`;
      if(!member)throw new Error('CLASS_ACCESS_DENIED');
      if(expectedApprovalId!==undefined&&member.approval_id!==expectedApprovalId)throw new Error('CLASS_MEMBERSHIP_CHANGED');
      if(member.active)await tx.$executeRaw`UPDATE zenox_class_members SET active=false WHERE classroom_id=${classId} AND user_id=${studentId}`;
    });
  }
  async leaveClass(studentId:string,classId:string,expectedApprovalId:string|null){
    return this.db.$transaction(async tx=>{
      // Same parent lock as approval, removal and assignment creation.
      const [classroom]=await tx.$queryRaw<{id:string}[]>`SELECT c.id FROM zenox_classrooms c WHERE c.id=${classId}
        AND EXISTS(SELECT 1 FROM zenox_class_members m WHERE m.classroom_id=c.id AND m.user_id=${studentId}) FOR UPDATE OF c`;
      if(!classroom)throw new Error('CLASS_ACCESS_DENIED');
      await this.current(tx,studentId,'share','student');
      const [member]=await tx.$queryRaw<{active:boolean;approval_id:string|null}[]>`SELECT m.active,
        (SELECT j.id FROM zenox_class_join_requests j WHERE j.classroom_id=m.classroom_id AND j.user_id=m.user_id AND j.status='approved' ORDER BY j.decided_at DESC,j.id DESC LIMIT 1) AS approval_id
        FROM zenox_class_members m WHERE m.classroom_id=${classId} AND m.user_id=${studentId}`;
      if(!member)throw new Error('CLASS_ACCESS_DENIED');
      // A retry is safe for the same approval but cannot undo a later rejoin.
      if(member.approval_id!==expectedApprovalId)throw new Error('CLASS_MEMBERSHIP_CHANGED');
      if(member.active)await tx.$executeRaw`UPDATE zenox_class_members SET active=false WHERE classroom_id=${classId} AND user_id=${studentId}`;
    });
  }
  async assign(ownerId:string,classId:string,examId:string,opens:Date,closes:Date,requestId?:string,confirmation?:{sourceRevision:string;rosterRevision:string},recoverOnly=false,requestedAttemptLimit?:AttemptLimit,requestedDuration?:number) {
    const attemptLimit=attemptLimitOrDefault(requestedAttemptLimit);
    // Existing ID column supplies durable idempotency without a schema change.
    // The key is scoped to the authenticated owner, not supplied as a raw row ID.
    const id=requestId?'assignment-'+createHash('sha256').update(JSON.stringify(['classroom-assignment-v1',ownerId,requestId.toLowerCase()])).digest('hex'):randomUUID();
    return this.db.$transaction(async tx=>{
      const classes=await tx.$queryRaw<{id:string}[]>`SELECT id FROM zenox_classrooms WHERE id=${classId} AND owner_id=${ownerId} FOR UPDATE`;
      if(!classes.length)throw new Error('CLASS_ACCESS_DENIED');
      const confirmPrior=async()=>{
        if(!requestId)return false;
        const [prior]=await tx.$queryRaw<{owner_id:string;classroom_id:string;exam_id:string;opens_at:Date;closes_at:Date;attempt_limit:AttemptLimit;duration_minutes:number}[]>`
          SELECT c.owner_id,a.classroom_id,a.exam_id,a.opens_at,a.closes_at,a.attempt_limit,a.duration_minutes FROM zenox_assignments a JOIN zenox_classrooms c ON c.id=a.classroom_id WHERE a.id=${id}`;
        if(!prior)return false;
        if(prior.owner_id!==ownerId||prior.classroom_id!==classId||prior.exam_id!==examId||
          prior.opens_at.getTime()!==opens.getTime()||prior.closes_at.getTime()!==closes.getTime()||prior.attempt_limit!==attemptLimit||(requestedDuration!==undefined&&prior.duration_minutes!==requestedDuration))throw new Error('ASSIGNMENT_REQUEST_CHANGED');
        return true;
      };
      // A retry must return the original sealed paper/roster even if the source
      // has since been edited or students subsequently joined/left the class.
      if(await confirmPrior()){await this.current(tx,ownerId,'share','teacher');return id;}
      if(recoverOnly)throw new Error('ASSIGNMENT_CONFIRMATION_REQUIRED');
      const rows=await tx.$queryRaw<{id:string;title:string;durationMinutes:number;totalQuestions:number;authorId:string;isPublic:boolean;createdAt:Date;questionsJson:string;settingsJson:string}[]>`SELECT id,title,"durationMinutes","totalQuestions","authorId","isPublic","createdAt","questionsJson","settingsJson" FROM exams WHERE id=${examId} AND "authorId"=${ownerId} FOR SHARE`;
      const paper=rows[0];if(!paper)throw new Error('EXAM_ACCESS_DENIED');
      await this.current(tx,ownerId,'share','teacher');
      if(confirmation){
        let current:string;try{current=rowEditRevision(paper);}catch{throw new Error('INVALID_EXAM');}
        if(current!==confirmation.sourceRevision)throw new Error('ASSIGNMENT_SOURCE_CHANGED');
      }
      const active=await tx.$queryRaw<{user_id:string}[]>`SELECT user_id FROM zenox_class_members WHERE classroom_id=${classId} AND active=true ORDER BY user_id`;
      const roster=active.map(m=>m.user_id);
      if(confirmation&&rosterRevision(classId,roster)!==confirmation.rosterRevision)throw new Error('ASSIGNMENT_ROSTER_CHANGED');
      if(!roster.length)throw new Error('EMPTY_ASSIGNMENT_ROSTER');
      let questions:unknown;
      try{questions=JSON.parse(paper.questionsJson);}catch{throw new Error('INVALID_EXAM');}
      if(!validExamQuestionSet(questions))throw new Error('INVALID_EXAM');
      const duration=requestedDuration??paper.durationMinutes;
      const contract=classroomAssignmentContract(paper.settingsJson,questions,duration);
      if(!contract.ok)throw new Error(contract.code);
      const policy=contract.policy;
      const version=examVersion({id:paper.id,questions});
      const inserted=await tx.$executeRaw`INSERT INTO zenox_assignments (id,classroom_id,exam_id,title,version,questions,result_policy,duration_minutes,opens_at,closes_at,attempt_limit,shuffle_questions,shuffle_options)
        VALUES (${id},${classId},${paper.id},${paper.title},${version},${JSON.stringify(questions)}::jsonb,${policy},${duration},${opens},${closes},${attemptLimit},${contract.shuffleQuestions},${contract.shuffleOptions}) ON CONFLICT (id) DO NOTHING`;
      if(!inserted){
        // Different classes can race on the same owner-scoped key. The
        // unique primary key serializes insertion; re-check the winner.
        if(await confirmPrior())return id;
        throw new Error('ASSIGNMENT_REQUEST_CHANGED');
      }
      // Seal the very roster that passed the precondition, never re-read a changing list.
      await tx.$executeRaw`INSERT INTO zenox_assignment_roster (assignment_id,user_id)
        SELECT ${id},user_id FROM unnest(ARRAY[${Prisma.join(roster)}]::text[]) AS confirmed(user_id)`;
      await tx.$executeRaw`INSERT INTO zenox_assignment_roster_seals(assignment_id) VALUES(${id})`;
      return id;
    });
  }
  async cancel(ownerId:string,assignmentId:string){
    return this.db.$transaction(async tx=>{
      // All lifecycle writers lock the immutable parent row first. Readers of
      // attempts take a shared parent lock; no grading can race past cancellation.
      const [assignment]=await tx.$queryRaw<{id:string}[]>`SELECT a.id FROM zenox_assignments a JOIN zenox_classrooms c ON c.id=a.classroom_id
        WHERE a.id=${assignmentId} AND c.owner_id=${ownerId} FOR UPDATE OF a`;
      if(!assignment)throw new Error('CLASS_ACCESS_DENIED');
      await this.current(tx,ownerId,'share','teacher');
      await tx.$executeRaw`INSERT INTO zenox_assignment_cancellations (assignment_id,actor_id)
        VALUES (${assignmentId},${ownerId}) ON CONFLICT (assignment_id) DO NOTHING`;
    });
  }
  async revokeStudent(ownerId:string,assignmentId:string,studentId:string){
    return this.db.$transaction(async tx=>{
      // Serialize all access changes with start/submit using the same parent lock.
      const [assignment]=await tx.$queryRaw<{id:string;attempt_limit:AttemptLimit}[]>`SELECT a.id,a.attempt_limit FROM zenox_assignments a JOIN zenox_classrooms c ON c.id=a.classroom_id
        WHERE a.id=${assignmentId} AND c.owner_id=${ownerId} FOR UPDATE OF a`;
      if(!assignment)throw new Error('CLASS_ACCESS_DENIED');
      await this.current(tx,ownerId,'share','teacher');
      const [member]=await tx.$queryRaw<{user_id:string}[]>`SELECT user_id FROM zenox_assignment_roster WHERE assignment_id=${assignmentId} AND user_id=${studentId}`;
      if(!member)throw new Error('ASSIGNMENT_ACCESS_DENIED');
      const [existing]=await tx.$queryRaw<{revoked_at:Date}[]>`SELECT revoked_at FROM zenox_assignment_revocations WHERE assignment_id=${assignmentId} AND user_id=${studentId}`;
      if(existing)return existing.revoked_at;
      const [cancelled]=await tx.$queryRaw<{assignment_id:string}[]>`SELECT assignment_id FROM zenox_assignment_cancellations WHERE assignment_id=${assignmentId}`;
      if(cancelled)throw new Error('ASSIGNMENT_CANCELLED');
      const [attempt]=await tx.$queryRaw<Attempt[]>`SELECT * FROM zenox_assignment_attempts WHERE assignment_id=${assignmentId} AND user_id=${studentId} ORDER BY attempt_no DESC LIMIT 1 FOR UPDATE`;
      if(attempt?.submitted_at){
        const [makeup]=await tx.$queryRaw<{assignment_id:string}[]>`SELECT assignment_id FROM zenox_makeup_grants WHERE assignment_id=${assignmentId} AND user_id=${studentId}`;
        if(makeup||!hasAnotherAttempt(assignment.attempt_limit,attempt.attempt_no))throw new Error('ATTEMPT_ALREADY_SUBMITTED');
      }
      const [record]=await tx.$queryRaw<{revoked_at:Date}[]>`INSERT INTO zenox_assignment_revocations(assignment_id,user_id,actor_id)
        VALUES(${assignmentId},${studentId},${ownerId}) RETURNING revoked_at`;
      return record.revoked_at;
    });
  }
  async grantMakeup(ownerId:string,assignmentId:string,studentId:string,minutes:number){
    if(!Number.isInteger(minutes)||minutes<5||minutes>120)throw new Error('INVALID_EXTENSION');
    return this.db.$transaction(async tx=>{
      const [assignment]=await tx.$queryRaw<Assignment[]>`SELECT a.* FROM zenox_assignments a JOIN zenox_classrooms c ON c.id=a.classroom_id
        WHERE a.id=${assignmentId} AND c.owner_id=${ownerId} FOR UPDATE OF a`;
      if(!assignment)throw new Error('CLASS_ACCESS_DENIED');
      await this.current(tx,ownerId,'share','teacher');
      const [member]=await tx.$queryRaw<{user_id:string}[]>`SELECT user_id FROM zenox_assignment_roster WHERE assignment_id=${assignmentId} AND user_id=${studentId}`;
      if(!member)throw new Error('ASSIGNMENT_ACCESS_DENIED');
      const [revoked]=await tx.$queryRaw<{revoked_at:Date}[]>`SELECT revoked_at FROM zenox_assignment_revocations WHERE assignment_id=${assignmentId} AND user_id=${studentId}`;
      if(revoked)throw new Error('ASSIGNMENT_REVOKED');
      const [existing]=await tx.$queryRaw<{minutes:number;closes_at:Date}[]>`SELECT minutes,closes_at FROM zenox_makeup_grants WHERE assignment_id=${assignmentId} AND user_id=${studentId}`;
      if(existing){if(existing.minutes!==minutes)throw new Error('MAKEUP_ALREADY_GRANTED');return existing.closes_at;}
      const [cancelled]=await tx.$queryRaw<{assignment_id:string}[]>`SELECT assignment_id FROM zenox_assignment_cancellations WHERE assignment_id=${assignmentId}`;
      if(cancelled)throw new Error('ASSIGNMENT_CANCELLED');
      const [attempt]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM zenox_assignment_attempts WHERE assignment_id=${assignmentId} AND user_id=${studentId}`;
      if(attempt)throw new Error('MAKEUP_ATTEMPT_EXISTS');
      const [{now}]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;
      if(now<assignment.closes_at||now.getTime()>assignment.closes_at.getTime()+7*86400000)throw new Error('MAKEUP_WINDOW_INVALID');
      const close=new Date(now.getTime()+minutes*60000);
      await tx.$executeRaw`INSERT INTO zenox_makeup_grants(assignment_id,user_id,actor_id,minutes,opens_at,closes_at)
        VALUES(${assignmentId},${studentId},${ownerId},${minutes},${now},${close})`;
      return close;
    });
  }
  async extend(ownerId:string,assignmentId:string,attemptId:string,minutes:number){
    if(!Number.isInteger(minutes)||minutes<5||minutes>120)throw new Error('INVALID_EXTENSION');
    return this.db.$transaction(async tx=>{
      const [assignment]=await tx.$queryRaw<Assignment[]>`SELECT a.* FROM zenox_assignments a JOIN zenox_classrooms c ON c.id=a.classroom_id
        WHERE a.id=${assignmentId} AND c.owner_id=${ownerId} FOR UPDATE OF a`;
      if(!assignment)throw new Error('CLASS_ACCESS_DENIED');
      await this.current(tx,ownerId,'share','teacher');
      const [attempt]=await tx.$queryRaw<Attempt[]>`SELECT * FROM zenox_assignment_attempts WHERE id=${attemptId} AND assignment_id=${assignmentId} FOR UPDATE`;
      if(!attempt)throw new Error('ASSIGNMENT_ACCESS_DENIED');
      const [revoked]=await tx.$queryRaw<{revoked_at:Date}[]>`SELECT revoked_at FROM zenox_assignment_revocations WHERE assignment_id=${assignmentId} AND user_id=${attempt.user_id}`;
      if(revoked)throw new Error('ASSIGNMENT_REVOKED');
      const [existing]=await tx.$queryRaw<{minutes:number;deadline:Date}[]>`SELECT minutes,deadline FROM zenox_attempt_extensions WHERE attempt_id=${attemptId}`;
      // Identical request retries return the original grant, including a lost response after submission.
      if(existing){if(existing.minutes!==minutes)throw new Error('EXTENSION_ALREADY_GRANTED');return existing.deadline;}
      const [cancelled]=await tx.$queryRaw<{assignment_id:string}[]>`SELECT assignment_id FROM zenox_assignment_cancellations WHERE assignment_id=${assignmentId}`;
      if(cancelled)throw new Error('ASSIGNMENT_CANCELLED');
      if(attempt.submitted_at)throw new Error('ATTEMPT_ALREADY_SUBMITTED');
      const [newerAttempt]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM zenox_assignment_attempts WHERE assignment_id=${assignmentId} AND user_id=${attempt.user_id} AND attempt_no>${attempt.attempt_no} LIMIT 1`;
      if(newerAttempt)throw new Error('RETAKE_STALE');
      const [{now}]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;
      if(now.getTime()>assignment.closes_at.getTime()+7*86400000)throw new Error('EXTENSION_WINDOW_CLOSED');
      const deadline=new Date(Math.max(now.getTime(),attempt.deadline.getTime())+minutes*60000);
      await tx.$executeRaw`INSERT INTO zenox_attempt_extensions(attempt_id,actor_id,minutes,granted_at,original_deadline,deadline)
        VALUES (${attemptId},${ownerId},${minutes},${now},${attempt.deadline},${deadline})`;
      return deadline;
    });
  }
  async start(studentId:string,assignmentId:string,retakeFrom?:string){
    return this.db.$transaction(async tx=>{
      const [assignment]=await tx.$queryRaw<Assignment[]>`SELECT a.* FROM zenox_assignments a JOIN zenox_assignment_roster r ON a.id=r.assignment_id
        WHERE a.id=${assignmentId} AND r.user_id=${studentId} FOR UPDATE OF a`;
      if(!assignment)throw new Error('ASSIGNMENT_ACCESS_DENIED');
      await this.current(tx,studentId,'share','student');
      const [cancelled]=await tx.$queryRaw<{assignment_id:string}[]>`SELECT assignment_id FROM zenox_assignment_cancellations WHERE assignment_id=${assignmentId}`;
      if(cancelled)throw new Error('ASSIGNMENT_CANCELLED');
      const [revoked]=await tx.$queryRaw<{revoked_at:Date}[]>`SELECT revoked_at FROM zenox_assignment_revocations WHERE assignment_id=${assignmentId} AND user_id=${studentId}`;
      if(revoked)throw new Error('ASSIGNMENT_REVOKED');
      const [latest]=await tx.$queryRaw<Attempt[]>`SELECT * FROM zenox_assignment_attempts WHERE assignment_id=${assignmentId} AND user_id=${studentId} ORDER BY attempt_no DESC LIMIT 1`;
      let attempt:Attempt|undefined=latest;
      let attemptNo=1;
      if(retakeFrom){
        const [prior]=await tx.$queryRaw<Attempt[]>`SELECT * FROM zenox_assignment_attempts WHERE assignment_id=${assignmentId} AND user_id=${studentId} AND id=${retakeFrom}`;
        if(!prior)throw new Error('RETAKE_DENIED');
        // Replaying a lost acknowledgement returns the same successor.
        if(latest&&latest.attempt_no>prior.attempt_no){
          if(latest.attempt_no!==prior.attempt_no+1)throw new Error('RETAKE_STALE');
          attempt=latest;
        }else{
          const [{now:retakeNow}]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;
          const [priorExtension]=await tx.$queryRaw<{deadline:Date}[]>`SELECT deadline FROM zenox_attempt_extensions WHERE attempt_id=${prior.id}`;
          if(!prior.submitted_at&&retakeNow<=(priorExtension?.deadline??prior.deadline))throw new Error('RETAKE_DENIED');
          if(!hasAnotherAttempt(assignment.attempt_limit,prior.attempt_no))throw new Error('ATTEMPT_LIMIT_REACHED');
          const [makeup]=await tx.$queryRaw<{assignment_id:string}[]>`SELECT assignment_id FROM zenox_makeup_grants WHERE assignment_id=${assignmentId} AND user_id=${studentId}`;
          if(makeup)throw new Error('RETAKE_DENIED');
          attemptNo=prior.attempt_no+1;
          attempt=undefined;
        }
      }
      if(!attempt){
        const id=randomUUID();
        const [{now:openedAt}]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;
        [attempt]=await tx.$queryRaw<Attempt[]>`INSERT INTO zenox_assignment_attempts (id,assignment_id,user_id,started_at,deadline,attempt_no)
          SELECT ${id},a.id,${studentId},${openedAt},LEAST(COALESCE(m.closes_at,a.closes_at),${openedAt}::timestamptz+a.duration_minutes * interval '1 minute'),${attemptNo}
          FROM zenox_assignments a LEFT JOIN zenox_makeup_grants m ON m.assignment_id=a.id AND m.user_id=${studentId}
          WHERE a.id=${assignmentId} AND ${openedAt}::timestamptz>=COALESCE(m.opens_at,a.opens_at) AND ${openedAt}::timestamptz<COALESCE(m.closes_at,a.closes_at)
          RETURNING *`;
      }
      if(!attempt)throw new Error('ASSIGNMENT_CLOSED');
      const [{now}]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;
      const [extension]=await tx.$queryRaw<{deadline:Date}[]>`SELECT deadline FROM zenox_attempt_extensions WHERE attempt_id=${attempt.id}`;
      const deadline=extension?.deadline??attempt.deadline;
      if(!attempt.submitted_at&&now>deadline)throw new Error('ASSIGNMENT_EXPIRED');
      const questions=attempt.submitted_at?[]:classroomAttemptPaper(assignment.questions,attempt.id,assignment.shuffle_questions,assignment.shuffle_options);
      return {id:attempt.id,actorId:studentId,assignmentId:assignment.id,deadline,serverNow:now.getTime(),version:assignment.version,submitted:!!attempt.submitted_at,questions,...retakeFrom?{retakeFrom}:{}};
    });
  }
  async submit(studentId:string,attemptId:string,answers:Record<number,StudentAnswerValue>){
    return this.db.$transaction(async tx=>{
      const [reference]=await tx.$queryRaw<{assignment_id:string}[]>`SELECT assignment_id FROM zenox_assignment_attempts WHERE id=${attemptId} AND user_id=${studentId}`;
      if(!reference)throw new Error('ASSIGNMENT_ACCESS_DENIED');
      const [assignment]=await tx.$queryRaw<Assignment[]>`SELECT * FROM zenox_assignments WHERE id=${reference.assignment_id} FOR SHARE`;
      const [attempt]=await tx.$queryRaw<Attempt[]>`SELECT * FROM zenox_assignment_attempts WHERE id=${attemptId} AND user_id=${studentId} FOR UPDATE`;
      if(!attempt)throw new Error('ASSIGNMENT_ACCESS_DENIED');
      await this.current(tx,studentId,'share','student');
      const visible=(score:number|null,totalScore:number|null,alreadySubmitted:boolean)=>({...(assignment.result_policy==='hidden'?{score:null,totalScore:null}:{score,totalScore}),alreadySubmitted,receipt:{actorId:studentId,assignmentId:assignment.id,version:assignment.version,attemptId:attempt.id}});
      if(attempt.submitted_at)return visible(attempt.score,attempt.total_score,true);
      const [cancelled]=await tx.$queryRaw<{assignment_id:string}[]>`SELECT assignment_id FROM zenox_assignment_cancellations WHERE assignment_id=${assignment.id}`;
      if(cancelled)throw new Error('ASSIGNMENT_CANCELLED');
      const [revoked]=await tx.$queryRaw<{revoked_at:Date}[]>`SELECT revoked_at FROM zenox_assignment_revocations WHERE assignment_id=${assignment.id} AND user_id=${studentId}`;
      if(revoked)throw new Error('ASSIGNMENT_REVOKED');
      const [{now}]=await tx.$queryRaw<{now:Date}[]>`SELECT clock_timestamp() AS now`;
      const [extension]=await tx.$queryRaw<{deadline:Date}[]>`SELECT deadline FROM zenox_attempt_extensions WHERE attempt_id=${attemptId}`;
      if(now>(extension?.deadline??attempt.deadline))throw new Error('ASSIGNMENT_EXPIRED');
      const exam:Exam={id:assignment.exam_id,title:assignment.title,durationMinutes:assignment.duration_minutes,totalQuestions:assignment.questions.length,questions:assignment.questions,createdAt:assignment.opens_at.toISOString()};
      if(!answersFitQuestions(assignment.questions,answers))throw new Error('INVALID_ASSIGNMENT_ANSWERS');
      const {score,totalScore}=calculateSubmissionScore(exam,answers);
      await tx.$executeRaw`UPDATE zenox_assignment_attempts SET submitted_at=${now},answers=${JSON.stringify(answers)}::jsonb,score=${score},total_score=${totalScore} WHERE id=${attempt.id}`;
      return visible(score,totalScore,false);
    });
  }
}
