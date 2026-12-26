import {describe,it,expect} from 'vitest';
import {normalizeInlineChoiceLines,parseExamText} from '../src/parser/examParser';

describe('large structured exam text remains lossless',()=>{
  it('leaves overlong inline marker sequences unchanged',()=>{
    const line='A. one B. two C. three D. four '+ ' A. extra '.repeat(50_000);
    expect(normalizeInlineChoiceLines(line)===line).toBe(true);
    expect(normalizeInlineChoiceLines('A. one B. two C. three D. four')).toBe('A. one\nB. two\nC. three\nD. four');
  });
  it('preserves wide Markdown rows and recognizes only the actual choices',()=>{
    const row='| Table '+ '  A. fake  b) false |'.repeat(12_000);
    const result=parseExamText('Câu 1: QA table\n'+row+'\n*A. Correct\nB. Wrong');
    expect(result.questions.length).toBe(1);
    const q=result.questions[0];
    expect(q.type).toBe('multiple_choice');expect(q.correctAnswer).toBe('A');
    expect(q.options?.map(x=>x.content)).toEqual(['Correct','Wrong']);
    expect(q.content.includes(row)).toBe(true);
  },10_000);
  it('still recognizes chapter heading preceding a question, not a real Bài question',()=>{
    const source='Bài 1: Giới thiệu\nCâu 1: One\n*A. yes\nB. no\nBài 2: Two\nA. no\n*B. yes\nCâu 1: Three\n*A. yes\nB. no';
    const q=parseExamText(source).questions;
    expect(q.length).toBe(3);
    expect(q.map(x=>x.correctAnswer)).toEqual(['A','B','A']);
  });
});
