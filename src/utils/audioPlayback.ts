import type { Question } from '../types/exam';

export type AudioPlays = Record<number,number>;

/** Existing policy counts complete plays, not pause/resume or failed loads. */
export function audioPlaybackLimit(question: Pick<Question,'audioPlayLimit'>):number|null {
  const value=question.audioPlayLimit;
  return typeof value==='number' && Number.isFinite(value) && value>0 ? Math.ceil(value) : null;
}

/** Keep optional listening metadata separate from the student's answer sheet.
 * Old/malformed metadata never prevents recovery of valid answers. */
export function restoreAudioPlays(value:unknown,questions:Question[]):AudioPlays {
  if(!value||typeof value!=='object'||Array.isArray(value))return {};
  const source=value as Record<string,unknown>,result:AudioPlays={};
  for(const q of questions){
    const limit=audioPlaybackLimit(q),count=source[q.id];
    if(q.audioUrl&&limit!==null&&typeof count==='number'&&Number.isSafeInteger(count)&&count>0)
      result[q.id]=Math.min(count,limit);
  }
  return result;
}
