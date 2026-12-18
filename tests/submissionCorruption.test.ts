import {describe,it,expect} from 'vitest';
import * as payload from '@/server/submissionPayload';
import {studentResult} from '@/server/resultPolicy';
import type {Exam,Submission} from '@/types/exam';
describe('Stored answer data',()=>{
 it('distinguishes valid blank submission from unreadable historical JSON',()=>{
  const read=(payload as any).readStoredAnswers;
  expect(typeof read).toBe('function');
  expect(read('{}')).toEqual({answers:{}});
  expect(read('{"1":"A","2":{"a":true}}')).toEqual({answers:{1:'A',2:{a:true}}});
  for(const value of ['null','[]','{','{"1":null}','{"1":{"a":"true"}}','{"1":12}'])
    expect(read(value)).toEqual({answers:{},answersUnavailable:true});
 });
 it('retains official score, exposes the unavailable marker only when answers may be viewed',()=>{
  const sub={id:'qa',examId:'qa',score:10,totalScore:10,studentName:'QA',submittedAt:new Date().toISOString(),answers:{},answersUnavailable:true,proctoringReport:{outScreenCount:0,fullscreenExitCount:0,totalOutDurationSeconds:0,events:[]}} as Submission;
  const exam={settings:{showResultAfterSubmit:'score_and_answers'}} as Exam;
  expect(studentResult(sub,exam,null)).toMatchObject({score:10,answersUnavailable:true});
  const hidden={settings:{showResultAfterSubmit:'hidden'}} as Exam;
  expect(studentResult(sub,hidden,null)).not.toHaveProperty('answersUnavailable');
 });
});
