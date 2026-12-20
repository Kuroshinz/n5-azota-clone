import {describe,expect,it} from 'vitest';
import {evaluateQuestion,formatQuestionPoints} from '../src/utils/questionGrade';
import {calculateScore} from '../src/storage/examStorage';
import type {Exam,Question,StudentAnswerValue} from '../src/types/exam';
const tf=(id:number,score:number):Question=>({id,score,type:'true_false',content:'QA',rawText:'QA',options:[],subItems:[{key:'a',content:'A',correctAnswer:true},{key:'b',content:'B',correctAnswer:false},{key:'c',content:'C',correctAnswer:true},{key:'d',content:'D',correctAnswer:false}]});
describe('shared learner review and official grade',()=>{
  it('preserves raw full credit for fractional TF weights and rounds only the final total',()=>{
    const q=tf(1,.006),answers={a:true,b:false,c:true,d:false};
    expect(evaluateQuestion(q,answers)).toEqual({status:'correct',earnedScore:.006,maxScore:.006});
    expect(formatQuestionPoints(.006)).toBe('0.006');
    expect(calculateScore({questions:[q,tf(2,.006)]} as Exam,{1:answers,2:answers})).toEqual({score:.01,totalScore:.01,correctCount:2});
  });
  it('distinguishes partial points from zero credit and unanswered',()=>{
    const q=tf(1,1);
    expect(evaluateQuestion(q,{a:true,b:false,c:false,d:true})).toEqual({status:'wrong',earnedScore:.25,maxScore:1});
    expect(evaluateQuestion(q,{} as StudentAnswerValue).status).toBe('unanswered');
    expect(evaluateQuestion(q,{a:false} as StudentAnswerValue).earnedScore).toBe(0);
    expect(formatQuestionPoints(.25)).toBe('0.25');
  });
  it('uses the same normalized short answer and rejects a blank',()=>{
    const q:Question={id:1,score:1,type:'short_answer',content:'QA',rawText:'QA',options:[],acceptedAnswers:['1.5']};
    expect(evaluateQuestion(q,' 1,5 ').status).toBe('correct');
    expect(evaluateQuestion(q,'  ').status).toBe('unanswered');
  });
});
