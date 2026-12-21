import {createHash} from 'node:crypto';
import {InvalidAuthSession} from './authErrors';
import {Prisma} from '@prisma/client';

export type SessionIdentity={userId:string};
type CredentialRow={id:string;passwordHash:string|null};
type ActorRow=CredentialRow&{role:string;phone:string};
const observedCredentials=new WeakMap<SessionIdentity,string>();
const fingerprint=(hash:string)=>createHash('sha256').update(hash).digest('hex');

/** Keep the verified database credential on the server only. Neither the
 * hash nor evidence of it is a property of the returned identity or a token. */
export function rememberCredential<T extends SessionIdentity>(identity:T,passwordHash:string):T{
  if(typeof passwordHash!=='string'||!passwordHash)throw new InvalidAuthSession();
  observedCredentials.set(identity,fingerprint(passwordHash));
  return identity;
}

/** Internal services may be called without a request identity by trusted
 * fixture/service callers. Every authenticated durable API passes its actual
 * verified identity, and an unstamped/mismatched identity fails closed. */
export function requireLockedCredential(identity:SessionIdentity|undefined,actor:CredentialRow|undefined){
  if(!identity)return;
  const observed=observedCredentials.get(identity);
  if(!actor||actor.id!==identity.userId||!observed||typeof actor.passwordHash!=='string'||fingerprint(actor.passwordHash)!==observed)throw new InvalidAuthSession();
}

/** After exam locking, hold a share lock on the authenticated account through
 * submission commit; this conflicts with resets and demotion, while allowing
 * compatible FK key-share locks. */
export async function lockSessionActor(tx:Prisma.TransactionClient,identity:SessionIdentity,mode:'share'|'update'='share'){
  const lock=mode==='update'?Prisma.sql`FOR UPDATE`:Prisma.sql`FOR SHARE`;
  const [actor]=await tx.$queryRaw<ActorRow[]>(Prisma.sql`SELECT id, role, phone, "passwordHash" FROM users WHERE id=${identity.userId} ${lock}`);
  requireLockedCredential(identity,actor);
  return actor;
}
