import {describe,it,expect} from 'vitest';
import {parseExamText} from '../src/parser/examParser';
const question=(n:number)=>'Câu '+n+': QA question '+n+'\nA. Choice A\nB. Choice B';
const answers=(source:string)=>parseExamText(source).questions.map(q=>q.correctAnswer);

describe('scoped answer tables preserve questions and answer identity',()=>{
  it('retains later questions after an intermediate answer table',()=>{
    const source=question(1)+'\nBẢNG ĐÁP ÁN:\n1 B\n'+question(1)+'\nANSWER KEY: 1 A';
    const exam=parseExamText(source);
    expect(exam.questions.length).toBe(2);
    expect(exam.questions.map(q=>q.correctAnswer)).toEqual(['B','A']);
    expect(exam.questions.map(q=>q.options[1].content)).toEqual(['Choice B','Choice B']);
  });
  it('preserves question-prefixed table rows without phantom questions',()=>{
    const source=question(1)+'\n'+question(2)+'\nBẢNG ĐÁP ÁN:\nCâu 1: B\nCâu 2: A';
    expect(answers(source)).toEqual(['B','A']);
  });
  it('does not guess a position for mismatched printed numbering',()=>{
    expect(answers(question(10)+'\n'+question(11)+'\nBẢNG ĐÁP ÁN:\n1 B 2 A')).toEqual([undefined,undefined]);
  });
  it('does not apply ambiguous repeated printed numbering within one group',()=>{
    expect(answers(question(1)+'\n'+question(1)+'\nBẢNG ĐÁP ÁN:\n1 B')).toEqual([undefined,undefined]);
  });
  it('does not use conflicting duplicate entries but accepts identical repeats',()=>{
    expect(answers(question(1)+'\n'+question(2)+'\nBẢNG ĐÁP ÁN:\n1 A 1 B 2 B 2 B')).toEqual([undefined,'B']);
  });
  it('keeps explicit marked answer in otherwise ambiguous group',()=>{
    expect(answers(question(1).replace('B. Choice B','*B. Choice B')+'\n'+question(1)+'\nBẢNG ĐÁP ÁN:\n1 A')).toEqual(['B',undefined]);
  });
});
