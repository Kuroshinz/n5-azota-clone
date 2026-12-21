import bcrypt from 'bcryptjs';
import type {Prisma} from '@prisma/client';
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

async function storedSettings(id:string,db:Pick<Prisma.TransactionClient,'exam'>=prisma){
  const row=await db.exam.findUnique({where:{id},select:{settingsJson:true}});
  return row?.settingsJson||null;
}
async function digest(id:string,db:Pick<Prisma.TransactionClient,'exam'>=prisma) {
  if (!isDatabaseConfigured) return memory.get(id);
  const raw=await storedSettings(id,db);
  // A forged ticket must never trigger a legacy migration.
  return raw?JSON.parse(raw).pinDigest as string|undefined:undefined;
}

/** Prepare settings from the exact locked row without performing any separate
 * write. Only the authorized exam save persists this result. */
export async function protectStored(settings:Settings, raw:string|null|undefined){
  const {password,pinDigest:ignored,removePin,...other}=settings;
  const input=typeof password==='string'?password.trim():'';
  let pinDigest:string|undefined;
  if(input&&input!==mask)pinDigest=await hash(input);
  else if(removePin!==true&&raw){
    const stored=JSON.parse(raw);
    pinDigest=stored.pinDigest || (stored.password?.trim()?await hash(stored.password):undefined);
  }
  if(input===mask&&!pinDigest&&removePin!==true)throw new Error('Set a new exam PIN');
  return {...other,...(pinDigest?{pinDigest}:{})};
}
export async function protect(id:string, settings:Settings, source?:string, commitLocal=true) {
  const raw=isDatabaseConfigured?await storedSettings(source||id):JSON.stringify({pinDigest:memory.get(source||id)});
  const result=await protectStored(settings,raw);
  if(!isDatabaseConfigured&&commitLocal)storeLocalPin(id,result);
  return result;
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
  let value:string|undefined;
  if(isDatabaseConfigured){
    const raw=await storedSettings(id);
    if(!raw)return null;
    const stored=JSON.parse(raw);
    if(stored.pinDigest){
      value=stored.pinDigest;
      if(!value||!await bcrypt.compare(mac('zenox-pin:'+pin.trim()),value))return null;
    }else{
      // Validate the legacy secret BEFORE hashing or changing its row. The
      // migration compare-and-swap rejects a concurrent PIN/settings edit.
      if(typeof stored.password!=='string'||!stored.password.trim()||
        !timingSafeEqual(Buffer.from(mac('zenox-pin:'+pin.trim())),Buffer.from(mac('zenox-pin:'+stored.password.trim()))))return null;
      value=(await migratePin(id,raw)).pinDigest;
      if(!value)return null;
    }
  }else{
    value=await digest(id);
    if(!value||!await bcrypt.compare(mac('zenox-pin:'+pin.trim()),value))return null;
  }
  const expires = Date.now() + 24*3600000;
  return expires + '.' + signature(id,value,expires);
}

function validTicket(id:string,ticket:unknown,value:string|undefined,now:number) {
  if (!value || typeof ticket !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(ticket)) return false;
  const [time,proof]=ticket.split('.');
  if(+time<=now)return false;
  return timingSafeEqual(Buffer.from(proof),Buffer.from(signature(id,value,+time)));
}
export async function admits(id:string,ticket:unknown,db:Pick<Prisma.TransactionClient,'exam'>=prisma) {
  if(typeof ticket!=='string'||!/^\d{13}\.[a-f0-9]{64}$/.test(ticket))return false;
  return validTicket(id,ticket,await digest(id,db),Date.now());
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
