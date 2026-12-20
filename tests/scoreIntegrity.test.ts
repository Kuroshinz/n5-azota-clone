import { describe, expect, it } from 'vitest';
import type { Exam, Question } from '../src/types/exam';
import { calculateScore } from '../src/storage/examStorage';
import { validExamQuestionSet, reviewExamQuestions } from '../src/utils/examReview';
const tf=(id:number,score:number):Question=>({id,score,type:'true_false',content:'QA?',rawText:'QA',options:[],subItems:[
  {key:'a',content:'A',correctAnswer:true},{key:'b',content:'B',correctAnswer:false},
  {key:'c',content:'C',correctAnswer:true},{key:'d',content:'D',correctAnswer:false},
]});
describe('score integrity',()=>{
  it('does not inflate fully correct fractional true/false questions above total',()=>{
    const questions=Array.from({length:10},(_,i)=>tf(i+1,0.006));
    const answers=Object.fromEntries(questions.map(q=>[q.id,{a:true,b:false,c:true,d:false}]));
    expect(calculateScore({questions} as Exam,answers)).toEqual({score:0.06,totalScore:0.06,correctCount:10});
  });
  it('preserves the established two-decimal partial scoring on normal weights',()=>{
    const questions=[tf(1,0.25),tf(2,1)];
    expect(calculateScore({questions} as Exam,{1:{a:true,b:false,c:false,d:true},2:{a:true,b:false,c:true,d:true}})).toEqual({score:0.56,totalScore:1.25,correctCount:0});
  });
  it.each([[Number.MAX_VALUE,Number.MAX_VALUE],[Number.MAX_SAFE_INTEGER,1],[0.001,0.001]])('prevents unrepresentable total for weights %s / %s',(a,b)=>{
    const questions=[tf(1,a),tf(2,b)];
    expect(validExamQuestionSet(questions)).toBe(false);
    expect(reviewExamQuestions(questions).invalidCount).toBeGreaterThan(0);
  });
  it('accepts ordinary positive fractional weights with a representable total',()=>{
    expect(validExamQuestionSet([tf(1,0.006),tf(2,0.006)])).toBe(true);
    expect(validExamQuestionSet([tf(1,0.25),tf(2,0.5)])).toBe(true);
  });
});

import { calculateSubmissionScore, InvalidExamScore } from '../src/server/submissionScore';
describe('new grade boundary',()=>{
  it.each([0,-1,NaN,Infinity,Number.MAX_VALUE,0.001])('rejects invalid historical score %s',score=>{
    expect(()=>calculateSubmissionScore({questions:[tf(1,score)]},{})).toThrow(InvalidExamScore);
  });
  it('rejects an empty grade, accepts valid grade including zero earned points',()=>{
    expect(()=>calculateSubmissionScore({questions:[]},{})).toThrow(InvalidExamScore);
    expect(calculateSubmissionScore({questions:[tf(1,1)]},{})).toEqual({score:0,totalScore:1,correctCount:0});
  });
});
