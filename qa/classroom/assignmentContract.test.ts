import {describe,it,expect} from 'vitest';
import {classroomAssignmentContract as check} from './assignmentContract';
import type {Question} from '../../src/types/exam';
const q:Question={id:1,rawText:'QA',content:'QA',score:10,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'};
describe('Classroom explicit new assignment settings contract',()=>{
 it('freezes only the valid result policy, replaces source PIN/schedule with roster/window',()=>{
  for(const policy of ['hidden','score_only','score_and_answers'] as const)expect(check(JSON.stringify({pinDigest:'only fake',startTime:'2026-12-01T10:00:00Z',showResultAfterSubmit:policy}),[q],20)).toEqual({ok:true,policy});
  expect(check('{}',[q],1)).toEqual({ok:true,policy:'score_and_answers'});
 });
 it('refuses corrupted or unknown settings instead of silently weakening behavior',()=>{
  for(const raw of ['{','null','[]','{"showResultAfterSubmit":"typo"}','{"enableProctoring":"false"}','{"password":1}','{"maxViolations":-1}','{"startTime":"yesterday"}','{"futureFeature":true}'])
   expect(check(raw,[q],20)).toEqual({ok:false,code:'INVALID_CLASSROOM_SETTINGS'});
 });
 it('refuses unsupported monitoring, shuffling and audio before sealing the roster',()=>{
  for(const [s,code] of [[{enableProctoring:true},'CLASSROOM_PROCTORING_UNSUPPORTED'],[{shuffleQuestions:true},'CLASSROOM_SHUFFLE_UNSUPPORTED'],[{shuffleOptions:true},'CLASSROOM_SHUFFLE_UNSUPPORTED']])
   expect(check(JSON.stringify(s),[q],20)).toEqual({ok:false,code});
  for(const question of [{...q,audioUrl:'https://example.invalid/fixture'},{...q,audioPlayLimit:2}])
   expect(check('{}',[question],20)).toEqual({ok:false,code:'CLASSROOM_AUDIO_UNSUPPORTED'});
 });
 it('never assigns a paper incompatible with the class submit bounds',()=>{
  for(const [questions,duration] of [[[q],301],[[q],0],[[{...q,id:1000000000}],20],[Array(501).fill(q),20],[[{...q,type:'short_answer',acceptedAnswers:['a'.repeat(2001)]}],20]] as [Question[],number][])
   expect(check('{}',questions,duration)).toEqual({ok:false,code:'CLASSROOM_QUESTION_LIMIT'});
 });
});
