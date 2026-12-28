import {describe,it,expect} from 'vitest';
import katex from 'katex';
import {normalizeMathFormulas} from '../src/parser/mathConverter';
describe('preserve explicitly delimited math',()=>{
  const samples=["$10^3 + 10^2$","$v = \\frac{1}{2} \\omega$","$x = 2\\pi \\sqrt{3}$","$$E = mc^2 + 10^3$$","$\\Omega + 1$"];
  it('does not insert nested delimiters inside valid LaTeX',()=>{
    for(const value of samples){
      const output=normalizeMathFormulas(value);expect(output).toBe(value);
      const delim=value.startsWith('$$')?2:1;
      expect(()=>katex.renderToString(output.slice(delim,-delim),{throwOnError:true})).not.toThrow();
    }
  });
  it('converts Word LaTeX delimiters and retains chemistry sanitation',()=>{
    expect(normalizeMathFormulas("\\[\\frac{1}{2}\\]")).toBe("$$\\frac{1}{2}$$");
    expect(normalizeMathFormulas("$\\text{CO_2}$")).toBe("$\\mathrm{CO_2}$");
  });
});
