'use client';
import {BanButton} from './AdminBans';
import {useRef,useState} from 'react';

const labels={exam_start:'Bắt đầu',exam_submit:'Nộp bài',class_start:'Lớp · Bắt đầu',class_submit:'Lớp · Nộp bài'};
type Entry={name:string,at:string,kind:keyof typeof labels,ip:string|null,title:string|null,code:string|null};

export function AdminExamIp({request}:{request:(url:string,init:RequestInit)=>Promise<Response>}){
  const [query,setQuery]=useState('');
  const [rows,setRows]=useState<Entry[]>([]);
  const [state,setState]=useState<'idle'|'busy'|'failed'|'ready'>('idle');
  const [more,setMore]=useState(false);
  const seq=useRef(0);
  async function search(value:string){
    const id=++seq.current;
    setQuery(value);setRows([]);setState('busy');
    try{
      const response=await request('/api/admin/exam-ip',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:value})});
      const data=await response.json();
      if(!response.ok||!data.success||!Array.isArray(data.events))throw Error();
      if(seq.current===id){setRows(data.events);setMore(data.more);setState('ready');}
    }catch{if(seq.current===id)setState('failed');}
  }
  return <details className="rounded-xl border border-slate-200 bg-slate-50 p-4" onToggle={e=>{
    if(e.currentTarget.open)void search('');
    else{seq.current++;setRows([]);setQuery('');setState('idle');}
  }}>
    <summary className="cursor-pointer text-sm font-bold text-slate-900">Nhật ký IP làm bài · 30 ngày</summary>
    <p className="mt-2 text-sm text-slate-600">Giờ Việt Nam. Nhiều người có thể dùng chung IP. Chọn IP để lọc các lượt cùng địa chỉ.</p>
    <form className="my-3 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void search(query)}}>
      <input aria-label="Tìm nhật ký IP" type="search" maxLength={128} placeholder="Tên tài khoản, số điện thoại hoặc IP" value={query}
        onChange={e=>{seq.current++;setQuery(e.target.value);setRows([]);setState('idle')}}
        className="min-w-0 flex-auto rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"/>
      <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">Tra cứu</button>
      <button type="button" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" onClick={()=>void search('')}>Tất cả</button>
    </form>
    <p role="status" className="text-xs text-slate-600">{state==='busy'?'Đang tải…':state==='failed'?'Không tải được nhật ký. Hãy thử lại.':state==='ready'?(more?'100 lượt gần nhất. Lọc để thu hẹp kết quả.':rows.length+' lượt ghi nhận'):''}</p>
    <ul className="mt-2 max-h-96 divide-y divide-slate-200 overflow-auto">
      {rows.map((row,i)=><li key={i} className="grid min-w-0 gap-1 py-3 text-sm sm:grid-cols-3 sm:gap-3">
        <div className="min-w-0 break-words"><strong>{row.name}</strong><div className="text-xs text-slate-600">{new Date(row.at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</div></div>
        <div className="min-w-0 break-words">{labels[row.kind]} {row.code}<div className="text-xs text-slate-600">{row.title??'Đề không còn khả dụng'}</div></div>
        {row.ip?<div><button type="button" onClick={()=>void search(row.ip!)} className="break-all text-left font-mono text-blue-700 underline">{row.ip}</button><BanButton request={request} ip={row.ip}/></div>:<span>Không có IP xác thực</span>}
      </li>)}
    </ul>
  </details>;
}
