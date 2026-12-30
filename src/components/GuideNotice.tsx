'use client';
import {useEffect,useId,useState} from 'react';
import {BookOpen,X} from 'lucide-react';
import Link from 'next/link';
import {useAuth} from '@/context/AuthContext';
import {guideTopics,type GuideTopic} from '@/utils/newUserGuide';

export function GuideNotice({topic,className=''}:{topic:GuideTopic;className?:string}){
  const {user}=useAuth();
  const key=user?'zenox:guide:v1:'+user.id+':'+topic:null;
  const heading=useId();
  const [visibility,setVisibility]=useState<{key:string;closed:boolean}|null>(null);
  useEffect(()=>{
    if(!key)return;
    let closed=false;
    try{closed=localStorage.getItem(key)==='1'}catch{/* Help is still available without storage. */}
    setVisibility({key,closed});
  },[key]);
  if(!key||visibility?.key!==key||visibility.closed)return null;
  const info=guideTopics[topic];
  return <aside aria-labelledby={heading} className={'zx-guide-tip '+className}>
    <span className="zx-guide-tip-icon"><BookOpen size={19} aria-hidden="true"/></span>
    <div className="zx-guide-tip-body">
      <p id={heading} className="font-bold">{info.title}</p>
      <p className="mt-1 text-sm">{info.tip}</p>
      <Link href={'/guide#'+info.id} target="_blank" rel="noopener noreferrer" className="zx-guide-link">Xem hướng dẫn <span aria-hidden="true">↗</span><span className="sr-only"> (mở thẻ mới)</span></Link>
    </div>
    <button type="button" className="zx-guide-dismiss" aria-label={'Ẩn hướng dẫn: '+info.title} title="Ẩn hướng dẫn" onClick={()=>{
      try{localStorage.setItem(key,'1')}catch{}
      setVisibility({key,closed:true});
    }}><X size={18} aria-hidden="true"/></button>
  </aside>;
}
