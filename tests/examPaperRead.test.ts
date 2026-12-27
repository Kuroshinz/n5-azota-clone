import {describe,expect,it} from 'vitest';
import {matchesPaperRead,matchesPaperClock,validAttemptQuestionIds} from '../src/utils/examPaperRead';

const exam={id:'paper',title:'QA',durationMinutes:20,questions:[{id:1},{id:2}]};
const data={success:true,exam,serverNow:1760000000000,examVersion:'a'.repeat(64)};
describe('exam read and time sample binding',()=>{
  it('requires the requested paper and the grading version for an editable sheet',()=>{
    expect(matchesPaperRead(data,'paper')).toBe(true);
    expect(matchesPaperRead(data,'foreign')).toBe(false);
    for(const change of [{examVersion:undefined},{examVersion:'x'},{serverNow:NaN},{serverNow:-1},{serverNow:0.5},{success:false}]){
      expect(matchesPaperRead({...data,...change},'paper')).toBe(false);
    }
    expect(matchesPaperRead({...data,exam:{...exam,durationMinutes:0}},'paper')).toBe(false);
  });
  it('accepts metadata only for a locked or closed paper, not an editable empty sheet',()=>{
    const metadata={success:true,exam:{...exam,questions:[]},serverNow:data.serverNow};
    expect(matchesPaperRead({...metadata,locked:true},'paper')).toBe(true);
    expect(matchesPaperRead({...metadata,scheduleBlocked:'EXAM_ENDED'},'paper')).toBe(true);
    expect(matchesPaperRead(metadata,'paper')).toBe(false);
    expect(matchesPaperRead({...data,locked:true},'paper')).toBe(false);
  });
  it('clock-only samples can be closed or newer but never from a different paper or invalid timestamp',()=>{
    expect(matchesPaperClock({success:true,exam:{id:'paper'},serverNow:data.serverNow},'paper')).toBe(true);
    expect(matchesPaperClock({...data,exam:{id:'other'},serverNow:data.serverNow+1200000},'paper')).toBe(false);
    expect(matchesPaperClock({...data,serverNow:Infinity},'paper')).toBe(false);
  });
  it('rejects duplicate/unsafe IDs, without imposing publication caps on existing papers',()=>{
    for(const questions of [[],[{id:1},{id:1}],[{id:0}],[{id:-1}],[{id:1.5}],[{id:'1'}],[{id:Number.MAX_SAFE_INTEGER+1}],null]){
      expect(validAttemptQuestionIds(questions)).toBe(false);
    }
    expect(validAttemptQuestionIds([{id:42},{id:7}])).toBe(true);
    expect(validAttemptQuestionIds(Array.from({length:5001},(_,i)=>({id:i+1})))).toBe(true);
  });
});
