import {MAX_ANSWER_COUNT,answerTextTooLong} from './answerLimits';
import { representableScoreTotal } from './scoreWeights';
import type { Question } from '../types/exam';

export function reviewExamQuestions(questions: Question[]) {
  const issues = questions.map((question) => {
    const messages: string[] = [];
    if (!question.content?.trim()) messages.push('Thiếu nội dung câu hỏi.');
    if (!Number.isFinite(question.score) || question.score <= 0) {
      messages.push('Điểm câu hỏi phải lớn hơn 0.');
    }

    switch (question.type ?? 'multiple_choice') {
      case 'multiple_choice': {
        const options = question.options ?? [];
        const keys = new Set(options.map((option) => option.key));
        if (options.length < 2 || options.length > 4 || keys.size !== options.length ||
            options.some((option) => !option.content?.trim())) {
          messages.push('Cần 2–4 phương án khác nhau và có nội dung.');
        }
        if (!question.correctAnswer || !keys.has(question.correctAnswer)) {
          messages.push('Chưa chọn phương án đúng.');
        }
        break;
      }
      case 'true_false': {
        const statements = question.subItems ?? [];
        if (statements.length !== 4 || new Set(statements.map((item) => item.key)).size !== 4 ||
            statements.some((item) => !item.content?.trim())) {
          messages.push('Cần đủ 4 ý đúng/sai khác nhau và có nội dung.');
        }
        if (statements.some((item) => typeof item.correctAnswer !== 'boolean')) {
          messages.push('Chưa đặt đáp án đúng/sai cho tất cả các ý.');
        }
        break;
      }
      case 'short_answer':
        if (!question.acceptedAnswers?.some((answer) => answer.trim())) {
          messages.push('Thiếu đáp án được chấp nhận.');
        } else if(!question.acceptedAnswers.some(answer=>answer.trim()&&!answerTextTooLong(answer.trim()))) {
          messages.push('Cần ít nhất một đáp án chấp nhận không vượt quá 16.384 ký tự để học sinh có thể nộp bài.');
        }
        break;
    }
    return messages;
  });

  if(questions.length>MAX_ANSWER_COUNT)issues[0].push('Đề vượt quá 5.000 câu hỏi — giới hạn hiện tại của bài nộp. Hãy chia thành các đề nhỏ hơn.');

  if (questions.length && questions.every(q=>Number.isFinite(q.score)&&q.score>0) && !representableScoreTotal(questions)) {
    issues[0].push('Tổng điểm đề không thể biểu diễn an toàn với 2 chữ số thập phân. Hãy điều chỉnh điểm.');
  }

  return {
    issues,
    invalidCount: issues.filter((messages) => messages.length > 0).length,
    totalScore: questions.reduce((sum, question) => sum + (Number.isFinite(question.score) ? question.score : 0), 0),
  };
}

/** Validate untrusted question-set payloads before publishing or replacing saved questions. */
export function validExamQuestionSet(value: unknown): value is Question[] {
  if (!Array.isArray(value) || value.length === 0 || value.length>MAX_ANSWER_COUNT) return false;
  const ids = new Set<number>();
  try {
    for (const q of value) {
      if (!q || !Number.isSafeInteger(q.id) || q.id <= 0 || ids.has(q.id) ||
          typeof q.content !== 'string' || !Array.isArray(q.options) ||
          !['multiple_choice', 'true_false', 'short_answer'].includes(q.type ?? 'multiple_choice')) return false;
      ids.add(q.id);
      if (q.options.some((o: any) => !o || !['A','B','C','D'].includes(o.key) || typeof o.content !== 'string')) return false;
      if (q.subItems !== undefined && (!Array.isArray(q.subItems) || q.subItems.some((o: any) =>
        !o || !['a','b','c','d'].includes(o.key) || typeof o.content !== 'string'))) return false;
      if (q.acceptedAnswers !== undefined && (!Array.isArray(q.acceptedAnswers) || q.acceptedAnswers.some((a: unknown) => typeof a !== 'string'))) return false;
    }
    return reviewExamQuestions(value).invalidCount === 0;
  } catch { return false; }
}
