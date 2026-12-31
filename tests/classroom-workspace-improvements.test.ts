import {describe,it,expect} from 'vitest';
import {classroomAssignmentKind,hasAnotherAttempt} from '../src/classroom/attemptPolicy';
import {studentAssignmentGroup,matchesClassroomText,classroomGradeSummary,classroomVisibleGrades} from '../src/classroom/dashboard';
const rows=[
  {full_name:'Nguyễn Văn An',status:'submitted',submitted_at:'2026-12-30T01:00:00Z',score:8,total_score:10},
  {full_name:'Đỗ Bình',status:'available',submitted_at:null,score:null,total_score:null},
  {full_name:'Trần Chi',status:'submitted',submitted_at:'2026-12-30T01:00:00Z',score:9,total_score:20},
  {full_name:'Lê Dũng',status:'revoked',submitted_at:null,score:null,total_score:null},
  {full_name:'Hà Giang',status:'submitted',submitted_at:'2026-12-30T01:00:00Z',score:null,total_score:null},
];
describe('Classroom member and gradebook UX',()=>{
  it('matches Vietnamese names, reordered terms, and phone digits without altering source',()=>{
    expect(matchesClassroomText('an nguyen','Nguyễn Văn An')).toBe(true);
    expect(matchesClassroomText('do binh','Đỗ Bình')).toBe(true);
    expect(matchesClassroomText('0987','Đỗ Bình','0987123456')).toBe(true);
    expect(matchesClassroomText('nam','Nguyễn Văn An')).toBe(false);
  });
  it('counts submitted rows and averages only confirmed finite scores on a common scale',()=>{
    expect(classroomGradeSummary(rows)).toEqual({total:5,submitted:3,graded:2,average:6.25});
    expect(classroomGradeSummary([rows[1]])).toEqual({total:1,submitted:0,graded:0,average:null});
  });
  it('filters and sorts copy without changing original gradebook or CSV input',()=>{
    expect(classroomVisibleGrades(rows,'','submitted','score').map(r=>r.full_name)).toEqual(['Nguyễn Văn An','Trần Chi','Hà Giang']);
    expect(classroomVisibleGrades(rows,'','pending','name').map(r=>r.full_name)).toEqual(['Đỗ Bình']);
    expect(classroomVisibleGrades(rows,'nguyen','all','name')).toEqual([rows[0]]);
    expect(rows[0].full_name).toBe('Nguyễn Văn An');
  });
});

describe('Separate practice and exam categories',()=>{
  it('uses the existing durable unlimited contract without changing finite assessments or legacy rows',()=>{
    expect(classroomAssignmentKind(null)).toBe('practice');
    expect(classroomAssignmentKind(undefined)).toBe('exam');
    expect(classroomAssignmentKind(1)).toBe('exam');
    expect(hasAnotherAttempt(null,1000)).toBe(true);
    expect(hasAnotherAttempt(2,2)).toBe(false);
  });
  it('keeps a submitted practice in the available learning queue only while it can be repeated',()=>{
    const submitted={status:'submitted',submitted_at:'2026-12-31T01:00:00Z',can_retake:true};
    expect(studentAssignmentGroup({...submitted,attempt_limit:null})).toBe('todo');
    expect(studentAssignmentGroup({...submitted,attempt_limit:2})).toBe('done');
    expect(studentAssignmentGroup({...submitted,attempt_limit:null,can_retake:false})).toBe('done');
  });
});
