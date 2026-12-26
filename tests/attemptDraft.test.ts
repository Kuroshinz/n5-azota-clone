import { expect, it } from 'vitest';
import { draftKey, questionOrder, readAttempt, secondsLeft } from '../src/utils/attemptDraft';
import type { Question } from '../src/types/exam';

const questions: Question[] = [1,2].map(id => ({
  id, content: 'Test', rawText: '', score: 1, options: [{key:'A', content:'1'}, {key:'B', content:'2'}]
}));
const saved = { attemptId: '12345678-1234-1234-1234-123456789abc', deadline: 50000,
  answers: {1:'B'}, flags: [2], order: questionOrder([...questions].reverse()), current: 1, mode: 'single' };
saved.order[0].options.reverse();

it('keeps question and option order while using the current exam content', () => {
  const draft = readAttempt(JSON.stringify(saved), questions, 60, 0);
  expect(draft?.ordered[0].id).toBe(2);
  expect(draft?.ordered[0].options[0].key).toBe('B');
  expect(draft?.saved).toEqual(saved);
});
it('rejects damaged drafts and foreign question IDs', () => {
  expect(readAttempt('{',questions,60,0)).toBeNull();
  for (const bad of [{answers:{1:'Z'}},{flags:[3]},{order:[saved.order[0],saved.order[0]]},{current:2}])
    expect(readAttempt(JSON.stringify({...saved,...bad}),questions,60,0)).toBeNull();
});
it('keeps wall-clock time, clamps shorter exams and expires old data', () => {
  expect(secondsLeft(50000, 49500)).toBe(1);
  expect(secondsLeft(50000, 70000)).toBe(0);
  expect(readAttempt(JSON.stringify(saved), questions, 10, 1000)?.saved.deadline).toBe(11000);
  expect(readAttempt(JSON.stringify(saved), questions, 60, 90000000)).toBeNull();
});
it('separates users, practice and revised exams', async () => {
  const key = await draftKey('test','student-one',false,questions);
  expect(key).not.toContain('student-one');
  expect(await draftKey('test','student-two',false,questions)).not.toBe(key);
  expect(await draftKey('test','student-one',true,questions)).not.toBe(key);
  expect(await draftKey('test','student-one',false,questions.slice(1))).not.toBe(key);
});

it('restores listening counts per question without discarding old or damaged answer sheets', () => {
  const listening = questions.map((q,i)=>({...q,audioUrl:'https://example.invalid/qa.wav',audioPlayLimit:i===0?2:0}));
  expect(readAttempt(JSON.stringify(saved),listening,60,0)?.saved.audioPlays).toBeUndefined();
  const valid=readAttempt(JSON.stringify({...saved,audioPlays:{1:1,2:9,3:2}}),listening,60,0);
  expect(valid?.saved.audioPlays).toEqual({1:1});
  expect(valid?.saved.answers).toEqual(saved.answers);
  for(const bad of [null,[],{1:-1},{1:'1'},{1:1.5}]){
    const recovered=readAttempt(JSON.stringify({...saved,audioPlays:bad}),listening,60,0);
    expect(recovered?.saved.audioPlays).toEqual({});
    expect(recovered?.saved.answers).toEqual(saved.answers);
  }
  expect(readAttempt(JSON.stringify({...saved,audioPlays:{1:100}}),listening,60,0)?.saved.audioPlays).toEqual({1:2});
});
