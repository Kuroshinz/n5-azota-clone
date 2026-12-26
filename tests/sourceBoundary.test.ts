import {describe,it,expect} from 'vitest';
import {normalizeMathFormulas,sanitizeLatexFormula,hasFormulaOrCharacterIssue} from '../src/parser/mathConverter';
import {checkSourceEdit,MAX_DOCUMENT_TEXT_CHARS} from '../src/parser/documentLimits';

describe('large source and chemistry normalization',()=>{
 it('retains exact text and chemistry normalization across thousands of tokens',()=>{
   const line='H2O + CO2;\n';
   const result=normalizeMathFormulas(line.repeat(10000));
   expect(result===normalizeMathFormulas(line).repeat(10000)).toBe(true);
   expect(result).toContain('$\\mathrm{H_2O}$');
 });
 it('handles context within math and command arguments without changing opaque images',()=>{
   const image='![QA](data:image/png;base64,AAAA/H2O/AAAA)';
   expect(normalizeMathFormulas('CO2 '+image+' H2O')).toBe('$\\mathrm{CO_2}$ '+image+' $\\mathrm{H_2O}$');
   expect(sanitizeLatexFormula('\\mathrm{H_2O} + CO2')).toBe('\\mathrm{H_2O} + \\mathrm{CO_2}');
   expect(hasFormulaOrCharacterIssue(image)).toBe(false);
 });
 it('rejects growth beyond cap, permits an existing oversized draft to shrink',()=>{
   expect(()=>checkSourceEdit(10,MAX_DOCUMENT_TEXT_CHARS+1)).toThrow(/8 triệu/);
   expect(()=>checkSourceEdit(MAX_DOCUMENT_TEXT_CHARS+2,MAX_DOCUMENT_TEXT_CHARS+1)).not.toThrow();
   expect(()=>checkSourceEdit(10,MAX_DOCUMENT_TEXT_CHARS)).not.toThrow();
 });
});
