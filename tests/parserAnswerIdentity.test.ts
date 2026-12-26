import {describe,it,expect} from 'vitest';
import {parseExamText} from '../src/parser/examParser';
import {reviewExamQuestions} from '../src/utils/examReview';
const parse=(body:string)=>parseExamText('Câu 1: QA question\n'+body).questions[0];

describe('imported MC answer follows the source option identity',()=>{
  it.each(['B. Incorrect\n*C. Correct','B. Incorrect\nC. Correct\nĐáp án: C','B. Incorrect\nC. Correct\nBẢNG ĐÁP ÁN\n1 C'])('maps nonconsecutive source labels before normalizing: %s',body=>{
    const q=parse(body);
    expect(q.options.map(o=>[o.key,o.content])).toEqual([['A','Incorrect'],['B','Correct']]);
    expect(q.correctAnswer).toBe('B');
  });
  it('preserves the marked option despite source reordering',()=>{
    const q=parse('A. Incorrect\n*D. Correct\nC. Other');
    expect(q.options.map(o=>o.key)).toEqual(['A','B','C']);
    expect(q.correctAnswer).toBe('B');
  });
  it.each(['A. One\n*B. Two\n*C. Three','*A. One\nB. Two\nĐáp án: B','A. One\nB. Two\nB. Three\nĐáp án: B','A. One\nB. Two\nĐáp án: D'])('requires review rather than guessing: %s',body=>{
    const q=parse(body);
    expect(q.correctAnswer).toBeUndefined();
    expect(reviewExamQuestions([q]).issues[0]).toContain('Chưa chọn phương án đúng.');
  });
});
