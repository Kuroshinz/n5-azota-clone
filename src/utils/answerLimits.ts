
// Existing API contract, measured in UTF-16 code units. Never silently
// truncate an answer to make it fit the transport boundary.
export const MAX_ANSWER_TEXT_CHARS=16384;
export const MAX_ANSWER_COUNT=5000;
export const answerTextTooLong=(value:unknown):boolean=>
  typeof value==='string'&&value.length>MAX_ANSWER_TEXT_CHARS;

export function oversizedAnswerIds(answers:Record<number,unknown>):number[]{
  return Object.entries(answers).filter(([,value])=>answerTextTooLong(value)).map(([id])=>Number(id));
}
