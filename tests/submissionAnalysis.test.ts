import { expect,it } from 'vitest';
import { attempts, matchesSubmission, csvDocument, gradeRows, filteredGrades } from '../src/utils/submissionAnalysis';
import type { Submission } from '../src/types/exam';
function row(id:string, score:number, date:string, userId?:string, totalScore=10): Submission {
  return { id, examId:'exam', studentName:'Nguyễn Văn An',studentPhone:'0912345678',
    score,totalScore,submittedAt:date,userId,answers:{},proctoringReport:{outScreenCount:0,fullscreenExitCount:0,totalOutDurationSeconds:0,events:[]} };
}
const first = row('a',8,'2026-12-14','u');
const recent = row('b',6,'2026-12-15','u');
const guest1 = row('c',2,'2026-12-15');
const guest2 = row('d',4,'2026-12-16');
it('selects first attempt safely and keeps every guest separate',()=>{
  expect(attempts([first,recent,guest1,guest2],'latest').map(r=>r.id)).toEqual(['b','c','d']);
  expect(attempts([first,recent,guest1,guest2],'best').map(r=>r.id)).toEqual(['a','c','d']);
  expect(attempts([],'best')).toEqual([]);
});
it('ranks normalized marks with latest as tiebreaker',()=>{
  const other = row('e',4,'2026-12-16','u',5);
  expect(attempts([first,other,recent],'best')[0].id).toBe('e');
});
it('finds Vietnamese names without diacritics and preserves phone prefix',()=>{
  expect(matchesSubmission(first,'nguyen van an')).toBe(true);
  expect(matchesSubmission(first,'0912')).toBe(true);
  expect(matchesSubmission(first,'khac')).toBe(false);
  expect(gradeRows([first])[1][3]).toBe("'0912345678");
});
it('exports Unicode and neutralizes spreadsheet formulas, quotes and newlines',()=>{
  const csv = csvDocument([['=1+1','\t=2','x,"y"','Nguyễn\nAn',8]]);
  expect(csv).toBe('\uFEFF"\'=1+1","\'\t=2","x,""y""","Nguyễn\nAn",8');
  expect(gradeRows([row('f',7,'2026-12-16','u',14)])[1][6]).toBe(5);
});

it('applies the same attempt selection before filtering and sorting fresh grades without mutating the rows',()=>{
  const rows=[first,recent,guest1,guest2];
  expect(filteredGrades(rows,'latest','nguyen','high_score','score_desc')).toEqual([]);
  expect(filteredGrades(rows,'best','nguyen','high_score','score_desc').map(r=>r.id)).toEqual(['a']);
  expect(filteredGrades(rows,'all','','low_score','score_desc').map(r=>r.id)).toEqual(['d','c']);
  expect(rows.map(r=>r.id)).toEqual(['a','b','c','d']);
});
