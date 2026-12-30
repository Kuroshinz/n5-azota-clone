import { NextRequest, NextResponse } from 'next/server';
import { isIP } from 'node:net';
import { accountIdentityConflict } from '@/server/accountIdentity';
import { withAdminRead, adminReadFailure, privateReadHeaders } from '@/server/adminReadAuthority';
import { getAuthUser, isAdminOrOwner } from '@/server/authService';
import { submissionCode } from '@/utils/submissionCode';

type Row={name:string,kind:string,ip:string|null,at:Date,title:string|null,ref:string};
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:privateReadHeaders});

export async function POST(req:NextRequest){
  try{
    const actor=await getAuthUser(req,{rejectInvalid:true});
    if(!actor||!isAdminOrOwner(actor))return reply({success:false},403);
    const conflict=accountIdentityConflict(req,actor.userId);
    if(conflict)return conflict;
    const input=await req.json().catch(()=>null);
    if(typeof input?.query!=='string'||input.query.length>128)return reply({success:false},400);
    const term=input.query.trim();
    const ip=isIP(term)&&!term.includes('%')?term:null;
    const rows=await withAdminRead(actor,tx=>tx.$queryRaw<Row[]>`
      SELECT u."fullName" AS name, l.event_kind AS kind, host(l.client_ip) AS ip,
        l.recorded_at AS at, coalesce(e.title,a.title) AS title, l.reference_id AS ref
      FROM public.zenox_exam_ip_events l
      JOIN public.users u ON u.id=l.actor_id
      LEFT JOIN public.exams e ON l.event_kind IN ('exam_start','exam_submit') AND e.id=l.paper_id
      LEFT JOIN public.zenox_assignment_attempts t ON l.event_kind='class_submit' AND t.id=l.reference_id AND t.user_id=l.actor_id
      LEFT JOIN public.zenox_assignments a ON l.event_kind IN ('class_start','class_submit') AND a.id=coalesce(l.paper_id,t.assignment_id)
      WHERE l.recorded_at > now()-interval '30 days'
        AND (CASE WHEN ${ip}::inet IS NOT NULL THEN l.client_ip=${ip}::inet
          ELSE strpos(lower(u."fullName"),lower(${term}::text))>0 OR u.phone=${term}::text END)
      ORDER BY l.recorded_at DESC LIMIT 101`);
    return reply({success:true,more:rows.length>100,events:rows.slice(0,100).map(({ref,...row})=>({
      ...row,code:row.kind==='exam_submit'?submissionCode(ref):null
    }))});
  }catch(error){return adminReadFailure(error)??reply({success:false},503);}
}
