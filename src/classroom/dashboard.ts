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
export function studentAssignmentGroup(a:{status?:string;submitted_at?:string|null;can_retake?:boolean}):StudentAssignmentGroup{
  if(a.submitted_at||a.status==='submitted')return 'done';
  if(a.status==='not_open')return 'upcoming';
  if(a.status==='available'||a.status==='in_progress'||(a.status==='expired'&&a.can_retake))return 'todo';
  return 'closed';
}
