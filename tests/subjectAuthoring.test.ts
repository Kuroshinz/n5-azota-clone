import {describe,it,expect} from 'vitest';
import {AUTHORING_SUBJECTS} from '../src/utils/authoringSubjects';
import {parseExamText} from '../src/parser/examParser';

describe('specialized authoring examples',()=>{
  it.each(AUTHORING_SUBJECTS)('parses $label without missing answers',subject=>{
    const exam=parseExamText(subject.sample);
    expect(exam.questions).toHaveLength(2);
    expect(exam.questions[0].correctAnswer).toBe(subject.id==='english'?'C':'A');
    expect(exam.questions[0].options).toHaveLength(4);
    if(subject.id==='english')expect(exam.questions[1].correctAnswer).toBe('B');
    else expect(exam.questions[1].acceptedAnswers?.length).toBeGreaterThan(0);
  });
  it('preserves physical and chemical formula content',()=>{
    const physics=parseExamText(AUTHORING_SUBJECTS.find(s=>s.id==='physics')!.sample).questions;
    expect(physics[0].content).toContain('\\cos');
    expect(physics[0].options[0].content).toContain('\\mathrm{cm}');
    const chemistry=parseExamText(AUTHORING_SUBJECTS.find(s=>s.id==='chemistry')!.sample).questions;
    expect(chemistry[0].options[0].content).toContain('Ca(OH)_2');
  });
  it('recognizes English numbered questions and parenthesized options',()=>{
    const exam=parseExamText('1. Choose the noun.\n(A) Run\n(B) Book\n(C) Quickly\n(D) Happy\nAnswer: B\n2. Choose a color.\n(A) Red\n(B) Read\n(C) Run\n(D) Rest\nANSWER KEY: 2 A');
    expect(exam.questions).toHaveLength(2);
    expect(exam.questions.map(q=>q.correctAnswer)).toEqual(['B','A']);
  });
  it('recognizes Q-number headings',()=>{
    expect(parseExamText('Q1. Select a word.\n(A) Go\n*(B) Went\n(C) Gone\n(D) Going').questions[0].correctAnswer).toBe('B');
  });
  it('does not treat a physics unit as a true/false answer marker',()=>{
    const q=parseExamText('Câu 1: Xét các phát biểu đúng sai.\na) Vận tốc 10 m/s\nb) Tần số tăng [Đúng]\nc) Chu kỳ giảm [Sai]\nd) Biên độ được giữ nguyên [Đúng]').questions[0];
    expect(q.subItems?.length).toBe(4);
    expect(q.subItems?.[0].correctAnswer).toBeUndefined();
    expect(q.subItems?.[1].correctAnswer).toBe(true);
  });
  it('flags conflicting explicit and table answer evidence for review',()=>{
    const first='Câu 1: Question\n*A. First\nB. Second\nBẢNG ĐÁP ÁN:\n1 B';
    expect(parseExamText(first).questions[0].correctAnswer).toBeUndefined();
    expect(parseExamText(first.replace('*A.','A.').replace('BẢNG ĐÁP ÁN:', 'Đáp án: A\nBẢNG ĐÁP ÁN:')).questions[0].correctAnswer).toBeUndefined();
  });
});
