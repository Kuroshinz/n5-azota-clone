import {describe,it,expect} from 'vitest';
import {classroomAttemptPaper} from '../src/classroom/attemptPaper';
import {classroomAssignmentContract} from '../src/classroom/assignmentContract';
import type {Question} from '../src/types/exam';
const paper:Question[]=Array.from({length:8},(_,i)=>({id:i+1,type:'multiple_choice',rawText:'private raw',content:'Question '+i,score:1,options:[{key:'A',content:'first'},{key:'B',content:'second'},{key:'C',content:'third'},{key:'D',content:'fourth'}],correctAnswer:'A'}));
describe('classroom shuffled immutable presentation',()=>{
 it('retains stable order per attempt, varies across attempts and preserves keys and redaction',()=>{
  const first=classroomAttemptPaper(paper,'attempt-a',true,true);
  expect(classroomAttemptPaper(paper,'attempt-a',true,true)).toEqual(first);
  expect(classroomAttemptPaper(paper,'attempt-b',true,true)).not.toEqual(first);
  expect(first.map(q=>q.id).sort((a,b)=>a-b)).toEqual(paper.map(q=>q.id));
  for(const q of first){expect(q.correctAnswer).toBeUndefined();expect(q.rawText).toBe(q.content);expect(q.options.map(o=>o.key).sort()).toEqual(['A','B','C','D']);}
  const review=classroomAttemptPaper(paper,'attempt-a',true,true,true);
  expect(review.map(q=>[q.id,q.options])).toEqual(first.map(q=>[q.id,q.options]));expect(review.every(q=>q.correctAnswer==='A')).toBe(true);
  expect(classroomAttemptPaper(paper,'attempt-a',false,false).map(q=>[q.id,q.options])).toEqual(paper.map(q=>[q.id,q.options]));
  expect(paper.every(q=>q.options[0].key==='A')).toBe(true);
 });
 it('accepts both stored shuffle flags without relaxing proctor or audio limits',()=>{
  expect(classroomAssignmentContract(JSON.stringify({shuffleQuestions:true,shuffleOptions:true}),paper,45)).toMatchObject({ok:true,shuffleQuestions:true,shuffleOptions:true});
  expect(classroomAssignmentContract(JSON.stringify({enableProctoring:true,shuffleOptions:true}),paper,45)).toEqual({ok:false,code:'CLASSROOM_PROCTORING_UNSUPPORTED'});
  expect(classroomAssignmentContract('{}',[{...paper[0],audioUrl:'https://example.invalid/file.mp3'}],45)).toEqual({ok:false,code:'CLASSROOM_AUDIO_UNSUPPORTED'});
  expect(classroomAssignmentContract('{}',paper,301)).toEqual({ok:false,code:'CLASSROOM_QUESTION_LIMIT'});
 });
});
