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
        }
        break;
    }
    return messages;
  });

  return {
    issues,
    invalidCount: issues.filter((messages) => messages.length > 0).length,
    totalScore: questions.reduce((sum, question) => sum + (Number.isFinite(question.score) ? question.score : 0), 0),
  };
}
