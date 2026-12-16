import type { Question } from '../types/exam';

type Answer = string | Partial<Record<'a' | 'b' | 'c' | 'd', boolean>> | undefined;

export function missingParts(q: Question, answer: Answer) {
  if (q.type !== 'true_false') return [];
  return (q.subItems ?? []).filter(item =>
    !answer || typeof answer !== 'object' || typeof answer[item.key] !== 'boolean'
  ).map(item => item.key);
}

export function isComplete(q: Question, answer: Answer) {
  if (q.type === 'true_false') return !!q.subItems?.length && !missingParts(q, answer).length;
  return typeof answer === 'string' && answer.trim().length > 0;
}
