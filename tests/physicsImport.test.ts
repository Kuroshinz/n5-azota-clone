import { describe, expect, it } from 'vitest';
import katex from 'katex';
import JSZip from 'jszip';
import { normalizeMathFormulas, splitNormalizedMath } from '../src/parser/mathConverter';
import { convertDocxHtmlToExamText, extractTextAndImagesFromDocx } from '../src/parser/wordExtractor';
import { parseExamText } from '../src/parser/examParser';
import { cleanPdfExamText } from '../src/parser/pdfTextCleanup';
import { auditQuestions } from '../src/utils/questionAudit';

function assertRenderable(text: string) {
  expect(normalizeMathFormulas(text)).toBe(text);
  splitNormalizedMath(text).forEach((chunk,i) => {
    if (i%2===0) return;
    const n=chunk.startsWith('$$')?2:1;
    expect(()=>katex.renderToString(chunk.slice(n,-n), {throwOnError:true,displayMode:n===2})).not.toThrow();
  });
}

describe('Physics import and formula regressions', () => {
  it('repairs the saved legacy formula without consuming the Vietnamese stem', () => {
    const text=normalizeMathFormulas('Một vật dao động theo phương trình $x = 6cos(4πt - \\pi/3) (cm). Biên độ và tần số góc của vật lần lượt là$');
    expect(text).toContain('$x = 6\\cos(4\\pi t - \\pi/3) (cm)$. Biên độ và tần số góc của vật lần lượt là');
    assertRenderable(text);
  });

  it('preserves scripts, Greek variables and separate mathematical fragments', () => {
    const text=normalizeMathFormulas('v₀ = 3 m/s, $W = \\frac{1}{2}kA²$, 4π rad/s, $f_1$ $f_2$');
    expect(text).toContain('$v_{0}$');
    expect(text).toContain('kA^{2}');
    expect(text).toContain('4\\pi');
    expect(text).toContain('$f_1$ $f_2$');
    assertRenderable(text);
  });

  it('keeps roots and prose separate and retains the original operator', () => {
    const text=normalizeMathFormulas('T = 2pi*căn(m/k). Chọn câu đúng.');
    expect(text).toContain('2\\pi');
    expect(text).toContain('\\sqrt{\\frac{m}{k}}');
    expect(text).toContain('*');
    expect(text).toContain('. Chọn câu đúng.');
    assertRenderable(text);
  });

  it('detects Word answer labels, not underlined prose, and does not guess conflicts', () => {
    const imported=convertDocxHtmlToExamText('<p>Câu 1. <u>Chọn đáp án đúng</u>.</p><p>A. v<sub>0</sub></p><p><u>B.</u> x<sup>2</sup></p><p>C. 3</p><p>D. 4</p>').text;
    expect(imported).toContain('*B.');
    const parsed=parseExamText(imported);
    expect(parsed.questions).toHaveLength(1);
    expect(parsed.questions[0].correctAnswer).toBe('B');
    expect(parsed.questions[0].options?.[0].content).toContain('v_{0}');
    expect(parsed.questions[0].options?.[1].content).toContain('x^{2}');
    const conflict=convertDocxHtmlToExamText('<p>Câu 1. Chọn số.</p><p><u>A.</u> 1</p><p><u>B.</u> 2</p><p>C. 3</p><p>D. 4</p>').text;
    expect(parseExamText(conflict).questions[0].correctAnswer).toBeUndefined();
  });

  it('reads an actual DOCX underline through Mammoth', async () => {
    const zip=new JSZip();
    zip.file('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    zip.file('_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/document.xml','<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Câu 1. Tốc độ cực đại?</w:t></w:r></w:p><w:p><w:r><w:t>A. 1</w:t></w:r></w:p><w:p><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>B.</w:t></w:r><w:r><w:t xml:space="preserve"> 2</w:t></w:r></w:p><w:p><w:r><w:t>C. 3</w:t></w:r></w:p><w:p><w:r><w:t>D. 4</w:t></w:r></w:p></w:body></w:document>');
    const extracted=await extractTextAndImagesFromDocx(await zip.generateAsync({type:'arraybuffer'}));
    expect(parseExamText(extracted.rawText).questions[0].correctAnswer).toBe('B');
  });

  it('does not turn a PDF answer table into additional questions', () => {
    const clean=cleanPdfExamText('Câu 1: Tốc độ?\nA. 1\nB. 2\nC. 3\nD. 4\nBẢNG ĐÁP ÁN:\n1. B');
    expect(clean).toContain('1. B');
    const paper=parseExamText(clean);
    expect(paper.questions).toHaveLength(1);
    expect(paper.questions[0].correctAnswer).toBe('B');
  });

  it('flags unrenderable math in the review, without changing the answer', () => {
    const paper=parseExamText('Câu 1: Chọn công thức.\nA. $\\frac{x}$\nB. 2\nC. 3\nD. 4\nĐáp án: B');
    expect(auditQuestions(paper.questions)[0].some(w=>w.includes('công thức chưa hợp lệ'))).toBe(true);
    expect(paper.questions[0].correctAnswer).toBe('B');
  });
});

describe('Exam source fidelity',()=>{
  it('preserves negative distractors and raw physics formulas',()=>{
    const paper=parseExamText('Câu 1: Theo phương trình x = 6cos(4πt - π/3), chọn giá trị.\n*A. 6 cm\nB. -6 cm\nC. 3.10^8 m/s\nD. 5 cm');
    const q=paper.questions[0];
    expect(q.content).toContain('\\cos');
    expect(q.options[1].content).toBe('-6 cm');
    expect(q.options[2].content).toContain('\\times 10^{8}');
    for(const value of [q.content,...q.options.map(o=>o.content)])assertRenderable(value);
    expect(auditQuestions([q])[0]).toEqual([]);
  });
  it('keeps symbolic short answers exact and flags omitted illustrations',()=>{
    const q=parseExamText('PHẦN III. TRẢ LỜI NGẮN\nCâu 1. Như hình bên, tần số bằng bao nhiêu Hz?\nĐáp án: 10k').questions[0];
    expect(q.acceptedAnswers).toEqual(['10k']);
    const warnings=auditQuestions([q])[0];
    expect(warnings.some(w=>w.includes('chưa có ảnh'))).toBe(true);
    expect(warnings.some(w=>w.includes('biến chưa xác định'))).toBe(true);
  });
  it('preserves exact fractions and decimal alternatives without leading-number guesses',()=>{
    expect(parseExamText('Câu 1: Tỉ số?\nĐáp án: 1/2').questions[0].acceptedAnswers).toEqual(['1/2']);
    expect(parseExamText('Câu 1: Giá trị?\nĐáp án: -2,5').questions[0].acceptedAnswers).toEqual(['-2,5','-2.5']);
  });
  it('removes code fence tail and printed exam footer',()=>{
    const q=parseExamText('Câu 1: Giá trị?\nĐáp án: 340\n'+String.fromCharCode(96,96,96)+'[cite: 7, 8]').questions[0];
    expect(q.acceptedAnswers).toEqual(['340']);
    expect(q.content).not.toContain('cite');
    expect(cleanPdfExamText('Câu 1: QA\nMã đề 571       Trang 1/4\n-- 1 of 4 --\nCâu 2: QA')).not.toMatch(/Mã đề|of 4/);
  });
});
