import {describe,expect,it} from 'vitest';
import {submissionIdForAttempt} from '../src/server/examAttempt';
import {expectedSubmissionId,matchesSubmissionReceipt} from '../src/utils/submissionReceipt';

describe('exam receipt correlation',()=>{
  const exam='đề thi:1',attempt='7d605722-1784-45c1-b78a-27d18a4e33c6';
  it('agrees byte-for-byte with the server for guests and authenticated users',async()=>{
    for(const actor of [null,'account-1','tài khoản 😀']){
      const expected=submissionIdForAttempt(exam,actor,attempt);
      expect(await expectedSubmissionId(exam,actor,attempt)).toBe(expected);
      expect(await matchesSubmissionReceipt(exam,actor,attempt,expected)).toBe(true);
    }
  });
  it('rejects a valid-looking receipt for a different attempt, exam or actor',async()=>{
    const foreign=[
      submissionIdForAttempt(exam,'other',attempt),
      submissionIdForAttempt(exam+'2',null,attempt),
      submissionIdForAttempt(exam,null,'8d605722-1784-45c1-b78a-27d18a4e33c6'),
      'sub-'+'a'.repeat(64), 'preview-123',undefined,123
    ];
    for(const id of foreign)expect(await matchesSubmissionReceipt(exam,null,attempt,id)).toBe(false);
  });
});
