import type { Exam, StudentAnswerValue } from '../types/exam';
import { calculateScore } from '../storage/examStorage';
import { representableScoreTotal } from '../utils/scoreWeights';

export class InvalidExamScore extends Error {
  readonly code='INVALID_EXAM_SCORE';
  constructor(){super('Cấu hình điểm của đề không hợp lệ. Bài chưa được ghi điểm; hãy tải bản nháp và liên hệ giáo viên.');}
}

/** Grade only when both the current paper and the computed result are representable.
 * Never regrade a stored submission: callers must return an existing receipt first.
 */
export function calculateSubmissionScore(exam:Pick<Exam,'questions'>,answers:Record<number,StudentAnswerValue>){
  if(!representableScoreTotal(exam.questions))throw new InvalidExamScore();
  const result=calculateScore(exam as Exam,answers);
  if(!Number.isFinite(result.score)||!Number.isFinite(result.totalScore)||result.totalScore<=0||
    result.score<0||result.score>result.totalScore)throw new InvalidExamScore();
  return result;
}
