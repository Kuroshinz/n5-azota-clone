import {describe,it,expect} from 'vitest';
import {buildExamAnalytics as build} from '@/server/adminExamAnalytics';
import type {Question} from '@/types/exam';
const questions:Question[]=[
 {id:1,rawText:'Q1',content:'QA multiple',score:2,options:[{key:'A',content:'A'}],correctAnswer:'A'},
 {id:2,type:'short_answer',rawText:'Q2',content:'QA short',score:2,options:[],acceptedAnswers:['2.5']},
 {id:3,type:'true_false',rawText:'Q3',content:'QA true/false',score:4,options:[],subItems:[{key:'a',content:'a',correctAnswer:true},{key:'b',content:'b',correctAnswer:false},{key:'c',content:'c',correctAnswer:true},{key:'d',content:'d',correctAnswer:false}]},
];
describe('Admin exam analytics',()=>{
 it('normalizes actual stored score to 10 and excludes corrupt answers only from question statistics',()=>{
  const stats=build(questions,[
   {score:20,totalScore:40,answersJson:'{"1":" a ","2":"2,5","3":{"a":true,"b":false,"c":true,"d":false}}'},
   {score:10,totalScore:10,answersJson:'{bad json'},
   {score:0,totalScore:10,answersJson:'{}'},
   {score:15,totalScore:10,answersJson:'{"1":"B","2":"bad","3":{"a":true}}'},
  ]);
  expect(stats).toMatchObject({totalSubmissions:4,scoreSampleCount:3,answersSampleCount:2,unreadableAnswerCount:1,incompatibleAnswerCount:1,invalidScoreCount:1,averageScore:5,highestScore:10,lowestScore:0,scoreDistribution:{'0-2':1,'2-4':0,'4-6':1,'6-8':0,'8-10':1}});
  expect(stats.questionStats).toHaveLength(3);
  for(const q of stats.questionStats)expect(q).toMatchObject({correctCount:1,wrongCount:1,accuracy:50,isDifficult:false});
 });
 it('distinguishes incompatible answer IDs, options and types from legitimate blank/partial submissions',()=>{
  const rows=['{"99":"A"}','{"1":"B"}','{"2":{"a":true}}','{"3":"true"}','{"3":{"a":true}}','{"1":""}','{}'].map(answersJson=>({score:0,totalScore:8,answersJson}));
  const stats=build(questions,rows);
  expect(stats).toMatchObject({totalSubmissions:7,scoreSampleCount:7,answersSampleCount:3,unreadableAnswerCount:0,incompatibleAnswerCount:4});
  expect(stats.questionStats[0]).toMatchObject({wrongCount:3,accuracy:0});
 });
 it('does not invent a score or difficulty when no samples can be verified',()=>{
  const stats=build(questions,[{score:0,totalScore:0,answersJson:'null'}]);
  expect(stats).toMatchObject({scoreSampleCount:0,answersSampleCount:0,averageScore:null,highestScore:null,lowestScore:null});
  for(const q of stats.questionStats)expect(q).toMatchObject({correctCount:0,wrongCount:0,accuracy:null,isDifficult:false});
 });
});
