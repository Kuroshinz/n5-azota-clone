// Existing QA assignment transport boundary. UTF-16 code units, same as JS input.
export const CLASSROOM_MAX_ANSWER_TEXT=2000;
export const CLASSROOM_MAX_ANSWERS=500;
export const classroomAnswerTooLong=(value:unknown):boolean=>typeof value==='string'&&value.length>CLASSROOM_MAX_ANSWER_TEXT;
export const classroomSheetTooLarge=(answers:Record<number,unknown>):boolean=>Object.keys(answers).length>CLASSROOM_MAX_ANSWERS||Object.values(answers).some(classroomAnswerTooLong);
