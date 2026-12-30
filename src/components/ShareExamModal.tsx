'use client';
import { examCode, examSharePath, examEntryPath, normalizeExamCode } from '@/utils/examCode';

import {confirmCurrentShare} from '@/utils/currentExamShare';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {ExamShareQr} from './ExamShareQr';
import {
  X,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  Share2,
  Clock,
  HelpCircle,
} from 'lucide-react';

export interface ShareExamModalProps {
  isOpen: boolean;
  onClose: () => void;
  actorId: string;
  examIsPublic?: boolean;
  editRevision?: string;
  onUnavailable?: () => void;
  examId: string;
  examTitle: string;
  durationMinutes: number;
  totalQuestions: number;
  classroomHref?: string;
}

export const ShareExamModal: React.FC<ShareExamModalProps> = ({
  isOpen,
  onClose,
  actorId, examIsPublic, editRevision, onUnavailable,
  examId,
  examTitle,
  durationMinutes,
  totalQuestions, classroomHref,
}) => {
  const [codeCopied,setCodeCopied] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manual,setManual]=useState<string|null>(null);
  const [copying,setCopying]=useState(false);

  const [unavailable,setUnavailable]=useState(false);
  const active=useRef(0),pending=useRef(false);
  useEffect(()=>{active.current++;return()=>{active.current++;};},[isOpen,actorId,examId,editRevision]);

  const close=()=>{active.current++;onClose();};
  if (!isOpen) return null;
  if(unavailable)return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
    <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
      <p role="alert">Không xác nhận được phiên đăng nhập hoặc phiên bản đề hiện tại. Mở lại đề từ danh sách trước khi chia sẻ.</p>
      <button type="button" onClick={close} className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-white">Đóng</button>
    </div>
  </div>;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const examUrl = `${origin}${examSharePath(examId)}`;

  const copyValue=async(kind:'code'|'link')=>{
    if(pending.current)return;
    pending.current=true;const request=active.current;
    const value=kind==='code'?examCode(examId):examUrl;
    setManual(null);setCodeCopied(false);setCopied(false);setCopying(true);
    try{
      const fresh=await confirmCurrentShare(actorId,{id:examId,title:examTitle,durationMinutes,totalQuestions,isPublic:examIsPublic,editRevision});
      if(request!==active.current)return;
      if(!fresh){setUnavailable(true);onUnavailable?.();return;}
      await navigator.clipboard.writeText(value);
      if(request!==active.current)return;
      if(kind==='code'){setCodeCopied(true);setTimeout(()=>setCodeCopied(false),2000);}
      else{setCopied(true);setTimeout(()=>setCopied(false),2500);}
    }catch{if(request===active.current)setManual(value);}
    finally{pending.current=false;if(request===active.current)setCopying(false);}
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm transition-opacity">
      <div className="relative w-full min-w-0 max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-gray-100 bg-white p-4 sm:p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
        {/* Close Button */}
        <button
          type="button"
          onClick={close}
          className="absolute right-4 top-4 rounded-xl p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Modal Header */}
        <div className="flex min-w-0 items-center gap-3 mb-4 pr-7">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <Share2 className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-gray-900">Chia sẻ đề thi</h2>
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${examIsPublic===false?'bg-amber-100 text-amber-900':'bg-emerald-100 text-emerald-800'}`}>
                {examIsPublic===false?'Riêng tư':'Công khai'}
              </span>
            </div>
            <p className="text-xs text-gray-500 break-words line-clamp-1">{examTitle}</p>
          </div>
        </div>

        {examIsPublic===false&&<p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Đề đang riêng tư. Học sinh chưa thể vào thi bằng mã, link hoặc QR này. Bạn có thể chuẩn bị chia sẻ trước khi công khai đề.</p>}
        {copying&&<p role="status" className="mb-3 text-xs text-slate-600">Đang xác nhận phiên bản đề để sao chép…</p>}
        {/* Exam Badges */}
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 border border-slate-100">
          <div className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-indigo-600" />
            <span>Thời gian: <strong>{durationMinutes} phút</strong></span>
          </div>
          <span className="text-gray-300">|</span>
          <div className="flex items-center gap-1">
            <HelpCircle className="h-3.5 w-3.5 text-indigo-600" />
            <span>Số câu: <strong>{totalQuestions} câu</strong></span>
          </div>
        </div>

        <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl bg-indigo-50 p-4">
          <div><p className="text-xs text-indigo-700">Mã đề để vào thi</p><strong className="font-mono text-xl tracking-wider text-indigo-950">{examCode(examId)}</strong></div>
          <button type="button" className="text-sm font-semibold text-indigo-700" disabled={copying} onClick={()=>void copyValue('code')}>{codeCopied ? 'Đã chép' : 'Sao chép mã'}</button>
        </div>
        {/* Link Share Box */}
        <div className="mb-5">
          <label className="block text-xs font-semibold text-gray-700 mb-1.5">
            Đường link làm bài trực tiếp cho học sinh:
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              readOnly
              value={examUrl}
              className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-gray-50 px-3.5 py-2.5 text-xs font-mono text-gray-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 select-all"
            />
            <button
              type="button"
              disabled={copying} onClick={()=>void copyValue('link')}
              className={`flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition shadow-sm ${
                copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700 active:scale-95'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Đã chép!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Sao chép</span>
                </>
              )}
            </button>
          </div>
        </div>

        {manual!==null&&<div className="mb-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <p role="alert">Trình duyệt không cho phép sao chép. Hãy chép nội dung bên dưới.</p>
          <input readOnly autoFocus onFocus={e=>e.currentTarget.select()} aria-label="Nội dung chia sẻ cần sao chép"
            className="my-2 w-full rounded-lg border border-amber-200 p-2" value={manual}/>
        </div>}
        {/* QR Code Section */}
        <div className="mb-5 flex flex-col sm:flex-row items-center gap-4 rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
          <div className="shrink-0 rounded-xl bg-white p-2 border border-indigo-100 shadow-sm">
            <ExamShareQr url={examUrl}/>
          </div>
          <div className="text-left space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
              <QrCode className="h-4 w-4 text-indigo-600" />
              <span>Mã QR quét nhanh vào thi</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Học sinh có thể quét mã bằng camera điện thoại. Mã QR được tạo ngay trên thiết bị, không gửi đường dẫn đề ra ngoài.
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-4">
          <button
            type="button"
            onClick={close}
            className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 transition"
          >
            Đóng
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {classroomHref&&<Link href={classroomHref} className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white">Giao đề cho lớp</Link>}
            <Link
              href={`/exam/${examId}`}
              target="_blank"
              className="flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
            >
              <span>Vào thi thử</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/teacher/exams"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition"
            >
              Danh sách đề
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
