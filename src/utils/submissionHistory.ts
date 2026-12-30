/** Stable account and exam identities, never mutable display names or phone numbers. */
export type TimedSubmission={id:string;submittedAt:string};
export type RankedSubmission=TimedSubmission&{userId?:string|null;studentName:string;score:number;totalScore:number};
export type HistorySummary=TimedSubmission&{examId:string;examTitle:string;score:number|null;totalScore:number;scoreHidden:boolean};
export function newestFirst<T extends TimedSubmission>(a:T,b:T){
  return Date.parse(b.submittedAt)-Date.parse(a.submittedAt)||(a.id<b.id?1:a.id>b.id?-1:0);
}
export function latestAccountScores<T extends RankedSubmission>(rows:readonly T[]):T[]{
  const latest=new Map<string,T>();
  for(const row of rows){
    if(!row.userId)continue; // Legacy guest rows retain result links, not a verified account rank.
    const previous=latest.get(row.userId);
    if(!previous||newestFirst(row,previous)<0)latest.set(row.userId,row);
  }
  return [...latest.values()].sort((a,b)=>b.score-a.score||Date.parse(a.submittedAt)-Date.parse(b.submittedAt)||(a.id<b.id?-1:a.id>b.id?1:0));
}
export function groupExamHistory<T extends TimedSubmission&{examId:string}>(rows:readonly T[]){
  const groups=new Map<string,T[]>();
  for(const row of [...rows].sort(newestFirst)){
    const group=groups.get(row.examId);
    if(group)group.push(row);
    else groups.set(row.examId,[row]);
  }
  return [...groups.values()].map(attempts=>({latest:attempts[0],attempts}));
}
