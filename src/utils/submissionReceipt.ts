// Mirror submissionIdForAttempt on the server. This is a correlation check,
// not authorization or proof of grading; proof remains the server response.
export async function expectedSubmissionId(examId:string,userId:string|null,attemptId:string):Promise<string> {
  const bytes=new TextEncoder().encode(JSON.stringify([examId,userId,attemptId]));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return 'sub-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function matchesSubmissionReceipt(examId:string,userId:string|null,attemptId:string,id:unknown):Promise<boolean>{
  if(typeof id!=='string'||!/^sub-[a-f0-9]{64}$/.test(id))return false;
  return id===await expectedSubmissionId(examId,userId,attemptId);
}
