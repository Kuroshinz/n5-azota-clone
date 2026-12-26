import {describe, expect, it} from 'vitest';
import {mergeTrueFalseAnswer} from '../src/utils/trueFalseAnswer';

describe('true/false answer deltas', () => {
  it('keeps all previously answered parts including false', () => {
    const first=mergeTrueFalseAnswer(undefined,'a',false);
    const second=mergeTrueFalseAnswer(first,'b',true);
    expect(mergeTrueFalseAnswer(second,'c',false)).toEqual({a:false,b:true,c:false});
    expect(first).toEqual({a:false});
  });
  it('replaces only the selected part and handles a legacy string', () => {
    const partial=mergeTrueFalseAnswer('B','d',true);
    const updated=mergeTrueFalseAnswer(partial,'a',true);
    expect(mergeTrueFalseAnswer(updated,'d',false)).toEqual({a:true,d:false});
    expect(updated).toEqual({a:true,d:true});
  });
});
