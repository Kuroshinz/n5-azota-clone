import {it,expect} from 'vitest';
import {studentAssignmentGroup} from '../src/classroom/dashboard';
it('sorts using server assignment states without reopening revoked or closed assignments',()=>{
 expect(studentAssignmentGroup({status:'available'})).toBe('todo');
 expect(studentAssignmentGroup({status:'in_progress'})).toBe('todo');
 expect(studentAssignmentGroup({status:'not_open'})).toBe('upcoming');
 expect(studentAssignmentGroup({status:'expired',can_retake:true})).toBe('todo');
 expect(studentAssignmentGroup({status:'expired',can_retake:false})).toBe('closed');
 expect(studentAssignmentGroup({status:'revoked',can_retake:true})).toBe('closed');
 expect(studentAssignmentGroup({status:'submitted',can_retake:true})).toBe('done');
 expect(studentAssignmentGroup({status:'cancelled',submitted_at:'2026-12-29'})).toBe('done');
});
