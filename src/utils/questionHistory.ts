import type { Question } from '../types/exam';

export interface QuestionHistory {
  past: Question[][];
  current: Question[];
  future: Question[][];
}

const MAX_HISTORY = 40;

export function startQuestionHistory(questions: Question[]): QuestionHistory {
  return { past: [], current: questions, future: [] };
}

export function recordQuestionEdit(history: QuestionHistory, questions: Question[]): QuestionHistory {
  if (history.current === questions) return history;
  return {
    past: [...history.past, history.current].slice(-MAX_HISTORY),
    current: questions,
    future: [],
  };
}

export function undoQuestionEdit(history: QuestionHistory): QuestionHistory {
  if (!history.past.length) return history;
  return {
    past: history.past.slice(0, -1),
    current: history.past[history.past.length - 1],
    future: [history.current, ...history.future],
  };
}

export function redoQuestionEdit(history: QuestionHistory): QuestionHistory {
  if (!history.future.length) return history;
  return {
    past: [...history.past, history.current].slice(-MAX_HISTORY),
    current: history.future[0],
    future: history.future.slice(1),
  };
}

export function duplicateQuestion(questions: Question[], index: number): Question[] {
  const question = questions[index];
  if (!question) return questions;
  const nextId = questions.reduce((highest, item) => Math.max(highest, item.id), 0) + 1;
  const duplicate: Question = {
    ...question,
    id: nextId,
    options: question.options.map(option => ({ ...option })),
    subItems: question.subItems?.map(item => ({ ...item })),
    acceptedAnswers: question.acceptedAnswers ? [...question.acceptedAnswers] : undefined,
  };
  return [...questions.slice(0, index + 1), duplicate, ...questions.slice(index + 1)];
}
