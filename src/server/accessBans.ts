import {prisma,isDatabaseConfigured} from './prisma';
import {platformIp} from './examIp';
import {AuthPersistenceError} from './authErrors';

export function phoneKey(phone:string){
  return phone.replace(/[^0-9]/g,'').replace(/^84(?=\d{9}$)/,'0') || null;
}
export function trustedIp(req:Request){
  return platformIp(req.headers,process.env.VERCEL==='1');
}

export async function denied(req:Request, input:{id?:string,issued?:number,phone?:string,email?:string}){
  if(!isDatabaseConfigured)return false;
  try{
    const ip=trustedIp(req);
    const phone=input.phone?phoneKey(input.phone):null;
    const email=input.email?.trim().toLowerCase()||null;
    const [row]=await prisma.$queryRaw<{blocked:boolean}[]>`
      SELECT EXISTS (
        SELECT FROM public.zenox_bans WHERE
        (account_id=${input.id??null} AND created_at >= to_timestamp(${input.issued??null}::double precision / 1000))
        OR (revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())
          AND (account_id=${input.id??null} OR ip=${ip}::inet OR phone_key=${phone} OR email_key=${email}))
      ) AS blocked`;
    return row.blocked;
  }catch{throw new AuthPersistenceError();}
}
