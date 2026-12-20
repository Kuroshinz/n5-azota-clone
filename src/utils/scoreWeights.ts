// A persisted/displayed grade uses two decimal places. Keep the total in a
// range where IEEE-754 spacing is below one cent and the rounded total is positive.
const MAX_TOTAL_SCORE = Number.MAX_SAFE_INTEGER / 200;
export function representableScoreTotal(questions: readonly {score:number}[]): boolean {
  if (!questions.length) return false;
  let total=0;
  for(const question of questions){
    if(!Number.isFinite(question.score)||question.score<=0)return false;
    total+=question.score;
    if(total>MAX_TOTAL_SCORE)return false;
  }
  return Number(total.toFixed(2))>0;
}
