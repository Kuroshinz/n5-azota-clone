import {validExamQuestionSet} from './examReview';
import {examSettingsError} from './examSettings';

/** Check the full resulting paper when a private draft becomes accessible.
 * Existing corrupt historic papers can still be hidden or repaired. */
export function examPublicationError(exam:{
 title:unknown;durationMinutes:unknown;totalQuestions:unknown;questions:unknown;settings?:unknown;
}):string|null {
 if(typeof exam.title!=='string'||!exam.title.trim()||!Number.isInteger(exam.durationMinutes)||Number(exam.durationMinutes)<1||Number(exam.durationMinutes)>300)
   return 'Kiểm tra tên và thời gian làm bài (1–300 phút) trước khi công khai.';
 if(!validExamQuestionSet(exam.questions)||exam.totalQuestions!==exam.questions.length)
   return 'Kiểm tra số lượng, nội dung, điểm và đáp án của đề trước khi công khai.';
 return examSettingsError(exam.settings);
}
