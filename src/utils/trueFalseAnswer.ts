import type { StudentAnswerValue, SubQuestionItem } from '../types/exam';

/** Apply one answer to the latest sheet, not the potentially stale rendered card. */
export function mergeTrueFalseAnswer(previous: StudentAnswerValue | undefined, key: SubQuestionItem['key'], value: boolean): StudentAnswerValue {
  return { ...(typeof previous === 'object' && previous !== null ? previous : {}), [key]: value } as StudentAnswerValue;
}
