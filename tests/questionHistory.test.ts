import { describe, expect, it } from 'vitest';
import type { Question } from '../src/types/exam';
import { startQuestionHistory, recordQuestionEdit, undoQuestionEdit, redoQuestionEdit, duplicateQuestion, moveQuestion, createQuestionIdAllocator, importQuestionsWithFreshIds } from '../src/utils/questionHistory';

const q: Question = {
  id: 9, type:'multiple_choice', content:'Câu hỏi', rawText:'', score: 2,
  options:[{key:'A',content:'Một'},{key:'B',content:'Hai'}], correctAnswer:'B',
  explanation:'Giải thích', audioUrl:'https://example.org/audio', audioPlayLimit:2,
};

describe('Reviewed question history', () => {
  it('restores deleted questions, order and answer changes', () => {
    let history = startQuestionHistory([q]);
    history = recordQuestionEdit(history, duplicateQuestion(history.current, 0));
    const duplicated = history.current;
    history = recordQuestionEdit(history, [{ ...duplicated[1], correctAnswer:'A' }]);
    history = undoQuestionEdit(history);
    expect(history.current).toEqual(duplicated);
    history = undoQuestionEdit(history);
    expect(history.current).toEqual([q]);
    expect(redoQuestionEdit(history).current).toEqual(duplicated);
  });

  it('clears redo on a new edit and keeps source resets isolated', () => {
    let history = recordQuestionEdit(startQuestionHistory([q]), []);
    history = undoQuestionEdit(history);
    history = recordQuestionEdit(history, [{ ...q, score: 3 }]);
    expect(history.future).toHaveLength(0);
    expect(redoQuestionEdit(history)).toBe(history);
    expect(startQuestionHistory([]).past).toHaveLength(0);
  });

  it('bounds the history and ignores the identical array', () => {
    let history = startQuestionHistory([q]);
    for (let i=0; i<45; i++) history = recordQuestionEdit(history, [{...q,score:i+1}]);
    expect(history.past).toHaveLength(40);
    expect(recordQuestionEdit(history, history.current)).toBe(history);
  });

  it('copies question fields, assigns a unique ID and isolates nested arrays', () => {
    const original: Question = { ...q, subItems:[{key:'a',content:'Ý a',correctAnswer:false}], acceptedAnswers:['1'] };
    const rows = duplicateQuestion([original,{...q,id:20}], 0);
    expect(rows.map(row=>row.id)).toEqual([9,21,20]);
    expect(rows[1]).toEqual({...original,id:21});
    rows[1].options[0].content = 'Khác';
    rows[1].subItems![0].content = 'Ý khác';
    rows[1].acceptedAnswers!.push('2');
    expect(original.options[0].content).toBe('Một');
    expect(original.subItems![0].content).toBe('Ý a');
    expect(original.acceptedAnswers).toEqual(['1']);
    expect(duplicateQuestion(rows,99)).toBe(rows);
  });
});

describe('Stable identity in saved exam editing', () => {
  it('moves questions without rewriting their identities or source text', () => {
    const rows = [{...q,rawText:'Question 1: A'}, {...q,id:20,rawText:'Question 2: B'}];
    const moved = moveQuestion(rows,0,1);
    expect(moved).toEqual([rows[1], rows[0]]);
    expect(rows[0].id).toBe(9);
    expect(moveQuestion(rows,0,9)).toBe(rows);
  });
  it('allocates fresh IDs even after deleting or undoing newly inserted questions', () => {
    const rows = [q,{...q,id:20}];
    const allocate = createQuestionIdAllocator(rows,10);
    const duplicated = duplicateQuestion(rows,0,allocate());
    expect(duplicated.map(x=>x.id)).toEqual([9,21,20]);
    const appended = importQuestionsWithFreshIds(rows,[q,q], 'append', allocate);
    expect(appended.map(x=>x.id)).toEqual([9,20,22,23]);
    const replaced = importQuestionsWithFreshIds(appended,[q], 'replace', allocate);
    expect(replaced.map(x=>x.id)).toEqual([24]);
    expect(allocate()).toBe(25);
  });
});

describe('Import score consistency', () => {
  it('redistributes every row after appending when requested, without changing existing identities', () => {
    const existing = [{...q,id:9,score:4},{...q,id:20,score:6}];
    const imported = [{...q,score:10}];
    const result = importQuestionsWithFreshIds(existing, imported, 'append', createQuestionIdAllocator(existing,20), true);
    expect(result.map(x=>x.id)).toEqual([9,20,21]);
    expect(result.map(x=>x.score)).toEqual([3.34,3.33,3.33]);
    expect(existing.map(x=>x.score)).toEqual([4,6]);
  });
  it('keeps all individual scores if redistribution is disabled', () => {
    const existing = [{...q,score:4}];
    const result = importQuestionsWithFreshIds(existing,[{...q,score:2}],'append',createQuestionIdAllocator(existing,9),false);
    expect(result.map(x=>x.score)).toEqual([4,2]);
  });
  it('redistributes replacement rows without modifying the existing or imported source', () => {
    const imported = [{...q,score:2},{...q,score:3}];
    const result = importQuestionsWithFreshIds([q],imported,'replace',createQuestionIdAllocator([q],9),true);
    expect(result.map(x=>x.score)).toEqual([5,5]);
    expect(imported.map(x=>x.score)).toEqual([2,3]);
  });
});
