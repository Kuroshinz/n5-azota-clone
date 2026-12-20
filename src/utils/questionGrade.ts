import type {Question,StudentAnswerValue} from '../types/exam';
export type QuestionStatus='correct'|'wrong'|'unanswered';

/** The same raw per-question contribution is used by grading and review.
 * Fully correct fractional weights are not independently rounded; only partial
 * true/false credit retains the established two-decimal rounding. */
export function evaluateQuestion(question:Question,answer:StudentAnswerValue|undefined|null):{status:QuestionStatus;earnedScore:number;maxScore:number}{
  const maxScore=question.score;
  const result=(status:QuestionStatus,earnedScore=0)=>({status,earnedScore,maxScore});
  if(answer===undefined||answer===null||typeof answer==='string'&&!answer.trim()||typeof answer==='object'&&!Object.keys(answer).length)return result('unanswered');
  switch(question.type||'multiple_choice'){
    case 'multiple_choice':
      return typeof answer==='string'&&question.correctAnswer&&answer.trim().toUpperCase()===question.correctAnswer.toUpperCase()?result('correct',maxScore):result('wrong');
    case 'true_false': {
      if(typeof answer!=='object'||!question.subItems?.length)return result('wrong');
      const values=answer as Record<string,boolean>;
      const matches=question.subItems.filter(sub=>sub.correctAnswer!==undefined&&values[sub.key]===sub.correctAnswer).length;
      if(matches===4)return result('correct',maxScore);
      const ratio=matches===1?0.1:matches===2?0.25:matches===3?0.5:0;
      return result('wrong',Number((ratio*maxScore).toFixed(2)));
    }
    case 'short_answer': {
      const norm=(s:string)=>s.trim().replace(/,/g,'.').toLowerCase();
      return typeof answer==='string'&&!!norm(answer)&&question.acceptedAnswers?.some(a=>norm(a)===norm(answer))?result('correct',maxScore):result('wrong');
    }
    default:return result('wrong');
  }
}

/** Do not independently round sub-cent full-credit weights in review. */
export function formatQuestionPoints(value:number){
  if(!Number.isFinite(value))return '—';
  return Number(value.toFixed(2))===value?value.toFixed(2):String(value);
}
