import {expect,it} from 'vitest';
import {encodeExamShareQr} from '../src/utils/examShareQr';

it('encodes the complete share URL deterministically with a four-module quiet zone',()=>{
  const one=encodeExamShareQr('https://zenoxexam.vercel.app/exam/code/K7XM-RT8P');
  expect(one.size).toBeGreaterThan(29);
  expect(one.path.startsWith('M4 4h1v1h-1z')).toBe(true);
  expect(one).toEqual(encodeExamShareQr('https://zenoxexam.vercel.app/exam/code/K7XM-RT8P'));
  expect(one.path).not.toEqual(encodeExamShareQr('https://zenoxexam.vercel.app/exam/code/K7XM-RT8Q').path);
});
it('refuses malformed share input without external fallback',()=>{
  for(const bad of ['javascript:alert(1)','/exam/code/K7XM-RT8P','https://a.test/exam/code/K7XM-RT8P?pin=x',
    'https://user:pass@a.test/exam/code/K7XM-RT8P','https://a.test/exam/other']){
    expect(()=>encodeExamShareQr(bad)).toThrow();
  }
});
