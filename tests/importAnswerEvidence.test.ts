import { describe, expect, it } from 'vitest';
import { parseExamText } from '../src/parser/examParser';
import { reviewExamQuestions } from '../src/utils/examReview';

const parse = (text: string) => parseExamText(text).questions;

describe('import answer evidence', () => {
  it('preserves the selected answer when a source option label is missing', () => {
    const [q] = parse('Câu 1: Chọn đáp án\nA. One\n*C. Three\nD. Four');
    expect(q.options[1]).toEqual({ key: 'B', content: 'Three' });
    expect(q.correctAnswer).toBe('B');
  });

  it('keeps conflicting marked and explicit choices unresolved for review', () => {
    const questions = parse('### **Câu 1:** Chọn đáp án\n*A. One\nB. Two\nC. Three\nD. Four\nĐáp án: B');
    expect(questions[0].content).toBe('Chọn đáp án');
    expect(questions[0].correctAnswer).toBeUndefined();
    expect(reviewExamQuestions(questions).invalidCount).toBe(1);
  });

  it('does not substitute positional values for a missing question number in the key', () => {
    const [q] = parse('Câu 22: Chọn đáp án\nA. One\nB. Two\nC. Three\nD. Four\nBẢNG ĐÁP ÁN:\n1.B');
    expect(q.correctAnswer).toBeUndefined();
  });

  it('leaves repeated question numbers unresolved when a table is ambiguous', () => {
    const questions = parse('Câu 1: First\nA. One\nB. Two\nCâu 1: Second\nA. Three\nB. Four\nBẢNG ĐÁP ÁN:\n1.B');
    expect(questions.map(q => q.correctAnswer)).toEqual([undefined, undefined]);
  });

  it('keeps a conflicting table answer unresolved', () => {
    const [q] = parse('Câu 1: First\nA. One\nB. Two\nBẢNG ĐÁP ÁN:\n1.A 1.B');
    expect(q.correctAnswer).toBeUndefined();
  });

  it('preserves ordinary true/false statement suffixes without reading them as answers', () => {
    const [q] = parse('Câu 1: Kiểm tra\na) Windows\nb) Linux\nc) Nội dung đúng\nd) Nội dung sai');
    expect(q.subItems?.map(item => item.content)).toEqual(['Windows', 'Linux', 'Nội dung đúng', 'Nội dung sai']);
    expect(q.subItems?.every(item => item.correctAnswer === undefined)).toBe(true);
  });

  it('leaves conflicting inline and external true/false answers unresolved', () => {
    const [q] = parse('Câu 1: Kiểm tra\na) Một [ĐÚNG]\nb) Hai [SAI]\nc) Ba [ĐÚNG]\nd) Bốn [SAI]\nĐáp án: a) S, b) S, c) Đ, d) S');
    expect(q.subItems?.map(item => item.correctAnswer)).toEqual([undefined, false, true, false]);
  });
});
