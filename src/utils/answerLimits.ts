
// Existing API contract, measured in UTF-16 code units. Never silently
// truncate an answer to make it fit the transport boundary.
export const MAX_ANSWER_TEXT_CHARS=16384;
export const MAX_ANSWER_COUNT=5000;
export const answerTextTooLong=(value:unknown):boolean=>
  typeof value==='string'&&value.length>MAX_ANSWER_TEXT_CHARS;

export function oversizedAnswerIds(answers:Record<number,unknown>):number[]{
  return Object.entries(answers).filter(([,value])=>answerTextTooLong(value)).map(([id])=>Number(id));
}

export const answerCountTooHigh=(answers:Record<number,unknown>):boolean=>
  Object.keys(answers).length>MAX_ANSWER_COUNT;

/** An explicit clear or empty input removes only that answer, not its flag or draft identity. */
export function withAnswer<T>(answers:Record<number,T>,id:number,value:T|undefined):Record<number,T>{
  const next={...answers};
  if(value===undefined||value==='')delete next[id];
  else next[id]=value;
  return next;
}
