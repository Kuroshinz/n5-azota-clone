type LeaseBinding={examId:string;attemptId:string;examVersion:string;userId:string|null};
export type AttemptPolicy={durationMinutes:number;shuffleQuestions:boolean;shuffleOptions:boolean;enableProctoring:boolean;maxViolations:number};
type AttemptLease=LeaseBinding&{success:true;attemptToken:string;serverNow:number;deadline:number;policy:AttemptPolicy};

/** Only known, bounded controls from the same current server read as the grant. */
export function validAttemptPolicy(value:unknown):value is AttemptPolicy {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const p=value as Partial<AttemptPolicy>;
  return Number.isSafeInteger(p.durationMinutes)&&p.durationMinutes!>=1&&p.durationMinutes!<=300&&
    typeof p.shuffleQuestions==='boolean'&&typeof p.shuffleOptions==='boolean'&&typeof p.enableProctoring==='boolean'&&
    Number.isSafeInteger(p.maxViolations)&&p.maxViolations!>=0;
}

/** Read the timestamp envelope only; authenticity is verified by the server. */
export function readLeaseWindow(token:unknown) {
  if(typeof token!=='string'||!/^\d{13}\.\d{13}\.[a-f0-9]{64}$/.test(token))return null;
  const [start,end]=token.split('.').map(Number);
  return end>=start&&end-start<=300*60_000?{start,end}:null;
}

/** Correlate the response before exposing any editable question. The server
 * still verifies the HMAC; this client check cannot authenticate a token. */
export function matchesAttemptLease(value:unknown,expected:LeaseBinding):value is AttemptLease {
  if(!value||typeof value!=='object')return false;
  const lease=value as Partial<AttemptLease>;
  if(lease.success!==true||lease.examId!==expected.examId||lease.attemptId!==expected.attemptId||
    lease.examVersion!==expected.examVersion||lease.userId!==expected.userId||
    !Number.isSafeInteger(lease.serverNow)||!Number.isSafeInteger(lease.deadline)||!validAttemptPolicy(lease.policy))return false;
  const window=readLeaseWindow(lease.attemptToken);
  return window!==null&&window.start===lease.serverNow&&window.end===lease.deadline;
}

/** The fresh grant already includes the current official duration and closing
 * boundary. A previous local cutoff or shorter practice timer must not grow. */
export function deadlineForIssuedLease(granted:number,previous?:number,practiceCutoff?:number) {
  return Math.min(granted,previous??Infinity,practiceCutoff??Infinity);
}
