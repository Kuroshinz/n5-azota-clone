'use client';
import React,{useEffect,useRef,useState} from 'react';
import {ImagePlus} from 'lucide-react';

const MAX_IMAGE_BYTES=512*1024;
const IMAGE_TYPES=new Set(['image/png','image/jpeg','image/webp','image/gif']);

export function QuestionImageInput({value,onChange,label}:{value:string;onChange:(value:string)=>void;label:string}){
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const current=useRef({value,onChange});
  current.current={value,onChange};
  const mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  async function add(file:File){
    if(!IMAGE_TYPES.has(file.type)||file.size===0||file.size>MAX_IMAGE_BYTES){
      setStatus('Chọn ảnh PNG, JPG, WEBP hoặc GIF tối đa 512 KiB.');return;
    }
    setBusy(true);setStatus('');
    const previous=current.current.value;
    try{
      const url=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();
        reader.onerror=()=>reject(new Error('Không đọc được ảnh.'));
        reader.onload=()=>typeof reader.result==='string'?resolve(reader.result):reject(new Error('Không đọc được ảnh.'));
        reader.readAsDataURL(file);
      });
      const image=new Image();
      image.src=url;
      await image.decode();
      if(!mounted.current)return;
      if(current.current.value!==previous){setStatus('Nội dung đã thay đổi khi đọc ảnh. Hãy chọn lại ảnh.');return;}
      current.current.onChange(previous+' ![Hình vẽ]('+url+')');
      setStatus('Đã chèn ảnh.');
    }catch{if(mounted.current)setStatus('Không đọc được ảnh. Hãy thử một ảnh hợp lệ khác.');}
    finally{if(mounted.current)setBusy(false);}
  }
  return <div className="flex min-w-0 flex-wrap items-center gap-1">
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={event=>{
      const file=event.currentTarget.files?.[0];event.currentTarget.value='';
      if(file&&!busy)void add(file);
    }}/>
    <button type="button" aria-label={label} title={label} disabled={busy} onClick={()=>input.current?.click()} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 disabled:opacity-50">
      <ImagePlus className="h-3.5 w-3.5"/><span>{busy?'Đang đọc…':'Thêm ảnh'}</span>
    </button>
    {status&&<span role="status" className="text-xs text-slate-600">{status}</span>}
  </div>;
}
