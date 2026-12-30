import {expect,it} from 'vitest';
import {cleanPdfExamText,normalizePdfInlineChoices} from '../src/parser/pdfTextCleanup';
import {activityView} from '../src/utils/activityView';

it('retains signed quantities and cleans reversed PDF footers',()=>{
  expect(cleanPdfExamText('Câu 1. -2 m/s\nTrang 1/4 - Mã đề 101\nCâu 2: -0,5 N')).toBe('Câu 1: -2 m/s\nCâu 2: -0,5 N');
});
it('separates squeezed PDF columns and retains the correct key and decimal commas',()=>{
  const source='Câu 4: Gia tốc? A. -1 *B. -2,5 C. 3 D. 4';
  const result='Câu 4: Gia tốc?\nA. -1\n*B. -2,5\nC. 3\nD. 4';
  expect(cleanPdfExamText(source)).toBe(result);
  expect(normalizePdfInlineChoices(result)).toBe(result);
  expect(normalizePdfInlineChoices('A. X B. Y')).toBe('A. X B. Y');
  expect(cleanPdfExamText('BẢNG ĐÁP ÁN\nA. 1 B. 2 C. 3 D. 4')).toBe('BẢNG ĐÁP ÁN\nA. 1 B. 2 C. 3 D. 4');
});
it('does not treat missing counts as inactivity or reorder the original data',()=>{
  const rows=[{}, {_count:{exams:1,submissions:2}}, {_count:{exams:0,submissions:0}}, {_count:{exams:0,submissions:7}}];
  const original=rows.slice();
  expect(activityView(rows,'unused','newest')).toEqual([rows[2]]);
  expect(activityView(rows,'submitted','submissions')).toEqual([rows[3],rows[1]]);
  expect(activityView(rows,'created','exams')).toEqual([rows[1]]);
  expect(activityView(rows,'empty','oldest')).toEqual([rows[2]]);
  expect(rows).toEqual(original);
});
