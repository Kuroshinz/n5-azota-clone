import { NextRequest, NextResponse } from 'next/server';
import { isIP } from 'node:net';
import { accountIdentityConflict } from '@/server/accountIdentity';
import { withAdminRead, adminReadFailure, privateReadHeaders } from '@/server/adminReadAuthority';
import { getAuthUser, isAdminOrOwner } from '@/server/authService';
import { phoneKey, trustedIp } from '@/server/accessBans';

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:privateReadHeaders});
const fail=(error:string,status=400)=>reply({success:false,error},status);

export async function POST(req:NextRequest){
  try{
    const actor=await getAuthUser(req,{rejectInvalid:true});
    if(!actor||!isAdminOrOwner(actor))return fail('Không có quyền.',403);
    const conflict=accountIdentityConflict(req,actor.userId);
    if(conflict)return conflict;
    const input=await req.json().catch(()=>null);
    return await withAdminRead(actor,async tx=>{
      if(input?.action==='list'){
        const offset=Number.isSafeInteger(input.offset)&&input.offset>=0?Number(input.offset):0;
        const rows=await tx.$queryRaw<object[]>`
          SELECT b.id,b.label,b.ip IS NOT NULL AS network,b.reason,b.created_at,b.expires_at,b.revoked_at,
            coalesce(a."fullName",b.actor) AS author,coalesce(r."fullName",b.revoked_by) AS remover,
            b.revoked_at IS NULL AND (b.expires_at IS NULL OR b.expires_at>now()) AS active
          FROM public.zenox_bans b LEFT JOIN public.users a ON a.id=b.actor LEFT JOIN public.users r ON r.id=b.revoked_by
          ORDER BY active DESC,b.created_at DESC,b.id LIMIT 51 OFFSET ${offset}`;
        return reply({success:true,items:rows.slice(0,50),more:rows.length>50});
      }
      const target=typeof input?.target==='string'?input.target.trim():'';
      if(!target||target.length>200)return fail('Đối tượng không hợp lệ.');
      if(input.action==='revoke'){
        const changed=await tx.$executeRaw`UPDATE public.zenox_bans SET revoked_at=now(),revoked_by=${actor.userId}
          WHERE id=${target} AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())`;
        return changed?reply({success:true}):fail('Lệnh đã hết hiệu lực.',409);
      }
      const reason=typeof input.reason==='string'?input.reason.trim():'';
      const hours=Number(input.hours);
      if(reason.length<3||reason.length>300||typeof input.hours!=='number'||![0,1,24,168,720].includes(hours))
        return fail('Hãy chọn thời hạn và nhập lý do từ 3 đến 300 ký tự.');
      let account:string|null=null,ip:string|null=null,phone:string|null=null,email:string|null=null,label:string;
      if(input.action==='account'){
        const user=await tx.user.findUnique({where:{id:target},select:{id:true,phone:true,email:true,fullName:true,role:true}});
        if(!user||user.id===actor.userId||isAdminOrOwner(user))return fail('Không thể khóa tài khoản này.',403);
        account=user.id;label=user.fullName+' · '+user.phone;
        phone=phoneKey(user.phone);email=user.email?.trim().toLowerCase()||null;
      }else if(input.action==='ip'){
        if(!isIP(target)||target.includes('%')||input.confirmShared!==true)return fail('Cần xác nhận ảnh hưởng của IP dùng chung.');
        const [seen]=await tx.$queryRaw<{address:string}[]>`
          SELECT host(client_ip) AS address FROM public.zenox_exam_ip_events
          WHERE client_ip=${target}::inet AND client_ip IS DISTINCT FROM ${trustedIp(req)}::inet
            AND recorded_at>now()-interval '30 days' LIMIT 1`;
        if(!seen)return fail('IP của bạn hoặc không có trong nhật ký 30 ngày.');
        ip=label=seen.address;
      }else return fail('Thao tác không hợp lệ.');
      const count=await tx.$executeRaw`
        INSERT INTO public.zenox_bans(account_id,ip,label,phone_key,email_key,actor,reason,expires_at)
        SELECT ${account},${ip}::inet,${label},${phone},${email},${actor.userId},${reason},
          now()+nullif(${hours}::int,0)*interval '1 hour'
        WHERE NOT EXISTS (SELECT FROM public.zenox_bans WHERE (account_id=${account} OR ip=${ip}::inet)
          AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now()))`;
      return count?reply({success:true}):fail('Đã có lệnh chặn đang hiệu lực.',409);
    });
  }catch(error){return adminReadFailure(error)??fail('Chưa thể cập nhật lệnh chặn.',503);}
}
