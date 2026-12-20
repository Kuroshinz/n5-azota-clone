import { ExamSettings, DEFAULT_EXAM_SETTINGS, Question, Option } from '../types/exam';

/**
 * Validates whether a student can access/enter the exam based on its settings.
 */
export function validateExamAccess(
  settings?: ExamSettings,
  passwordInput?: string,
  currentTime?: Date
): { allowed: boolean; reason?: 'not_started' | 'ended' | 'invalid_password' } {
  const currentSettings = settings || DEFAULT_EXAM_SETTINGS;
  const now = currentTime || new Date();

  // 1. Check password
  if (currentSettings.password && currentSettings.password.trim() !== '') {
    if (!passwordInput || passwordInput.trim() !== currentSettings.password.trim()) {
      return { allowed: false, reason: 'invalid_password' };
    }
  }

  // 2. Check start time
  if (currentSettings.startTime) {
    const startDate = new Date(currentSettings.startTime);
    if (!isNaN(startDate.getTime()) && now.getTime() < startDate.getTime()) {
      return { allowed: false, reason: 'not_started' };
    }
  }

  // 3. Check end time
  if (currentSettings.endTime) {
    const endDate = new Date(currentSettings.endTime);
    if (!isNaN(endDate.getTime()) && now.getTime() > endDate.getTime()) {
      return { allowed: false, reason: 'ended' };
    }
  }

  return { allowed: true };
}

/**
 * Randomizes question array order using Fisher-Yates shuffle.
 */
function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Shuffles questions and/or multiple-choice options according to exam settings.
 * Preserves original question IDs and option keys so that grading is 100% accurate.
 */
export function shuffleExamQuestions(
  questions: Question[],
  shuffleQuestions: boolean,
  shuffleOptions: boolean
): Question[] {
  if (!questions || questions.length === 0) return [];
  if (!shuffleQuestions && !shuffleOptions) return questions;

  let result = questions.map((q) => {
    // If option shuffling is enabled and it is a multiple-choice question
    if (shuffleOptions && (q.type === 'multiple_choice' || !q.type) && q.options && q.options.length > 1) {
      return {
        ...q,
        options: shuffleArray<Option>(q.options),
      };
    }
    return { ...q };
  });

  if (shuffleQuestions) {
    result = shuffleArray(result);
  }

  return result;
}

/** Convert stored UTC instants to the wall-clock value expected by datetime-local. */
export function toLocalDateTime(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

/** Return undefined for a cleared input, and preserve the timezone in saved instants. */
export function fromLocalDateTime(value: string): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toISOString();
}

/** Date.parse alone silently rolls impossible dates (Feb 30, Apr 31, 24:00)
 * into other instants. Validate the represented local calendar before the offset.
 */
function validScheduleInstant(value:unknown):value is string {
  if(typeof value!=='string')return false;
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if(!match)return false;
  const [year,month,day,hour,minute,second]=match.slice(1).map(v=>Number(v??0));
  const leap=year%4===0&&(year%100!==0||year%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return month>=1&&month<=12&&day>=1&&day<=days[month-1]&&hour<24&&minute<60&&second<60&&Number.isFinite(Date.parse(value));
}

/** Validate optional time bounds on both client and server before saving configuration. */
export function examScheduleError(settings: unknown): string | null {
  if (settings === undefined) return null;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return 'Cấu hình đề thi không hợp lệ.';
  const { startTime, endTime } = settings as Record<string, unknown>;
  const valid = (value: unknown) => value === undefined || value === '' || validScheduleInstant(value);
  if (!valid(startTime) || !valid(endTime)) return 'Giờ mở đề hoặc hạn nộp không hợp lệ.';
  if (typeof startTime === 'string' && startTime && typeof endTime === 'string' && endTime &&
      Date.parse(endTime) <= Date.parse(startTime)) return 'Hạn chót nộp bài phải sau thời gian mở đề.';
  return null;
}

/** Incoming settings are a patch: omission is not consent to reset a policy.
 * Explicit '' clears a time bound. Validate known fields before any DB write. */
export function examSettingsError(settings: unknown): string|null {
  const schedule=examScheduleError(settings);
  if(schedule||settings===undefined)return schedule;
  const s=settings as Record<string,unknown>;
  if(['shuffleQuestions','shuffleOptions','enableProctoring','removePin'].some(k=>s[k]!==undefined&&typeof s[k]!=='boolean'))
    return 'Cấu hình đảo câu, giám sát hoặc PIN không hợp lệ.';
  if(s.maxViolations!==undefined&&(!Number.isSafeInteger(s.maxViolations)||Number(s.maxViolations)<0))
    return 'Số vi phạm tối đa phải là số nguyên không âm.';
  if(s.showResultAfterSubmit!==undefined&&!['score_and_answers','score_only','hidden'].includes(s.showResultAfterSubmit as string))
    return 'Chế độ xem kết quả không hợp lệ.';
  if(s.password!==undefined&&(typeof s.password!=='string'||s.password.length>512))
    return 'Mã PIN không hợp lệ.';
  if(s.pinDigest!==undefined)return 'Không chấp nhận dữ liệu PIN nội bộ.';
  return null;
}

export function mergeExamSettings(current:ExamSettings|undefined,patch:Partial<ExamSettings>&{removePin?:boolean} = {}):ExamSettings&{removePin?:boolean} {
  return {...DEFAULT_EXAM_SETTINGS,...current,...patch};
}
