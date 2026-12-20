import type {Exam, Question} from '../types/exam';
import {calculateScore} from '../storage/examStorage';
import {readStoredAnswers,answersFitQuestions} from './submissionPayload';

interface StoredAnalyticsRow {score:number;totalScore:number;answersJson:string}
const rounded=(value:number)=>Number(value.toFixed(2));

/** Analyze stored grades without regrading or treating missing answer data as a wrong answer. */
export function buildExamAnalytics(questions:Question[],rows:StoredAnalyticsRow[]){
  const scores:number[]=[];
  const readable=rows.map(row=>readStoredAnswers(row.answersJson)).filter(row=>!row.answersUnavailable);
  const answerMaps=readable.filter(row=>answersFitQuestions(questions,row.answers,false));
  for(const row of rows){
    if(Number.isFinite(row.score)&&Number.isFinite(row.totalScore)&&row.totalScore>0&&row.score>=0&&row.score<=row.totalScore){
      scores.push(row.score/row.totalScore*10);
    }
  }
  const scoreDistribution={'0-2':0,'2-4':0,'4-6':0,'6-8':0,'8-10':0};
  let sum=0,highest=-Infinity,lowest=Infinity;
  for(const score of scores){
    sum+=score;highest=Math.max(highest,score);lowest=Math.min(lowest,score);
    scoreDistribution[score<2?'0-2':score<4?'2-4':score<6?'4-6':score<8?'6-8':'8-10']++;
  }
  const questionStats=questions.map((q,idx)=>{
    const questionOnly={questions:[q]} as Exam;
    let correctCount=0;
    for(const row of answerMaps){
      if(calculateScore(questionOnly,row.answers).correctCount===1)correctCount++;
    }
    const accuracy=answerMaps.length?Math.round(correctCount/answerMaps.length*100):null;
    return {questionId:q.id,displayNumber:idx+1,type:q.type,content:q.content,correctCount,
      wrongCount:answerMaps.length-correctCount,accuracy,isDifficult:answerMaps.length>=2&&accuracy!==null&&accuracy<50};
  });
  return {totalSubmissions:rows.length,scoreSampleCount:scores.length,answersSampleCount:answerMaps.length,
    unreadableAnswerCount:rows.length-readable.length,incompatibleAnswerCount:readable.length-answerMaps.length,invalidScoreCount:rows.length-scores.length,
    averageScore:scores.length?rounded(sum/scores.length):null,
    highestScore:scores.length?rounded(highest):null,lowestScore:scores.length?rounded(lowest):null,
    scoreDistribution,questionStats};
}
