type LeaseBinding={examId:string;attemptId:string;examVersion:string;userId:string|null};
type AttemptLease=LeaseBinding&{success:true;attemptToken:string;serverNow:number;deadline:number};

/** Correlate the response before exposing any editable question. The server
 * still verifies the HMAC; this client check cannot authenticate a token. */
export function matchesAttemptLease(value:unknown,expected:LeaseBinding):value is AttemptLease {
  if(!value||typeof value!=='object')return false;
  const lease=value as Partial<AttemptLease>;
  if(lease.success!==true||lease.examId!==expected.examId||lease.attemptId!==expected.attemptId||
    lease.examVersion!==expected.examVersion||lease.userId!==expected.userId||
    typeof lease.attemptToken!=='string'||!/^\d{13}\.\d{13}\.[a-f0-9]{64}$/.test(lease.attemptToken)||
    !Number.isSafeInteger(lease.serverNow)||!Number.isSafeInteger(lease.deadline))return false;
  const [start,end]=lease.attemptToken.split('.').map(Number);
  return start===lease.serverNow&&end===lease.deadline&&end>=start&&end-start<=300*60_000;
}
