import {it,expect} from 'vitest';import {parseExamText} from '../src/parser/examParser';import {normalizePdfInlineChoices} from '../src/parser/pdfTextCleanup';
it('does not repeatedly scan long non-marker whitespace runs',()=>{
 const run=' '.repeat(250_000);
 const q=parseExamText('Câu 1: QA'+run+'text\n*A. Yes\nB. No').questions[0];
 expect(q.content.includes(run)).toBe(true);expect(q.correctAnswer).toBe('A');
 const line='QA'+run+'text';expect(normalizePdfInlineChoices(line)===line).toBe(true);
},10_000);
it('preserves tab and newline option boundaries',()=>{
 const q=parseExamText('Câu 1: QA\n  A. Yes\t\t*B. No').questions[0];
 expect(q.options.map(x=>x.content)).toEqual(['Yes','No']);expect(q.correctAnswer).toBe('B');
});
