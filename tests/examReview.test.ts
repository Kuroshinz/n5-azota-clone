import { describe, expect, it } from 'vitest';
import { parseExamText } from '../src/parser/examParser';
import { calculateScore } from '../src/storage/examStorage';
import type { Question } from '../src/types/exam';
import { reviewExamQuestions } from '../src/utils/examReview';

describe('Exam creation review', () => {
  it('recognizes Markdown headings, list options, and bold answer labels', () => {
    const { questions } = parseExamText([
      '## Câu 1: Thủ đô Việt Nam?',
      '- A. Huế',
      '- B. Hà Nội',
      '**Đáp án: B**',
      '',
      '### **Câu 2:** Một nửa của 1 là bao nhiêu?',
      '**Đáp số:** 0,5',
    ].join('\n'));

    expect(questions).toHaveLength(2);
    expect(questions[0].correctAnswer).toBe('B');
    expect(questions[1].acceptedAnswers).toContain('0,5');
    expect(reviewExamQuestions(questions)).toMatchObject({ invalidCount: 0, totalScore: 10 });
  });

  it('flags answer keys that do not exist instead of assuming the first choice', () => {
    const { questions } = parseExamText('Câu 1: Chọn màu xanh.\nA. Xanh\nB. Đỏ\nĐáp án: D');
    expect(questions[0].correctAnswer).toBeUndefined();
    expect(reviewExamQuestions(questions).issues[0]).toContain('Chưa chọn phương án đúng.');
  });

  it('accepts decimals with a comma without treating a blank answer as correct', () => {
    const exam = parseExamText('Câu 1: Một nửa của 1 là bao nhiêu?\nĐáp số: 0,5');
    exam.questions[0].acceptedAnswers = ['0,5', ''];
    expect(calculateScore(exam, { 1: '0.5' }).score).toBe(10);
    expect(calculateScore(exam, { 1: '' }).score).toBe(0);
  });

  it('distinguishes a false answer from an unanswered statement and detects empty scores', () => {
    const question: Question = {
      id: 1,
      type: 'true_false',
      rawText: '',
      content: 'Kiểm tra các mệnh đề',
      options: [],
      subItems: [
        { key: 'a', content: 'Ý a', correctAnswer: false },
        { key: 'b', content: 'Ý b', correctAnswer: true },
        { key: 'c', content: 'Ý c', correctAnswer: false },
        { key: 'd', content: 'Ý d' },
      ],
      score: 0,
    };
    expect(reviewExamQuestions([question]).issues[0]).toEqual([
      'Điểm câu hỏi phải lớn hơn 0.',
      'Chưa đặt đáp án đúng/sai cho tất cả các ý.',
    ]);
    question.subItems![3].correctAnswer = false;
    question.score = 2;
    expect(reviewExamQuestions([question])).toMatchObject({ invalidCount: 0, totalScore: 2 });
  });
});
