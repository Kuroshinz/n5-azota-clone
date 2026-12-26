import type { Exam } from '@/types/exam';

export type ShareSnapshot = Pick<Exam,'id'|'title'|'durationMinutes'|'totalQuestions'|'isPublic'|'editRevision'>;

// Read only: do not authorize a copy from stale client-side account or exam state.
export async function confirmCurrentShare(actorId:string, snapshot:ShareSnapshot):Promise<Exam|null> {
  try {
    const response=await fetch('/api/exams/'+encodeURIComponent(snapshot.id),{
      cache:'no-store',headers:{'x-zenox-expected-user':actorId},
    });
    if(!response.ok)return null;
    const data=await response.json(),exam=data.exam;
    if(data.success!==true||data.isAuthor!==true||!exam||
      exam.id!==snapshot.id||exam.title!==snapshot.title||
      exam.durationMinutes!==snapshot.durationMinutes||exam.totalQuestions!==snapshot.totalQuestions||
      exam.isPublic!==snapshot.isPublic||typeof exam.editRevision!=='string'||
      (snapshot.editRevision!==undefined&&exam.editRevision!==snapshot.editRevision))return null;
    return exam;
  }catch{return null;}
}
