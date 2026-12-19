import {describe,it,expect} from 'vitest';
import {classroomGradeCsv as build} from './gradeExport';
describe('Classroom QA gradebook export',()=>{
 it('preserves roster rows, zero grades and status without treating unfinished rows as zero',()=>{
  const base={user_id:'student',attempt_id:null,full_name:'=QA Student',started_at:null,deadline:null,submitted_at:null,score:null,total_score:null,revoked_at:null,makeup_closes_at:null,extended_minutes:null};
  const data=build({id:'abc',version:'a'.repeat(64),title:'@QA',class_name:'QA class'},[
    {...base,status:'revoked',revoked_at:'2026-12-19T18:00:00Z'},
    {...base,user_id:'student2',attempt_id:'attempt2',status:'submitted',submitted_at:'2026-12-19T18:00:00Z',score:0,total_score:5},
    {...base,user_id:'student3',status:'expired'},
  ]);
  expect(data).toContain('"\'=QA Student"');expect(data).toContain('"\'@QA"');expect(data).toContain('Đã thu hồi');
  expect(data).toContain('"Đã nộp",0,5,0');expect(data).toContain('"Hết hạn lượt thi","","",""');
  expect(data).toContain('20/12/2026');expect(data).toContain('a'.repeat(64));expect(data.split('\r\n')).toHaveLength(4);
 });
});
