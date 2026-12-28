import {NextRequest,NextResponse} from 'next/server';
import {getAuthUser} from '@/server/authService';
import {authErrorResponse} from '@/server/authErrors';
import {editorIdentityConflict} from '@/server/examEditorIdentity';
import {readClassroomRole} from '@/classroom/role';
import {withExamRead} from '@/server/examReadSnapshot';
import {periodOf} from '@/utils/examSchedule';
import {visibleSettings} from '@/server/examPin';
import type {ExamSettings} from '@/types/exam';

export const dynamic='force-dynamic';
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
type Metrics={weekly:number;avg_score:number|null;active:number;due_count:number;submitted_count:number;pending:number};
type ClassSummary={id:string;name:string;students:number;assignments:number;pending:number};
export async function GET(request:NextRequest){
  try{
    const identity=await getAuthUser(request,{rejectInvalid:true});
    if(!identity)return reply({success:false,error:'Vui lòng đăng nhập.'},401);
    return await withExamRead(identity,async(tx,actor)=>{
      if(!actor)return reply({success:false},401);
      if(await readClassroomRole(tx,actor.userId)!=='teacher')return reply({success:false,error:'Vui lòng chọn vai trò giáo viên.'},403);
      const conflict=editorIdentityConflict(request,actor.userId);if(conflict)return conflict;
      const id=actor.userId,now=Date.now();
      const [exams,metrics,classes]=await Promise.all([
        tx.exam.findMany({where:{authorId:id},select:{id:true,title:true,settingsJson:true,isPublic:true,durationMinutes:true,createdAt:true,_count:{select:{submissions:true}}},orderBy:{createdAt:'desc'}}),
        tx.$queryRaw<Metrics[]>`WITH own_classes AS (
          SELECT c.id FROM zenox_classrooms c JOIN zenox_classroom_profiles p ON p.user_id=c.owner_id AND p.role='teacher' WHERE c.owner_id=${id}
        ), own_assignments AS (SELECT a.* FROM zenox_assignments a JOIN own_classes c ON c.id=a.classroom_id), assignments AS (SELECT a.* FROM own_assignments a LEFT JOIN zenox_assignment_cancellations k ON k.assignment_id=a.id WHERE k.assignment_id IS NULL),
        recent AS (
          SELECT s.score,s."totalScore" AS total FROM submissions s JOIN exams e ON e.id=s."examId" WHERE e."authorId"=${id} AND s."submittedAt">=now()-interval '7 days'
          UNION ALL
          SELECT t.score,t.total_score FROM zenox_assignment_attempts t JOIN own_assignments a ON a.id=t.assignment_id WHERE t.submitted_at>=now()-interval '7 days'
        ), current_roster AS (
          SELECT r.assignment_id,r.user_id FROM zenox_assignment_roster r JOIN assignments a ON a.id=r.assignment_id LEFT JOIN zenox_assignment_revocations v ON v.assignment_id=r.assignment_id AND v.user_id=r.user_id WHERE v.assignment_id IS NULL AND now()>=a.opens_at AND now()<a.closes_at
        )
        SELECT (SELECT count(*)::int FROM recent) weekly,(SELECT avg(score*10.0/NULLIF(total,0))::float8 FROM recent WHERE total>0) avg_score,
          (SELECT count(*)::int FROM zenox_assignment_attempts t JOIN assignments a ON a.id=t.assignment_id LEFT JOIN zenox_attempt_extensions e ON e.attempt_id=t.id LEFT JOIN zenox_assignment_revocations v ON v.assignment_id=t.assignment_id AND v.user_id=t.user_id WHERE t.submitted_at IS NULL AND COALESCE(e.deadline,t.deadline)>now() AND v.assignment_id IS NULL) active,
          (SELECT count(*)::int FROM current_roster) due_count,
          (SELECT count(*)::int FROM current_roster r WHERE EXISTS(SELECT 1 FROM zenox_assignment_attempts t WHERE t.assignment_id=r.assignment_id AND t.user_id=r.user_id AND t.submitted_at IS NOT NULL)) submitted_count,
          (SELECT count(*)::int FROM zenox_class_join_requests j JOIN own_classes c ON c.id=j.classroom_id WHERE j.status='pending') pending`,
        tx.$queryRaw<ClassSummary[]>`SELECT c.id,c.name,
          (SELECT count(*)::int FROM zenox_class_members m WHERE m.classroom_id=c.id AND m.active) students,
          (SELECT count(*)::int FROM zenox_assignments a WHERE a.classroom_id=c.id) assignments,
          (SELECT count(*)::int FROM zenox_class_join_requests j WHERE j.classroom_id=c.id AND j.status='pending') pending
          FROM zenox_classrooms c JOIN zenox_classroom_profiles p ON p.user_id=c.owner_id AND p.role='teacher'
          WHERE c.owner_id=${id} ORDER BY c.created_at DESC LIMIT 30`
      ]);
      const items=exams.map(e=>{
        const settings=visibleSettings(JSON.parse(e.settingsJson||'{}')) as ExamSettings;
        return {id:e.id,title:e.title,isPublic:e.isPublic,duration:e.durationMinutes,submissions:e._count.submissions,startTime:settings.startTime??null,endTime:settings.endTime??null,period:periodOf(settings,now)};
      });
      const scheduled=items.filter(e=>e.isPublic&&e.period!=='ended'&&(e.startTime||e.endTime)).sort((a,b)=>Date.parse(a.startTime??a.endTime??'')-Date.parse(b.startTime??b.endTime??'')).slice(0,8);
      return reply({success:true,actorId:id,fullName:actor.fullName,serverNow:now,metrics:{...metrics[0],examCount:items.length,openCount:items.filter(e=>e.isPublic&&e.period==='open').length,allSubmissions:items.reduce((n,e)=>n+e.submissions,0)},scheduled,recent:items.slice(0,6),classes});
    });
  }catch(error){return authErrorResponse(error)??reply({success:false,error:'Không tải được tổng quan giáo viên. Hãy thử lại.'},503);}
}
