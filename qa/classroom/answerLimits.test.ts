import {describe,it,expect} from 'vitest';
import {CLASSROOM_MAX_ANSWERS,CLASSROOM_MAX_ANSWER_TEXT,classroomAnswerTooLong,classroomSheetTooLarge} from './answerLimits';
describe('existing classroom answer limits',()=>{
 it('uses UTF-16 units and counts only actual entries, preserving input',()=>{
  expect(CLASSROOM_MAX_ANSWER_TEXT).toBe(2000);
  expect(classroomAnswerTooLong('😀'.repeat(1000))).toBe(false);
  expect(classroomAnswerTooLong('😀'.repeat(1001))).toBe(true);
  expect(classroomSheetTooLarge({1:'á'.repeat(2001)})).toBe(true);
  const many=Object.fromEntries(Array.from({length:CLASSROOM_MAX_ANSWERS+1},(_,i)=>[i+1,'A']));
  expect(classroomSheetTooLarge(many)).toBe(true);
  expect(Object.keys(many)).toHaveLength(501);
 });
});
