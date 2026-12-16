import { it, expect } from 'vitest';
import { isComplete, missingParts } from '../src/utils/answerProgress';
import type { Question } from '../src/types/exam';

const q: Question = { id: 9, type: 'true_false', content: '', score: 1, options: [], rawText: '',
  subItems: [{key: 'b', content: ''}, {key: 'd', content: ''}] };

it('counts false as answered and reports only missing parts in display order', () => {
  expect(missingParts(q, undefined)).toEqual(['b', 'd']);
  expect(missingParts(q, { b: false, a: true })).toEqual(['d']);
  expect(isComplete(q, { b: false })).toBe(false);
  expect(isComplete(q, { b: false, d: true })).toBe(true);
});
it('does not mark malformed answers or empty groups complete', () => {
  expect(isComplete(q, 'A')).toBe(false);
  expect(isComplete({ ...q, subItems: [] }, {})).toBe(false);
});
it('distinguishes blank answers from zero and multiple choice', () => {
  expect(isComplete({ ...q, type: 'short_answer' }, '   ')).toBe(false);
  expect(isComplete({ ...q, type: 'short_answer' }, '0')).toBe(true);
  expect(isComplete({ ...q, type: 'multiple_choice' }, 'B')).toBe(true);
});
