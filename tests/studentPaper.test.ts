import {describe,expect,it} from 'vitest';
import {studentQuestion} from '../src/server/studentPaper';
import type {Question} from '../src/types/exam';

describe('Learner question projection',()=>{
 it('keeps all four true/false choices and only published correctness',()=>{
   const q={id:1,type:'true_false',content:'QA?',rawText:'PRIVATE_RAW',score:2,options:[],subItems:['a','b','c','d'].map((key,i)=>({key,content:key,correctAnswer:i%2===0,privateNote:'PRIVATE_METADATA'}))} as Question;
   const paper=studentQuestion(q),review=studentQuestion(q,true);
   expect(paper.subItems).toEqual(['a','b','c','d'].map(key=>({key,content:key})));
   expect(review.subItems).toEqual(['a','b','c','d'].map((key,i)=>({key,content:key,correctAnswer:i%2===0})));
   expect(JSON.stringify(review)).not.toContain('PRIVATE_');
 });
 it('publishes short-answer alternatives and explanation only in a review',()=>{
   const q:Question={id:2,type:'short_answer',content:'QA?',rawText:'PRIVATE_RAW',score:1,options:[],acceptedAnswers:['42','bốn mươi hai'],explanation:'QA explanation',audioUrl:'https://example.invalid/qa.mp3',audioPlayLimit:2};
   expect(studentQuestion(q)).toMatchObject({audioUrl:q.audioUrl,audioPlayLimit:2});
   expect(studentQuestion(q).acceptedAnswers).toBeUndefined();
   expect(studentQuestion(q,true)).toMatchObject({acceptedAnswers:q.acceptedAnswers,explanation:q.explanation,rawText:q.content});
 });
});
