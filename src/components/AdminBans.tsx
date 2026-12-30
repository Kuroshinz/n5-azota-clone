'use client';
import {useRef,useState,useEffect} from 'react';
type Send={request:(url:string,init:RequestInit)=>Promise<Response>};
type Item={id:string,label:string,network:boolean,reason:string,author:string,remover:string|null,created_at:string,expires_at:string|null,revoked_at:string|null,active:boolean};
const date=(s:string)=>new Date(s).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'});
const button='rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50';
async function send(request:Send['request'],body:object){
  const res=await request('/api/admin/bans',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok||!data.success)throw Error(data.error||'Không thể xử lý yêu cầu.');
  return data;
}

export function BanButton({request,account,ip}:{account?:{id:string,fullName:string,phone?:string|null},ip?:string}&Send){
  const dialog=useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [done,setDone]=useState(false);
  return <>
    <button type="button" className="block py-1 text-xs font-bold text-red-700 underline" onClick={()=>{
      setMessage('');setDone(false);dialog.current?.showModal();
    }}>{ip?'Chặn IP':'Khóa tài khoản'}</button>
    <dialog ref={dialog} aria-label="Xác nhận chặn" className="m-auto w-[min(92vw,26rem)] whitespace-normal rounded-2xl bg-white p-5 text-left text-sm text-slate-900 backdrop:bg-black/40" onCancel={e=>{if(busy)e.preventDefault()}}>
      <form className="grid gap-4" onSubmit={async e=>{
        e.preventDefault();if(busy||done)return;
        const fields=new FormData(e.currentTarget);
        setBusy(true);
        try{
          await send(request,{action:ip?'ip':'account',target:ip||account?.id,hours:Number(fields.get('hours')),reason:fields.get('reason'),confirmShared:fields.has('shared')});
          setDone(true);setMessage('Đã chặn. Quản lý và gỡ chặn trong mục Người dùng.');
          window.dispatchEvent(new Event('zenox-bans'));
        }catch(err){setMessage(err instanceof Error?err.message:'Hãy thử lại.')}finally{setBusy(false)}
      }}>
        <strong className="break-all text-base">{ip?'Chặn IP '+ip:'Khóa '+account?.fullName+' · '+account?.phone}</strong>
        {!done&&<>
          {ip?<label className="rounded-lg bg-amber-50 p-3 text-amber-950"><input type="checkbox" required name="shared"/> Tôi hiểu việc chặn IP ảnh hưởng đến mọi tài khoản thường dùng chung mạng, kể cả học sinh cùng trường.</label>
            :<p>Thu hồi phiên hiện tại và chặn đăng ký bằng số điện thoại hoặc email này trong thời hạn khóa.</p>}
          <label>Thời hạn<select name="hours" defaultValue="24" className="mt-1 block w-full rounded-lg border p-2">
            <option value="1">1 giờ</option><option value="24">24 giờ</option><option value="168">7 ngày</option><option value="720">30 ngày</option><option value="0">Vĩnh viễn</option>
          </select></label>
          <label>Lý do<textarea name="reason" required minLength={3} maxLength={300} className="mt-1 block w-full rounded-lg border p-2"/></label>
        </>}
        <p role="status">{message}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={button} disabled={busy} onClick={()=>{dialog.current?.querySelector('form')?.reset();dialog.current?.close()}}>{done?'Đóng':'Hủy'}</button>
          {!done&&<button disabled={busy} className={button+' bg-red-700 text-white'}>Xác nhận chặn</button>}
        </div>
      </form>
    </dialog>
  </>;
}

export function BanHistory({request}:Send){
  const [rows,setRows]=useState<Item[]>([]);
  const [more,setMore]=useState(false);
  const [offset,setOffset]=useState(0);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const seq=useRef(0);
  const panel=useRef<HTMLDetailsElement>(null);
  async function refresh(start:number,id?:string){
    const current=++seq.current;
    setBusy(true);setMessage('Đang tải…');
    try{
      if(id)await send(request,{action:'revoke',target:id});
      const data=await send(request,{action:'list',offset:start});
      if(current!==seq.current)return;
      setRows(data.items);setMore(data.more);setOffset(start);setMessage(data.items.length?'':'Chưa có lệnh chặn.');
    }catch(err){if(seq.current===current)setMessage(err instanceof Error?err.message:'Hãy thử lại.')}
    finally{if(seq.current===current)setBusy(false)}
  }
  useEffect(()=>{
    const update=()=>{if(panel.current?.open)void refresh(0)};
    window.addEventListener('zenox-bans',update);
    return ()=>window.removeEventListener('zenox-bans',update);
  });
  return <details ref={panel} className="rounded-xl border p-4 text-sm" onToggle={e=>{
    if(e.currentTarget.open)void refresh(0);else{seq.current++;setRows([]);setMore(false);setOffset(0)}
  }}>
    <summary className="cursor-pointer font-bold">Danh sách chặn và lịch sử gỡ chặn</summary>
    <button type="button" className="mt-3 font-semibold text-blue-700" disabled={busy} onClick={()=>refresh(0)}>Cập nhật danh sách</button>
    <p role="status">{message}</p>
    <ul className="max-h-96 divide-y overflow-auto">{rows.map(row=><li key={row.id} className="break-words py-3">
      <strong>{row.network?'IP':'Tài khoản'} · {row.label}</strong>
      <p>{row.reason} · {row.author} · {date(row.created_at)}</p>
      <p>{row.revoked_at?'Đã gỡ bởi '+row.remover+' · '+date(row.revoked_at):!row.expires_at?'Vĩnh viễn':(row.active?'Chặn đến ':'Đã hết hạn ')+date(row.expires_at)}</p>
      {row.active&&<button type="button" disabled={busy} className={button} onClick={()=>{if(confirm('Gỡ chặn '+row.label+'?'))void refresh(0,row.id)}}>Gỡ chặn</button>}
    </li>)}</ul>
    {offset>0&&<button type="button" disabled={busy} className={button} onClick={()=>refresh(offset-50)}>Trang trước</button>}
    {more&&<button type="button" disabled={busy} className={button} onClick={()=>refresh(offset+50)}>Trang sau</button>}
  </details>
}
