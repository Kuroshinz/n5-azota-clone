'use client';

import React, {useMemo} from 'react';
import {encodeExamShareQr} from '@/utils/examShareQr';

export function ExamShareQr({url}:{url:string}) {
  const qr=useMemo(()=>{
    try{return encodeExamShareQr(url);}catch{return null;}
  },[url]);
  if(!qr)return <p role="status" className="text-xs text-rose-700">Không tạo được mã QR. Bạn vẫn có thể chia sẻ mã đề hoặc link.</p>;
  return <svg role="img" aria-label="QR Code vào phòng thi" className="h-40 w-40 max-w-full"
    viewBox={`0 0 ${qr.size} ${qr.size}`} xmlns="http://www.w3.org/2000/svg" shapeRendering="crispEdges">
    <rect width={qr.size} height={qr.size} fill="#fff"/>
    <path d={qr.path} fill="#000"/>
  </svg>;
}
