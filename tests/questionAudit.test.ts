import { expect, it } from 'vitest';
import { auditQuestions, matchesQuestion } from '../src/utils/questionAudit';
import type { Question } from '../src/types/exam';

const q: Question = {id:1,content:'Động năng',rawText:'',score:1,correctAnswer:'A',
  options:[{key:'A',content:'Vật lý'},{key:'B',content:'Toán'}]};
it('reports conflicting keys with the displayed number, ignoring extra whitespace', () => {
  const notes = auditQuestions([q, {...q, content:' Động  năng ',id:7,correctAnswer:'B'}]);
  expect(notes[0][0]).toContain('câu 2');
  expect(notes[1][0]).toContain('đáp án khác nhau');
});
it('distinguishes different options, case-sensitive units and listening tracks', () => {
  expect(auditQuestions([q,{...q,audioUrl:'a'}, {...q,options:[]},
    {...q,content:'mA'}, {...q,content:'MA'}]).flat()).toHaveLength(0);
});
it('finds repeated options and does not mutate questions', () => {
  const duplicate = {...q, options:[q.options[0], {...q.options[1],content:'Vật lý'}]};
  expect(auditQuestions([duplicate])[0][0]).toContain('phương án');
  expect(duplicate.options).toHaveLength(2);
});
it('searches by Vietnamese text or exact position', () => {
  expect(matchesQuestion(q,4,'dong nang')).toBe(true);
  expect(matchesQuestion(q,4,'vat ly')).toBe(true);
  expect(matchesQuestion(q,4,'#5')).toBe(true);
  expect(matchesQuestion(q,4,'#1')).toBe(false);
});
