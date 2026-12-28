import type { Question, StudentAnswerValue } from '../types/exam';
import {restoreAudioPlays,type AudioPlays} from './audioPlayback';
import {readLeaseWindow} from './attemptLease';

const attemptIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const draftKeyPattern = /^zenox:attempt:1:[a-f0-9]{64}$/;

export type AttemptDraft = {
  attemptId: string;
  examVersion?: string;
  attemptToken?: string;
  deadline: number;
  answers: Record<number, StudentAnswerValue>;
  flags: number[];
  audioPlays?: AudioPlays;
  order: {id: number; options: string[]}[];
  current: number;
  mode: 'all' | 'single';
  submitted?: boolean;
};

export async function draftKey(examId: string, identity: string, retry: boolean, questions: Question[], slot?: string) {
  const content = questions.map(q => [q.id, q.type, q.content, q.options, q.subItems, q.audioUrl]);
  const bytes = new TextEncoder().encode(JSON.stringify(slot ? [examId, identity, retry, content, slot] : [examId, identity, retry, content]));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return 'zenox:attempt:1:' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export async function draftIndexKey(examId:string,identity:string,retry:boolean,slot?:string) {
  const bytes=new TextEncoder().encode(JSON.stringify(slot ? [examId,identity,retry,slot] : [examId,identity,retry]));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return 'zenox:attempt:index:1:'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}

export function secondsLeft(deadline: number, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function questionOrder(questions: Question[]) {
  return questions.map(q => ({ id: q.id, options: (q.options ?? []).map(o => o.key) }));
}

export function readAttempt(raw: string | null, questions: Question[], maxSeconds: number, now = Date.now()) {
  if (!raw) return null;
  try {
    const saved: AttemptDraft = JSON.parse(raw);
    if (!saved || typeof saved.attemptId !== 'string' || !attemptIdPattern.test(saved.attemptId) ||
        (saved.submitted !== undefined && typeof saved.submitted !== 'boolean') ||
        (saved.examVersion !== undefined && (typeof saved.examVersion !== 'string' || !/^[a-f0-9]{64}$/.test(saved.examVersion))) ||
        !Number.isFinite(saved.deadline) || saved.deadline < now - 86400000 ||
        !Array.isArray(saved.order) || saved.order.length !== questions.length ||
        !Array.isArray(saved.flags) || !saved.answers || typeof saved.answers !== 'object' ||
        Array.isArray(saved.answers) || !Number.isInteger(saved.current) || saved.current < 0 ||
        saved.current >= questions.length || !['all','single'].includes(saved.mode)) return null;
    // A signed grant survives a duration edit. Bound restored local time to the
    // grant without extending an earlier cutoff (e.g. a shortened schedule).
    // Unsigned legacy drafts still use the current duration as a safety cap.
    const lease = readLeaseWindow(saved.attemptToken);
    if (saved.attemptToken !== undefined && !lease) return null;
    saved.deadline = Math.min(saved.deadline, lease ? lease.end : now + maxSeconds * 1000);
    if (saved.deadline < now - 86400000) return null;
    const byId = new Map(questions.map(q => [q.id, q]));
    if (new Set(saved.order.map(entry => entry.id)).size !== questions.length ||
        saved.flags.some(id => !byId.has(id)) || Object.keys(saved.answers).some(id => String(Number(id)) !== id || !byId.has(Number(id)))) return null;
    const ordered = saved.order.map(entry => {
      const q = byId.get(entry.id);
      if (!q) throw new Error();
      const value = saved.answers[q.id];
      if (value !== undefined) {
        if (q.type === 'true_false') {
          if (!value || typeof value !== 'object' || Array.isArray(value) ||
            Object.entries(value).some(([key, val]) => !q.subItems?.some(i => i.key === key) || typeof val !== 'boolean')) throw new Error();
        } else if (typeof value !== 'string' || (q.type !== 'short_answer' && value && !q.options.some(o => o.key === value))) throw new Error();
      }
      if (!Array.isArray(entry.options) || entry.options.length !== (q.options ?? []).length ||
          new Set(entry.options).size !== entry.options.length) throw new Error();
      return { ...q, options: entry.options.map(key => {
        const option = q.options.find(o => o.key === key);
        if (!option) throw new Error();
        return option;
      }) };
    });
    // Optional local playback metadata must not invalidate an existing sheet.
    if(saved.audioPlays!==undefined)saved.audioPlays=restoreAudioPlays(saved.audioPlays,questions);
    return { saved, ordered };
  } catch { return null; }
}


type DraftReader = Pick<Storage, 'getItem'>;

/** Reading an existing invalid draft is different from finding no draft. Never overwrite it. */
export function inspectDraftForStart(storage: DraftReader, key: string, index: string, questions: Question[], maxSeconds: number, now = Date.now()) {
  const previous = storage.getItem(index);
  if (previous && draftKeyPattern.test(previous) && previous !== key && storage.getItem(previous) !== null) {
    return { kind: 'protected', reason: 'different-content' } as const;
  }
  const raw = storage.getItem(key);
  if (raw === null) return { kind: 'new' } as const;
  const attempt = readAttempt(raw, questions, maxSeconds, now);
  return attempt ? { kind: 'resume', attempt } as const : { kind: 'protected', reason: 'unreadable' } as const;
}

/** Look up the indexed draft first, then a verified current-content key if available. */
export function findDraftBackup(storage: DraftReader, index: string, currentKey?: string) {
  const previous = storage.getItem(index);
  if (previous && draftKeyPattern.test(previous)) {
    const raw = storage.getItem(previous);
    if (raw !== null) return raw;
  }
  return currentKey && draftKeyPattern.test(currentKey) ? storage.getItem(currentKey) : null;
}

/** Export a clean answer sheet if possible; otherwise preserve the exact unreadable bytes as text. */
export function prepareDraftBackup(examId: string, raw: string) {
  try {
    const saved = JSON.parse(raw);
    if (!saved || typeof saved.attemptId !== 'string' || !attemptIdPattern.test(saved.attemptId) ||
        (saved.examVersion !== undefined && (typeof saved.examVersion !== 'string' || !/^[a-f0-9]{64}$/.test(saved.examVersion))) ||
        !saved.answers || typeof saved.answers !== 'object' || Array.isArray(saved.answers) ||
        Object.entries(saved.answers).some(([id, value]) => {
          const number = Number(id);
          return !Number.isSafeInteger(number) || number <= 0 || String(number) !== id ||
            (typeof value !== 'string' && (!value || typeof value !== 'object' || Array.isArray(value) ||
              Object.entries(value).some(([key, part]) => !['a','b','c','d'].includes(key) || typeof part !== 'boolean')));
        })) return { kind: 'raw', raw } as const;
    return { kind: 'answers', data: { examId, examVersion: saved.examVersion, attemptId: saved.attemptId, answers: saved.answers } } as const;
  } catch { return { kind: 'raw', raw } as const; }
}

/** Extract only the signed confirmation credentials from a pending draft.
 * An unreadable answer sheet must not prevent finding an already stored grade. */
export function pendingDraftProof(raw:string|null) {
  if(raw===null)return null;
  try{
    const saved=JSON.parse(raw);
    if(!saved||saved.submitted!==true||typeof saved.attemptId!=='string'||!attemptIdPattern.test(saved.attemptId)||
      typeof saved.examVersion!=='string'||!/^[a-f0-9]{64}$/.test(saved.examVersion)||
      typeof saved.attemptToken!=='string'||!/^\d{13}\.\d{13}\.[a-f0-9]{64}$/.test(saved.attemptToken))return null;
    return {attemptId:saved.attemptId as string,examVersion:saved.examVersion as string,attemptToken:saved.attemptToken as string};
  }catch{return null;}
}

export type DraftStorageSnapshot={raw:string|null;index:string|null};
type DraftWriter=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export function captureDraftStorage(storage:DraftReader,key:string,index:string):DraftStorageSnapshot {
  return {raw:storage.getItem(key),index:storage.getItem(index)};
}
export function draftStorageMatches(storage:DraftReader,key:string,index:string,expected:DraftStorageSnapshot) {
  const observed=captureDraftStorage(storage,key,index);
  return observed.raw===expected.raw&&observed.index===expected.index;
}

/** Best-effort compare-and-write within this tab. Track partial success (e.g. quota
 * error writing the index) so retry cannot accidentally overwrite another draft.
 * This is not a cross-device or cross-tab locking mechanism. */
export function writeAttemptDraft(storage:DraftWriter,key:string,index:string,expected:DraftStorageSnapshot,raw:string) {
  let snapshot=expected;
  try{
    if(!draftStorageMatches(storage,key,index,expected))return {kind:'conflict',snapshot} as const;
    // React can persist the same sheet after an immediate input-event save.
    // Do not write identical bytes again; still compare external state above.
    if(expected.raw!==raw){
      storage.setItem(key,raw);
      snapshot={...snapshot,raw};
    }
    if(expected.index!==key){
      storage.setItem(index,key);
      snapshot={...snapshot,index:key};
    }
    return {kind:'saved',snapshot} as const;
  }catch{return {kind:'unavailable',snapshot} as const;}
}

/** Only remove the exact bytes/index this attempt last stored. A later change
 * may belong to another view; successful grading does not authorize erasing it. */
export function clearAttemptDraft(storage:DraftWriter,key:string,index:string,expected:DraftStorageSnapshot) {
  try{
    if(!draftStorageMatches(storage,key,index,expected))return false;
    storage.removeItem(key);
    if(expected.index===key&&storage.getItem(index)===key)storage.removeItem(index);
    return true;
  }catch{return false;}
}
