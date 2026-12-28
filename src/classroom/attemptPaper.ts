import {createHash} from 'node:crypto';
import type {Question} from '../types/exam';
import {studentQuestion} from '../server/studentPaper';

// Snapshot flags are immutable. Rank stable identities for each server-assigned
// attempt, not mutable client state. Preserve original keys for score/draft lookup.
function ordered<T>(items:readonly T[],attemptId:string,scope:string,key:(item:T)=>string|number):T[]{
 const ranks=items.map((item,index)=>({item,index,rank:createHash('sha256').update(JSON.stringify(['zenox-classroom-order-v1',attemptId,scope,key(item)])).digest('hex')}));
 return ranks.sort((a,b)=>a.rank<b.rank?-1:a.rank>b.rank?1:a.index-b.index).map(row=>row.item);
}
export function classroomAttemptPaper(questions:Question[],attemptId:string,shuffleQuestions:boolean,shuffleOptions:boolean,review=false):Question[]{
 const safe=questions.map(q=>studentQuestion(q,review));
 const result=shuffleQuestions?ordered(safe,attemptId,'questions',q=>q.id):safe;
 return shuffleOptions?result.map(q=>!q.type||q.type==='multiple_choice'?{...q,options:ordered(q.options,attemptId,'options:'+q.id,o=>o.key)}:q):result;
}
