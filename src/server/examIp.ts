import {isIP} from 'node:net';
import {prisma,isDatabaseConfigured} from './prisma';

export type IpEvent='exam_start'|'exam_submit'|'class_start'|'class_submit';

export function platformIp(headers:Headers, onVercel:boolean){
  if(!onVercel)return null;
  const value=headers.get('x-vercel-forwarded-for')?.trim();
  return value && !value.includes('%') && isIP(value) ? value : null;
}

// Never include network data in student receipts, question snapshots or grade exports.
export async function recordExamIp(req:Request,actor:string,kind:IpEvent,ref:string,paper:string|null){
  if(!isDatabaseConfigured)return;
  const ip=platformIp(req.headers,process.env.VERCEL==='1');
  try{
    await prisma.$executeRaw`
      WITH expired AS (
        DELETE FROM public.zenox_exam_ip_events WHERE recorded_at <= now()-interval '30 days'
      )
      INSERT INTO public.zenox_exam_ip_events(actor_id,event_kind,reference_id,paper_id,client_ip)
      VALUES (${actor},${kind},${ref},${paper},${ip}::inet)
      ON CONFLICT (actor_id,event_kind,reference_id) DO NOTHING`;
  }catch{
    // A committed grade must remain recoverable even during an audit outage.
    console.error('EXAM_IP_WRITE_FAILED',kind);
  }
}
