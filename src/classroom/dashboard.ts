import {classroomAssignmentKind,type AttemptLimit} from './attemptPolicy';
type ClassIdentity={id:string;name:string};
type ClassScoped={class_id:string};
type ClassNamed=ClassScoped&{class_name:string};
type AssignmentSummary=ClassScoped&{submitted_count?:number};
export function classroomAssignments<T extends ClassScoped>(classId:string,assignments:readonly T[]):T[]{
  return classId?assignments.filter(a=>a.class_id===classId):[...assignments];
}
export function classroomOptions(memberships:readonly ClassNamed[],assignments:readonly ClassNamed[]):ClassIdentity[]{
  const names=new Map<string,string>();
  for(const row of [...assignments,...memberships])names.set(row.class_id,row.class_name);
  return [...names].map(([id,name])=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name,'vi')||a.id.localeCompare(b.id));
}
export function classroomDashboard(classId:string,data:{
  classes:readonly ClassIdentity[];members:readonly ClassScoped[];joinRequests:readonly ClassScoped[];owned:readonly AssignmentSummary[];
}){
  const selected=data.classes.find(c=>c.id===classId);
  if(!selected)return null;
  const assignments=classroomAssignments(classId,data.owned);
  return {...selected,members:data.members.filter(m=>m.class_id===classId).length,pending:data.joinRequests.filter(r=>r.class_id===classId).length,
    assignments:assignments.length,submissions:assignments.reduce((sum,a)=>sum+(a.submitted_count??0),0)};
}

export type StudentAssignmentGroup='todo'|'upcoming'|'done'|'closed';
export function studentAssignmentGroup(a:{status?:string;submitted_at?:string|null;can_retake?:boolean;attempt_limit?:AttemptLimit}):StudentAssignmentGroup{
  // Completed practice remains in the learning queue while another attempt is allowed.
  if(classroomAssignmentKind(a.attempt_limit)==='practice'&&a.can_retake)return 'todo';
  if(a.submitted_at||a.status==='submitted')return 'done';
  if(a.status==='not_open')return 'upcoming';
  if(a.status==='available'||a.status==='in_progress'||(a.status==='expired'&&a.can_retake))return 'todo';
  return 'closed';
}

/** Search human-readable labels without changing their source representation. */
const foldClassroomText=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('vi').replace(/đ/g,'d');
export function matchesClassroomText(query:string,...values:string[]):boolean{
  const words=foldClassroomText(query.trim()).split(/\s+/).filter(Boolean);
  const haystack=foldClassroomText(values.join(' '));
  return words.every(word=>haystack.includes(word));
}
export type ClassroomGradeFilter='all'|'submitted'|'pending';
export type ClassroomGradeSort='name'|'score';
type GradeSummaryRow={full_name:string;status:string;submitted_at:string|null;score:number|null;total_score:number|null};
function gradeOnTen(row:GradeSummaryRow):number|null{
  if(row.status!=='submitted'||!row.submitted_at||typeof row.score!=='number'||typeof row.total_score!=='number'||!Number.isFinite(row.score)||!Number.isFinite(row.total_score)||row.total_score<=0||row.score<0||row.score>row.total_score)return null;
  return 10*row.score/row.total_score;
}
export function classroomGradeSummary(rows:readonly GradeSummaryRow[]){
  const confirmed=rows.map(gradeOnTen).filter((grade):grade is number=>grade!==null);
  return {total:rows.length,submitted:rows.filter(row=>row.status==='submitted'&&!!row.submitted_at).length,graded:confirmed.length,average:confirmed.length?confirmed.reduce((sum,n)=>sum+n,0)/confirmed.length:null};
}
export function classroomVisibleGrades<T extends GradeSummaryRow>(rows:readonly T[],query:string,filter:ClassroomGradeFilter,sort:ClassroomGradeSort):T[]{
  const result=rows.filter(row=>matchesClassroomText(query,row.full_name)&&(filter==='all'||(filter==='submitted'?(row.status==='submitted'&&!!row.submitted_at):(row.status!=='submitted'&&!['cancelled','revoked'].includes(row.status)))));
  return result.sort((a,b)=>{
    if(sort==='score'){
      const x=gradeOnTen(a),y=gradeOnTen(b);
      if(x!==null||y!==null){if(x===null)return 1;if(y===null)return -1;if(x!==y)return y-x;}
    }
    return a.full_name.localeCompare(b.full_name,'vi');
  });
}
