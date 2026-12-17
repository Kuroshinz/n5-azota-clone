import bcrypt from 'bcryptjs';
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { isDatabaseConfigured, prisma } from './prisma';

const fallback = randomBytes(32);
const memory = new Map<string,string>();
const mask = '••••••••';
type Settings = Record<string, any>;

function key() {
  const value = process.env.EXAM_PIN_SECRET || process.env.DATABASE_URL || process.env.JWT_SECRET;
  if (!value && process.env.NODE_ENV === 'production') throw new Error('Missing exam security configuration');
  return value || fallback;
}

function mac(data:string) {
  return createHmac('sha256',key()).update(data).digest('hex');
}

export function visibleSettings<T extends Settings>(settings:T):T {
  const { password, pinDigest, removePin, ...other } = settings;
  return { ...other, ...(pinDigest || password?.trim() ? {password:mask} : {}) } as unknown as T;
}

export function safeJSON(value:string | null) {
  return JSON.stringify(visibleSettings(JSON.parse(value || '{}')));
}

async function hash(pin:string) {
  return bcrypt.hash(mac('zenox-pin:' + pin.trim()), 11);
}

// Upgrade only the version read. Never overwrite a concurrent settings edit.
export async function migratePin(id:string, raw:string) {
  const settings = JSON.parse(raw);
  if (!settings.password?.trim() || settings.pinDigest) return settings;
  const pinDigest = await hash(settings.password);
  delete settings.password;
  const upgraded = { ...settings, pinDigest };
  const changed = await prisma.exam.updateMany({
    where:{id,settingsJson:raw}, data:{settingsJson:JSON.stringify(upgraded)}
  });
  if (!changed.count) throw new Error('Settings changed');
  return upgraded;
}

async function digest(id:string) {
  if (!isDatabaseConfigured) return memory.get(id);
  const row = await prisma.exam.findUnique({where:{id},select:{settingsJson:true}});
  if (!row?.settingsJson) return undefined;
  return (await migratePin(id,row.settingsJson)).pinDigest as string | undefined;
}

export async function protect(id:string, settings:Settings, source?:string, commitLocal=true) {
  const {password, pinDigest:ignored, removePin, ...other} = settings;
  const input = typeof password === 'string' ? password.trim() : '';
  const pinDigest = input && input !== mask ? await hash(input)
    : removePin === true ? undefined : await digest(source || id);
  if (input === mask && !pinDigest && removePin !== true) throw new Error('Set a new exam PIN');
  if (!isDatabaseConfigured && commitLocal) storeLocalPin(id,{pinDigest});
  return { ...other, ...(pinDigest ? {pinDigest} : {}) };
}

// The memory fallback must not change the PIN before an edit precondition passes.
export function storeLocalPin(id:string,settings:Settings) {
  if (settings.pinDigest) memory.set(id,settings.pinDigest);
  else memory.delete(id);
}

function signature(id:string, value:string, expires:number) {
  return mac(JSON.stringify(['exam-entry',id,value,expires]));
}

export async function issue(id:string, pin:string) {
  const value = await digest(id);
  if (!value || !await bcrypt.compare(mac('zenox-pin:' + pin.trim()), value)) return null;
  const expires = Date.now() + 24*3600000;
  return expires + '.' + signature(id,value,expires);
}

function validTicket(id:string,ticket:unknown,value:string|undefined,now:number) {
  if (!value || typeof ticket !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(ticket)) return false;
  const [time,proof]=ticket.split('.');
  if(+time<=now)return false;
  return timingSafeEqual(Buffer.from(proof),Buffer.from(signature(id,value,+time)));
}
export async function admits(id:string,ticket:unknown) {
  if(typeof ticket!=='string'||!/^\d{13}\.[a-f0-9]{64}$/.test(ticket))return false;
  return validTicket(id,ticket,await digest(id),Date.now());
}
// No database read or PIN migration here: the caller already holds the
// authoritative exam row lock. A legacy un-migrated PIN fails closed.
export function permitsStoredPin(id:string,settings:Settings|undefined,ticket:unknown,now:number) {
  const stored=isDatabaseConfigured?settings?.pinDigest:memory.get(id);
  return !stored&&!settings?.password || validTicket(id,ticket,typeof stored==='string'?stored:undefined,now);
}
export class ExamAccessChanged extends Error {
  readonly code='EXAM_ACCESS_CHANGED';
  constructor(){super('Quyền vào đề đã thay đổi. Bài chưa được xác nhận nộp; hãy tải bản nháp và liên hệ giáo viên.');}
}
