import {describe,it,expect} from 'vitest';
import {adminExamCsv,adminUserCsv,adminSubmissionCsv} from '@/utils/adminCsv';
describe('Admin spreadsheet export',()=>{
 it('neutralizes exam title and author formulas, preserves phone and escaping',()=>{
  const csv=adminExamCsv([{id:'test-exam',title:'=1+1',author:{fullName:'\t@SUM(1)',phone:'0912345678'},totalQuestions:2,durationMinutes:15,isPublic:true,createdAt:'2026-12-19T18:00:00Z',_count:{submissions:3}}]);
  expect(csv).toContain('"\'=1+1"');expect(csv).toContain('"\'\t@SUM(1)"');expect(csv).toContain('"\'0912345678"');
  expect(csv).toContain('20/12/2026');expect(csv.startsWith('\uFEFF')).toBe(true);
 });
 it('escapes unsafe users and submissions without interpreting phone or email as delimiters',()=>{
  const users=adminUserCsv([{id:'=id',fullName:'x,"y"',phone:'0912345678',email:'@hello,"x"',role:'USER',createdAt:'invalid'}]);
  expect(users).toContain('"\'=id"');expect(users).toContain('"x,""y"""');expect(users).toContain('"\'@hello,""x"""');expect(users).not.toContain('Invalid Date');
  const subs=adminSubmissionCsv([{id:'x',studentName:'\n=1+1',studentPhone:'=2',examTitle:'+2',score:0,totalScore:10,proctoringReport:{telemetryIncomplete:true},submittedAt:'2026-12-20T00:00:00Z'}]);
  expect(subs).toContain('"\'\n=1+1"');expect(subs).toContain('"\'=2"');expect(subs).toContain('"\'+2",0,10');expect(subs).toContain('Thiếu nhật ký');
 });
});
