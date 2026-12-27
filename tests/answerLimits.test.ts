import {describe,expect,it} from 'vitest';
import {MAX_ANSWER_TEXT_CHARS,answerTextTooLong,oversizedAnswerIds,withAnswer,answerCountTooHigh,MAX_ANSWER_COUNT} from '../src/utils/answerLimits';
import {validAnswerMap,readStoredAnswers} from '../src/server/submissionPayload';

describe('answer text boundary',()=>{
  it('uses the same existing UTF-16 size limit on client and server',()=>{
    expect(MAX_ANSWER_TEXT_CHARS).toBe(16384);
    for(const text of ['á'.repeat(16384),'😀'.repeat(8192),'á'.repeat(16385),'😀'.repeat(8193)]){
      expect(answerTextTooLong(text)).toBe(!validAnswerMap({1:text}));
    }
  });
  it('identifies only oversized answers without modifying any bytes, including historical reads',()=>{
    const answers={1:'A',2:'á'.repeat(16385),3:{a:false},4:'😀'.repeat(8193)};
    expect(oversizedAnswerIds(answers)).toEqual([2,4]);
    expect(readStoredAnswers(JSON.stringify(answers))).toEqual({answers});
    expect(oversizedAnswerIds({...answers,2:'12',4:'-3/4'})).toEqual([]);
  });
});

describe('explicit answer clearing',()=>{
  it('removes only the selected entry without mutating the source, including false and blank legacy values',()=>{
    const original={1:'A',2:{a:false},3:''};
    expect(withAnswer(original,2,undefined)).toEqual({1:'A',3:''});
    expect(withAnswer(original,3,'')).toEqual({1:'A',2:{a:false}});
    expect(original).toEqual({1:'A',2:{a:false},3:''});
  });
  it('matches the existing transport answer count and clears rather than silently trimming oversized historic sheets',()=>{
    const answers=Object.fromEntries(Array.from({length:MAX_ANSWER_COUNT+1},(_,i)=>[i+1,'A']));
    expect(answerCountTooHigh(answers)).toBe(true);
    expect(validAnswerMap(answers)).toBe(false);
    const reduced=withAnswer(answers,5001,undefined);
    expect(answerCountTooHigh(reduced)).toBe(false);
    expect(validAnswerMap(reduced)).toBe(true);
    expect(Object.keys(answers)).toHaveLength(5001);
  });
});
