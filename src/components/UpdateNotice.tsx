'use client';
import Link from 'next/link';
import {Bell,ArrowRight,X} from 'lucide-react';
import {useEffect,useState} from 'react';
import {latestRelease,releaseDate} from '@/utils/releaseNotes';

const storageKey='zenox:release-dismissed';
export function UpdateNotice(){
  const [visible,setVisible]=useState(false);
  useEffect(()=>{try{setVisible(localStorage.getItem(storageKey)!==latestRelease.id)}catch{setVisible(true)}},[]);
  if(!visible)return null;
  return <aside className="zx-update-notice" aria-label="Thông báo cập nhật mới">
    <Bell size={20} aria-hidden="true"/>
    <div><div className="zx-update-meta">Cập nhật {releaseDate(latestRelease.date)} · {latestRelease.id}</div>
      <strong>{latestRelease.title}</strong><p>{latestRelease.summary}</p>
      <Link href="/updates">Xem lịch sử cập nhật <ArrowRight size={15}/></Link>
    </div>
    <button type="button" aria-label="Ẩn thông báo cập nhật" onClick={()=>{setVisible(false);try{localStorage.setItem(storageKey,latestRelease.id)}catch{}}}><X size={18}/></button>
  </aside>;
}
