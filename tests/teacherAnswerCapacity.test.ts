import {describe,expect,it} from 'vitest';
import {MAX_ANSWER_COUNT,MAX_ANSWER_TEXT_CHARS} from '../src/utils/answerLimits';
import {reviewExamQuestions,validExamQuestionSet} from '../src/utils/examReview';
import {validAnswerMap} from '../src/server/submissionPayload';
import type {Question} from '../src/types/exam';

const short=(acceptedAnswers:string[]):Question=>({id:1,rawText:'QA',content:'QA',type:'short_answer',options:[],score:1,acceptedAnswers});
describe('teacher paper fits the existing submission contract',()=>{
  it('requires one reachable accepted short answer but preserves viable aliases and trimming',()=>{
    const huge='á'.repeat(MAX_ANSWER_TEXT_CHARS+1),boundary='á'.repeat(MAX_ANSWER_TEXT_CHARS);
    expect(validExamQuestionSet([short([huge])])).toBe(false);
    expect(reviewExamQuestions([short([huge])]).issues[0][0]).toMatch(/16.384/);
    expect(validExamQuestionSet([short([huge,'12'])])).toBe(true);
    expect(validExamQuestionSet([short(['  '+boundary+'  '])])).toBe(true);
  });
  it('limits new or modified papers to the same count as answer maps, without changing historical reads',()=>{
    const questions=Array.from({length:MAX_ANSWER_COUNT+1},(_,i)=>({...short(['12']),id:i+1}));
    expect(validExamQuestionSet(questions.slice(0,-1))).toBe(true);
    expect(validExamQuestionSet(questions)).toBe(false);
    expect(reviewExamQuestions(questions).issues[0]).toContain('Đề vượt quá 5.000 câu hỏi — giới hạn hiện tại của bài nộp. Hãy chia thành các đề nhỏ hơn.');
    const answers=Object.fromEntries(questions.map(q=>[q.id,'12']));
    expect(validAnswerMap(answers)).toBe(false);expect(validAnswerMap(answers,false)).toBe(true);
  });
});
