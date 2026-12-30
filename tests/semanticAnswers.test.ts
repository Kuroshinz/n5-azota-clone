import {learnerHeaders} from './fixtures/signedLearner';
import {describe,expect,it} from 'vitest';
import {NextRequest} from 'next/server';
import {POST} from '@/app/api/submissions/route';
import {examService} from '@/server/examService';
import {authService} from '@/server/authService';
import {answersFitQuestions} from '@/server/submissionPayload';
import type {Exam,Question,StudentAnswerValue} from '@/types/exam';

const questions:Question[]=[
 {id:1,type:'multiple_choice',rawText:'QA',content:'MC?',score:2,options:[{key:'A',content:'A'},{key:'B',content:'B'}],correctAnswer:'A'},
 {id:2,type:'true_false',rawText:'QA',content:'TF?',score:4,options:[],subItems:[{key:'a',content:'a',correctAnswer:true},{key:'b',content:'b',correctAnswer:false},{key:'c',content:'c',correctAnswer:true},{key:'d',content:'d',correctAnswer:false}]},
 {id:3,type:'short_answer',rawText:'QA',content:'SA?',score:4,options:[],acceptedAnswers:['2.5']},
];
const invalid:Record<number,StudentAnswerValue>[]=[
 {999:'A'},{1:'Z'},{1:{a:true} as StudentAnswerValue},{2:'A'},{3:{a:false} as StudentAnswerValue},
];
const create=async()=>{
 const exam:Exam={id:crypto.randomUUID(),authorId:'qa-semantic-owner',title:'QA semantic answers',durationMinutes:20,totalQuestions:3,questions,createdAt:new Date().toISOString(),isPublic:true};
 await examService.saveExam(exam);return exam;
};
const post=(exam:Exam,answers:unknown,attemptId=crypto.randomUUID(),token?:string,preview=false)=>POST(new NextRequest('http://localhost/api/submissions',{method:'POST',headers:token?{authorization:'Bearer '+token}:learnerHeaders(),body:JSON.stringify({examId:exam.id,answers,attemptId,isPreview:preview})}));
describe('Answer semantics at the grading boundary',()=>{
 it('accepts blank, partial true/false, normalized option and free text, rejects mismatched IDs/types',()=>{
  for(const answers of invalid)expect(answersFitQuestions(questions,answers)).toBe(false);
  expect(answersFitQuestions(questions,{})).toBe(true);
  expect(answersFitQuestions(questions,{1:' a ',2:{a:true} as StudentAnswerValue,3:'2,5'})).toBe(true);
  expect(answersFitQuestions(questions,{1:'',2:'',3:''})).toBe(true);
  expect(answersFitQuestions(questions,{3:'not correct'})).toBe(true);
 });
 it('does not persist a grade for mismatched answers, but retries valid answers once',async()=>{
  const exam=await create(),attemptId=crypto.randomUUID();
  for(const answers of invalid){
   const rejected=await post(exam,answers,attemptId);
   expect(rejected.status).toBe(400);expect(await rejected.json()).toMatchObject({code:'INVALID_SUBMISSION_PAYLOAD'});
  }
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
  const accepted=await post(exam,{1:' a ',2:{a:true},3:'2,5'},attemptId);expect(accepted.status).toBe(200);
  const first=(await accepted.json()).submission;expect(first.score).toBe(6.4);
  const retry=await post(exam,{1:'Z'},attemptId);expect(retry.status).toBe(200);expect((await retry.json()).submission.id).toBe(first.id);
  expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
 });
 it('checks preview semantics without persisting an official grade',async()=>{
  const exam=await create();const token=authService.createToken({userId:exam.authorId!,role:'USER',fullName:'QA'});
  const invalidPreview=await post(exam,{2:'A'},crypto.randomUUID(),token,true);
  expect(invalidPreview.status).toBe(400);expect(await invalidPreview.json()).toMatchObject({code:'INVALID_SUBMISSION_PAYLOAD'});
  const valid=await post(exam,{1:'B'},crypto.randomUUID(),token,true);expect(valid.status).toBe(200);
  expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
 });
});
