import {describe,it,expect} from 'vitest';
import {splitMarkdownImages} from '../src/parser/markdownImages';
import {normalizeMathFormulas,hasFormulaOrCharacterIssue} from '../src/parser/mathConverter';
import {convertDocxHtmlToExamText} from '../src/parser/wordExtractor';
import {parseExamText} from '../src/parser/examParser';

describe('opaque image payloads in exam content',()=>{
  const image='![Hình vẽ](data:image/png;base64,AAAA/H2O/AAAA)';
  it('preserves URI bytes while normalizing adjacent chemistry',()=>{
    const input='CO2 '+image+' H2O';
    expect(normalizeMathFormulas(input)).toBe('$\\mathrm{CO_2}$ '+image+' $\\mathrm{H_2O}$');
    expect(hasFormulaOrCharacterIssue(image)).toBe(false);
    expect(hasFormulaOrCharacterIssue(input)).toBe(true);
  });
  it('handles multiple images, nested URL parentheses and malformed markup',()=>{
    const svg='![svg](data:image/svg+xml;utf8,%3Csvg%3Etranslate(1,2)%3C%2Fsvg%3E)';
    const parts=splitMarkdownImages('Before '+svg+' '+image+'\n![bad](unfinished');
    expect(parts.filter(p=>p.kind==='image').map(p=>p.value)).toEqual([svg,image]);
    expect(parts.map(p=>p.value).join('')).toBe('Before '+svg+' '+image+'\n![bad](unfinished');
    expect(normalizeMathFormulas(svg)).toBe(svg);
  });
  it('preserves the exact image during DOCX conversion and subsequent question parsing',()=>{
    const src='data:image/png;base64,AAAA/H2O/AAAA';
    const result=convertDocxHtmlToExamText('<p>Câu 1: CO2 <img src="'+src+'"></p><p>*A. H2O</p><p>B. Sai</p>');
    expect(result.text).toContain(image);
    const questions=parseExamText(result.text).questions;
    expect(questions).toHaveLength(1);
    expect(questions[0].content).toContain(image);
    expect(questions[0].correctAnswer).toBe('A');
  });
});
