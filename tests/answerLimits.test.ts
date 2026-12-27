import {describe,expect,it} from 'vitest';
import {MAX_ANSWER_TEXT_CHARS,answerTextTooLong,oversizedAnswerIds} from '../src/utils/answerLimits';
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
