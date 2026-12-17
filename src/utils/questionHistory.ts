import type { Question } from '../types/exam';
import { distributeExamScores } from '../parser/examParser';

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

export function duplicateQuestion(questions: Question[], index: number, nextId = questions.reduce((highest, item) => Math.max(highest, item.id), 0) + 1): Question[] {
  const question = questions[index];
  if (!question) return questions;
  const duplicate: Question = {
    ...question,
    id: nextId,
    options: question.options.map(option => ({ ...option })),
    subItems: question.subItems?.map(item => ({ ...item })),
    acceptedAnswers: question.acceptedAnswers ? [...question.acceptedAnswers] : undefined,
  };
  return [...questions.slice(0, index + 1), duplicate, ...questions.slice(index + 1)];
}

/** Position is presentation only: IDs identify answers and must not change when rows move. */
export function moveQuestion(questions: Question[], from: number, to: number): Question[] {
  if (from === to || from < 0 || to < 0 || from >= questions.length || to >= questions.length) return questions;
  const next = [...questions];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Never recycle a question ID during an editing session, including after undo/delete. */
export function createQuestionIdAllocator(questions: Question[], floor = Date.now()): () => number {
  let highest = questions.reduce((max, question) => Math.max(max, question.id), floor);
  return () => ++highest;
}

export function importQuestionsWithFreshIds(questions: Question[], imported: Question[], mode: 'replace' | 'append', allocate: () => number, redistribute = false): Question[] {
  const fresh = imported.map(question => ({ ...question, id: allocate() }));
  const combined = mode === 'replace' ? fresh : [...questions, ...fresh];
  if (!redistribute) return combined;
  const scores = distributeExamScores(combined.length, 10);
  return combined.map((question, index) => ({ ...question, score: scores[index] }));
}
