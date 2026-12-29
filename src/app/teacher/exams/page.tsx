'use client';
import {SessionRetryNotice} from '@/components/SessionRetryNotice';
import { confirmCurrentShare } from '@/utils/currentExamShare';
import { examInvite } from '@/utils/examInvite';
import { examCode, examSharePath } from '@/utils/examCode';
import { cloneIntentKey,readCloneIntent,type CloneIntent } from '@/utils/cloneIntent';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { Exam, Submission, ExamSettings, DEFAULT_EXAM_SETTINGS } from '../../../types/exam';
import { periods, periodOf, nextEvent, type Period } from '@/utils/examSchedule';
import { ShareExamModal } from '../../../components/ShareExamModal';
import { ExamSettingsModal } from '../../../components/ExamSettingsModal';
import { Navbar } from '../../../components/Navbar';
import {useAuth} from '@/context/AuthContext';
import {
  Printer,
  BookOpen,
  Plus,
  Clock,
  HelpCircle,
  Copy,
  ExternalLink,
  Users,
  QrCode,
  Calendar,
  Check,
  ShieldCheck,
  Lock,
  Globe,
  Shuffle,
  Loader2,
  Edit3,
  Trash2,
  AlertTriangle,
  Search,
  Settings,
  FileSpreadsheet,
  Trophy,
  PlayCircle,
  CopyPlus,
  List,
  LayoutGrid,
} from 'lucide-react';

export default function TeacherExamsPage() {
  const {user,loading,sessionUnavailable,refreshUser}=useAuth();
  if(loading)return <><Navbar/><p role="status" className="p-6">Đang xác nhận tài khoản…</p></>;
  if(sessionUnavailable&&!user)return <SessionRetryNotice onRetry={()=>void refreshUser()}/>;
  if(!user)return <><Navbar/><p role="alert" className="p-6">Đăng nhập để quản lý đề thi. <Link href="/login" className="font-bold underline">Đăng nhập</Link></p></>;
  return <TeacherExamWorkspace key={user.id} actorId={user.id}/>;
}

function TeacherExamWorkspace({actorId}:{actorId:string}) {
  const actorHeaders={'x-zenox-expected-user':actorId};
  const listRequest=React.useRef(0);
  const sharePending=React.useRef(false);
  const [checkingShare,setCheckingShare]=useState(false);
  const [exams, setExams] = useState<Exam[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedShareExam, setSelectedShareExam] = useState<Exam | null>(null);
  const [selectedSettingsExam, setSelectedSettingsExam] = useState<Exam | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [examToDelete, setExamToDelete] = useState<Exam | null>(null);
  const [deleteError,setDeleteError]=useState('');
  const [deleteConfirmation,setDeleteConfirmation]=useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [viewMode,setViewMode]=useState<'list'|'cards'>('cards');
  const [byTime, setByTime] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'proctoring' | 'practice' | 'public' | 'private'>('all');
  const [cloningId, setCloningId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const cloneBusy=React.useRef(false);
  const [pendingClone,setPendingClone]=useState<CloneIntent|null>(null);
  const [cloneStorageBlocked,setCloneStorageBlocked]=useState(false);
  const [cloneError,setCloneError]=useState('');
  const intentKey=cloneIntentKey(actorId);
  useEffect(()=>{
    try{
      const raw=sessionStorage.getItem(intentKey);
      if(raw!==null){
        const intent=readCloneIntent(raw,actorId);
        if(!intent)throw new Error();
        setPendingClone(intent);
      }
    }catch{setCloneStorageBlocked(true);}
  },[intentKey,actorId]);

  const submitCloneIntent=async(intent:CloneIntent)=>{
    if(cloneBusy.current)return;
    cloneBusy.current=true;
    setCloningId(intent.sourceId);setCloneError('');
    const raw=JSON.stringify(intent);
    const clearIntent=()=>{
      if(sessionStorage.getItem(intentKey)!==raw)throw new Error();
      sessionStorage.removeItem(intentKey);setPendingClone(null);
    };
    try{
      if(sessionStorage.getItem(intentKey)!==raw){setCloneStorageBlocked(true);return;}
      const res=await fetch('/api/exams/'+encodeURIComponent(intent.sourceId),{
        method:'POST',headers:{'Content-Type':'application/json',...actorHeaders,'x-exam-edit-revision':intent.revision},
        body:JSON.stringify({action:'clone',requestId:intent.requestId}),
      });
      const data=await res.json();
      if(res.ok&&data.success&&typeof data.exam?.id==='string'&&typeof data.exam.title==='string'){
        clearIntent();
        setToastMessage(data.alreadyCloned?'Đã xác nhận bản sao: "'+data.exam.title+'".':'Đã tạo bản sao riêng tư: "'+data.exam.title+'". Hãy đặt lịch và công khai khi sẵn sàng.');
        setPeriod('all');setStatusFilter('all');setSearchQuery(data.exam.title);
        setExams(list=>[data.exam,...list.filter(e=>e.id!==data.exam.id)]);
        setTimeout(()=>setToastMessage(null),7000);
        try{
          const request=++listRequest.current;
          const freshRes=await fetch('/api/exams',{cache:'no-store',headers:actorHeaders});
          const freshData=await freshRes.json();
          if(request!==listRequest.current)return;
          if(freshRes.ok&&freshData.success&&Array.isArray(freshData.exams))setExams(freshData.exams);
          else if(freshRes.status===401||freshData.code==='EXAM_EDITOR_IDENTITY_CHANGED'){
            setExams([]);setFailed(true);setToastMessage(null);
          }
        }catch{}
      }else if(res.status>=400&&res.status<500&&res.status!==408&&res.status!==429){
        clearIntent();
        setCloneError((data.error||'Không thể xác nhận bản sao.')+' Kiểm tra danh sách trước khi tạo bản sao khác.');
      }else{
        setCloneError('Chưa xác nhận được bản sao. Thử xác nhận lại cùng yêu cầu.');
      }
    }catch{
      setCloneError('Chưa xác nhận được bản sao. Thử xác nhận lại cùng yêu cầu.');
    }finally{cloneBusy.current=false;setCloningId(null);}
  };

  const handleDuplicateExam=async(exam:Exam)=>{
    if(cloneBusy.current||pendingClone||cloneStorageBlocked)return;
    if(!exam.editRevision){setCloneError('Chưa xác nhận phiên bản đề. Hãy tải lại danh sách.');return;}
    try{
      const raw=sessionStorage.getItem(intentKey);
      if(raw!==null){
        const existing=readCloneIntent(raw,actorId);
        if(!existing)throw new Error();
        setPendingClone(existing);return;
      }
      const intent={actorId,sourceId:exam.id,revision:exam.editRevision,requestId:crypto.randomUUID()};
      const serialized=JSON.stringify(intent);
      if(!readCloneIntent(serialized,actorId))throw new Error();
      sessionStorage.setItem(intentKey,serialized);
      setPendingClone(intent);
      await submitCloneIntent(intent);
    }catch{setCloneStorageBlocked(true);}
  };

  // Sync with Server Database
  const loadExams = async () => {
    const request=++listRequest.current;
    settingsRequest.current++;
    setSelectedSettingsExam(null);setSelectedShareExam(null);setExamToDelete(null);
    setManual(null);setCopiedId(null);setToastMessage(null);
    setIsLoading(true);
    setFailed(false);
    setExams([]);
    try {
      const res = await fetch('/api/exams', { cache: 'no-store',headers:actorHeaders });
      const data = await res.json();
      if(request!==listRequest.current)return;
      if (!res.ok || !data.success || !Array.isArray(data.exams)) throw new Error();
      setExams(data.exams);
    } catch {
      if(request===listRequest.current)setFailed(true);
    } finally {
      if(request===listRequest.current)setIsLoading(false);
    }
  };

  useEffect(() => {
    loadExams();
    return ()=>{listRequest.current++;settingsRequest.current++;};
  }, []);

  const [manual, setManual] = useState<{id:string; text:string} | null>(null);
  const invalidateShare=()=>{
    listRequest.current++;settingsRequest.current++;
    setExams([]);setSelectedShareExam(null);setSelectedSettingsExam(null);setExamToDelete(null);
    setManual(null);setCopiedId(null);setToastMessage(null);setFailed(true);setIsLoading(false);
  };
  const withCurrentShare=async(exam:Exam,perform:(fresh:Exam,request:number)=>void|Promise<void>)=>{
    if(sharePending.current)return;
    sharePending.current=true;setCheckingShare(true);setManual(null);setCopiedId(null);
    const request=listRequest.current;
    try{
      const fresh=await confirmCurrentShare(actorId,exam);
      if(request!==listRequest.current)return;
      if(!fresh){invalidateShare();return;}
      await perform(fresh,request);
    }finally{sharePending.current=false;setCheckingShare(false);}
  };
  const copy = (exam: Exam, kind: 'code' | 'link' | 'invite') => withCurrentShare(exam,async(fresh,request)=>{
    const text = kind === 'code' ? examCode(fresh.id) : kind === 'link'
      ? window.location.origin + examSharePath(fresh.id)
      : examInvite(fresh.id, fresh.title, window.location.origin);
    const key = kind + ':' + fresh.id;
    try {
      await navigator.clipboard.writeText(text);
      if(request!==listRequest.current)return;
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(current => current === key ? null : current), 2200);
    } catch {
      if(request===listRequest.current)setManual({id: fresh.id, text});
    }
  });

  const handleDeleteExam = async () => {
    if (!examToDelete || deletingId || deleteConfirmation!=='XÓA') return;
    if(!Number.isSafeInteger(examToDelete.submissionCount)){setDeleteError('Chưa xác nhận số bài nộp. Hãy tải lại danh sách.');return;}
    if(!examToDelete.editRevision){setDeleteError('Chưa xác nhận phiên bản đề. Hãy tải lại danh sách.');return;}
    const id = examToDelete.id;
    setDeleteError('');
    setDeletingId(id);

    try {
      const res = await fetch(`/api/exams/${id}`, {
        method: 'DELETE',
        headers:{...actorHeaders,'x-exam-edit-revision':examToDelete.editRevision,'x-zenox-confirm-purge-count':String(examToDelete.submissionCount)},
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setExams(prev => prev.filter(e => e.id !== id));
        setExamToDelete(null);
      } else {
        setDeleteError(data.error || 'Chưa xác nhận xóa đề thi. Hãy tải lại danh sách.');
      }
    } catch (e) {
      setDeleteError('Chưa xác nhận được việc xóa. Tải lại danh sách trước khi thao tác tiếp.');
    } finally {
      setDeletingId(null);
    }
  };

  const settingsRequest=React.useRef(0);
  const handleOpenSettings=async(id:string)=>{
    const request=++settingsRequest.current;
    try{
      const res=await fetch('/api/exams/'+encodeURIComponent(id),{cache:'no-store',headers:actorHeaders});
      const data=await res.json();
      if(request!==settingsRequest.current)return;
      if(!res.ok||!data.success||!data.isAuthor||typeof data.exam?.editRevision!=='string')throw new Error();
      setSelectedSettingsExam(data.exam);
    }catch{
      if(request===settingsRequest.current){setToastMessage('Chưa tải được cấu hình mới nhất. Vui lòng thử lại.');setTimeout(()=>setToastMessage(null),5000);}
    }
  };

  const handleSaveSettings = async (updatedSettings: ExamSettings) => {
    if (!selectedSettingsExam?.editRevision) throw new Error('Chưa xác nhận được phiên bản đề cần lưu.');
    const id = selectedSettingsExam.id;
    let res: Response;
    try {
      res = await fetch(`/api/exams/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json',...actorHeaders },
        body: JSON.stringify({ settings: updatedSettings,editRevision:selectedSettingsExam.editRevision }),
      });
    } catch {
      throw new Error('Mất kết nối. Cấu hình chưa được xác nhận, hãy thử lại.');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok || data?.success !== true || data.exam?.id !== id || !data.exam.settings) {
      throw new Error(res.status===409 ? (data?.error||'Đề đã thay đổi.')+' Cấu hình chưa được ghi đè. Đóng và mở lại để xem cấu hình mới nhất.' : data?.error||'Máy chủ chưa xác nhận lưu cấu hình. Hãy thử lại.');
    }
    setExams(prev => prev.map(e => e.id === id ? { ...e, settings: data.exam.settings,editRevision:data.exam.editRevision } : e));
    setToastMessage('Đã lưu cấu hình đề thi.');
    setTimeout(() => setToastMessage(null), 5000);
  };

  const matching = useMemo(() => {
    return exams.filter(exam => {
      const matchSearch =
        exam.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        exam.id.toLowerCase().includes(searchQuery.toLowerCase()) || examCode(exam.id).replace('-', '').includes(searchQuery.trim().toUpperCase().replace('-', ''));

      if (!matchSearch) return false;

      if (statusFilter === 'proctoring') return exam.settings?.enableProctoring;
      if (statusFilter === 'practice') return !exam.settings?.enableProctoring;
      if (statusFilter === 'public') return exam.isPublic !== false;
      if (statusFilter === 'private') return exam.isPublic === false;

      return true;
    });
  }, [exams, searchQuery, statusFilter]);

  const filteredExams = matching.filter(exam => period === 'all' || periodOf(exam.settings, now) === period);
  if (byTime) filteredExams.sort((a, b) => nextEvent(a.settings, now) - nextEvent(b.settings, now));

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <Navbar />

      <main className="zx-exam-library mx-auto max-w-7xl px-4 sm:px-6 pt-6 space-y-5">
        {/* Header */}
        <div className="zx-page-heading flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
              Kho đề thi
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Theo dõi lịch mở đề, chia sẻ phòng thi và xem bảng điểm.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/teacher/create"
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs shadow-indigo-100 hover:bg-indigo-700 active:scale-95 transition"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo đề thi mới</span>
            </Link>
          </div>
        </div>

        {toastMessage && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-900">{toastMessage}</p>}
        {cloneError && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">{cloneError}</p>}
        {cloneStorageBlocked ? <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Không thể xác nhận yêu cầu nhân bản đã lưu. Kiểm tra danh sách và tải lại trang trước khi nhân bản.</p> :
          pendingClone && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 space-y-2">
            <p>{cloningId?'Đang xác nhận bản sao…':'Chưa xác nhận được bản sao. Yêu cầu cũ được giữ để tránh tạo trùng.'}</p>
            <button type="button" disabled={cloningId!==null} onClick={()=>void submitCloneIntent(pendingClone)} className="rounded-lg bg-indigo-600 px-3 py-2 font-semibold text-white disabled:opacity-50">Thử xác nhận bản sao</button>
          </div>}

        <div className="zx-library-periods grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(periods) as Period[]).map(key => (
            <button key={key} aria-pressed={key === period} onClick={() => setPeriod(key)}
              className={`flex items-center justify-between rounded-2xl border p-4 text-sm font-semibold ${key === period ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'}`}>
              {periods[key]}
              <span className="text-xl font-black">{failed || isLoading ? '—' : matching.filter(e => key === 'all' || periodOf(e.settings, now) === key).length}</span>
            </button>
          ))}
        </div>
        {/* Search & Filter Bar */}
        <div className="zx-library-toolbar flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-gray-200/80">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              aria-label="Tìm kiếm đề thi"
              placeholder="Tìm kiếm theo tiêu đề hoặc mã đề..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            />
          </div>

          <select aria-label="Loại đề" value={statusFilter} onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-xl border border-gray-200 p-2 text-sm">
            <option value="all">Mọi loại đề</option>
            <option value="proctoring">Có giám sát</option>
            <option value="practice">Không giám sát</option>
            <option value="public">Công khai</option>
            <option value="private">Riêng tư</option>
          </select>
          <select aria-label="Sắp xếp" value={byTime ? 'time' : 'default'} onChange={e => setByTime(e.target.value === 'time')}
            className="rounded-xl border border-gray-200 p-2 text-sm">
            <option value="default">Thứ tự mặc định</option>
            <option value="time">Sắp mở hoặc đóng trước</option>
          </select>
        </div>
        <div className="zx-library-view flex items-center justify-between gap-2"><p className="text-sm font-semibold text-slate-600" aria-live="polite">{!failed&&!isLoading?filteredExams.length+" đề phù hợp":"Danh sách đề thi"}</p><div className="zx-view-switch" role="group" aria-label="Kiểu hiển thị kho đề"><button type="button" aria-label="Dạng danh sách" aria-pressed={viewMode==='list'} onClick={()=>setViewMode('list')}><List size={18}/><span>Danh sách</span></button><button type="button" aria-label="Dạng thẻ" aria-pressed={viewMode==='cards'} onClick={()=>setViewMode('cards')}><LayoutGrid size={17}/><span>Thẻ</span></button></div></div>
        {isLoading && <p role="status">Đang tải đề thi…</p>}
        {failed && <p role="alert" className="rounded-xl bg-rose-50 p-5 text-rose-800">
          Không tải được danh sách đề. Xác nhận lại đúng tài khoản nếu phiên đăng nhập thay đổi. <button className="font-bold underline" onClick={loadExams}>Thử lại</button>
        </p>}
        {!failed && !isLoading && exams.length > 0 && !filteredExams.length && (
          <div className="rounded-2xl bg-white p-8 text-center text-sm">
            Không có đề phù hợp. <button className="font-bold text-indigo-700" onClick={() => {
              setPeriod('all'); setStatusFilter('all'); setSearchQuery('');
            }}>Xóa bộ lọc</button>
          </div>
        )}
        {/* Empty State */}
        {!failed && exams.length === 0 && !isLoading && (
          <div className="my-12 rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-xs max-w-lg mx-auto">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <BookOpen className="h-8 w-8" />
            </div>
            <h3 className="text-base font-bold text-gray-900 mb-1">Chưa có đề thi nào</h3>
            <p className="text-xs text-gray-500 mb-6">
              Bạn chưa tạo đề thi nào. Hãy bắt đầu bằng cách tải lên file Word (.docx), Markdown (.md), PDF hoặc nhập đề thi trực tiếp!
            </p>
            <Link
              href="/teacher/create"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 transition"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo đề thi ngay</span>
            </Link>
          </div>
        )}

        {checkingShare&&<p role="status" className="mb-3 text-sm text-slate-600">Đang xác nhận phiên bản đề để chia sẻ…</p>}
        {/* Exams Grid */}
        <div className={viewMode==='list'?'zx-exam-list':'zx-exam-cards grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3'}>
          {filteredExams.map(exam => {
            const submissionsCount = typeof exam.submissionCount==='number'&&Number.isSafeInteger(exam.submissionCount)&&exam.submissionCount>=0?exam.submissionCount:null;
            const state = periodOf(exam.settings, now);
            const time = state === 'upcoming' ? exam.settings?.startTime : exam.settings?.endTime;
            const createdDate = new Date(exam.createdAt).toLocaleDateString('vi-VN');
            const isPublic = exam.isPublic !== false;

            return (
              <div
                key={exam.id}
                className="group zx-exam-row flex min-w-0 flex-col justify-between rounded-xl border border-gray-200/80 bg-white p-4 transition hover:border-indigo-300"
              >
                <div className="zx-exam-info">
                  <div className="mb-3 flex items-center justify-between">
                    <button type="button" disabled={checkingShare} onClick={() => copy(exam, 'code')} aria-label={'Sao chép mã đề ' + examCode(exam.id)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100">
                      <Copy className="h-3 w-3" />
                      <span aria-live="polite">{copiedId === 'code:' + exam.id ? 'Đã chép mã' : examCode(exam.id)}</span>
                    </button>
                    <span className="flex items-center gap-1 text-[11px] text-gray-400">
                      <Calendar className="h-3 w-3" />
                      {createdDate}
                    </span>
                  </div>

                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-lg px-2 py-1 font-bold ${state === 'open' ? 'bg-emerald-50 text-emerald-800' : state === 'upcoming' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{periods[state]}</span>
                    {time && Number.isFinite(Date.parse(time)) && <span className="text-slate-600">
                      {state === 'upcoming' ? 'Mở' : 'Đóng'} lúc {new Date(time).toLocaleString('vi-VN', {dateStyle:'short', timeStyle:'short'})}
                    </span>}
                  </div>
                  <h3 className="text-base font-bold text-gray-900 group-hover:text-indigo-600 transition break-words line-clamp-2">
                    {exam.title}
                  </h3>

                  {/* Settings Badges */}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {isPublic ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                        <Globe className="h-3 w-3" />
                        Công khai
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 border border-amber-200">
                        <Lock className="h-3 w-3" />
                        Riêng tư
                      </span>
                    )}

                    {exam.settings?.enableProctoring ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 border border-indigo-200">
                        <ShieldCheck className="h-3 w-3" />
                        Giám sát thi
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700 border border-slate-200">
                        <BookOpen className="h-3 w-3" />
                        Ôn tập
                      </span>
                    )}

                    {exam.settings?.password && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 border border-amber-200">
                        <Lock className="h-3 w-3" />
                        Mật khẩu PIN
                      </span>
                    )}

                    {(exam.settings?.shuffleQuestions || exam.settings?.shuffleOptions) && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700 border border-purple-200">
                        <Shuffle className="h-3 w-3" />
                        Đảo đề
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-4 text-xs text-gray-500">
                    <div className="flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-gray-400" />
                      <span>{exam.durationMinutes} phút</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <HelpCircle className="h-4 w-4 text-gray-400" />
                      <span>{exam.totalQuestions} câu hỏi</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Users className="h-4 w-4 text-indigo-600" />
                      <strong className="text-indigo-700">{submissionsCount===null?'Chưa xác nhận số bài nộp':submissionsCount+' bài nộp'}</strong>
                    </div>
                  </div>
                </div>

                <div className="zx-exam-actions mt-4 border-t border-gray-100 pt-4 space-y-2">
                  {/* Primary Action: View Submissions / Gradebook */}
                  <Link
                    href={`/teacher/submissions/${exam.id}`}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-indigo-50 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition shadow-2xs"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-indigo-600" />
                    <span>Xem bảng điểm bài nộp{submissionsCount===null?'':' ('+submissionsCount+')'}</span>
                  </Link>

                  <Link href={'/classroom?exam='+encodeURIComponent(exam.id)+'#classroom-library'} className="w-full flex items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-white py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50"><Users className="h-4 w-4"/>Giao cho lớp</Link>
                  {/* Row 1.5: Làm thử & Nhân bản */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/exam/${exam.id}?preview=true`}
                      target="_blank"
                      className="min-w-0 flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition shadow-2xs"
                      title="Làm thử đề thi với vai trò giáo viên (không lưu điểm)"
                    >
                      <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Làm thử</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDuplicateExam(exam)}
                      disabled={cloningId!==null||pendingClone!==null||cloneStorageBlocked}
                      className="min-w-0 flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50/80 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-100 transition shadow-2xs cursor-pointer disabled:opacity-50"
                      title="Tạo bản sao riêng tư, không kế thừa lịch thi cũ"
                    >
                      <CopyPlus className="h-3.5 w-3.5 text-purple-600" />
                      <span>{cloningId === exam.id ? 'Đang chép...' : 'Nhân bản'}</span>
                    </button>
                  </div>

                  {!isPublic&&<p className="text-xs text-amber-800">Đề riêng tư; học sinh chưa thể vào thi qua mã, link hay QR.</p>}
                  <button type="button" disabled={checkingShare} onClick={() => copy(exam, 'invite')}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-50 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100">
                    <Copy className="h-4 w-4" />
                    <span aria-live="polite">{copiedId === 'invite:' + exam.id ? 'Đã chép lời mời' : 'Chép lời mời vào thi'}</span>
                  </button>
                  {manual?.id === exam.id && (
                    <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                      <p role="alert">Trình duyệt không cho phép sao chép. Hãy sao chép nội dung bên dưới.</p>
                      <textarea readOnly autoFocus onFocus={e => e.target.select()} aria-label="Nội dung cần sao chép"
                        className="my-2 w-full rounded-lg p-2" rows={4} value={manual.text} />
                      <button type="button" onClick={() => setManual(null)} className="font-bold">Đóng</button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={checkingShare} onClick={() => copy(exam, 'link')}
                      className="min-w-0 flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                    >
                      {copiedId === 'link:' + exam.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="text-emerald-600">Đã chép link</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-gray-500" />
                          <span>Chép link</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={checkingShare} onClick={() => void withCurrentShare(exam,fresh=>setSelectedShareExam(fresh))}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                      title="Mã QR & Chia sẻ nâng cao"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>QR</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenSettings(exam.id)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition cursor-pointer"
                      title="Cấu hình đề thi"
                    >
                      <Settings className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Row 3: Edit & Leaderboard & Delete Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/teacher/edit/${exam.id}`}
                      className="min-w-0 flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-gray-500" />
                      <span>Sửa nội dung</span>
                    </Link>

                    <Link
                      href={`/exam/${exam.id}/leaderboard`}
                      className="flex items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50/80 px-2.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 transition shadow-2xs"
                      title="Xem Bảng Xếp Hạng thí sinh"
                    >
                      <Trophy className="h-3.5 w-3.5 text-amber-600" />
                      <span>BXH</span>
                    </Link>

                    <Link
                      href={`/exam/${exam.id}/print`}
                      target="_blank"
                      className="flex items-center justify-center gap-1 rounded-xl border border-blue-200 bg-blue-50/70 px-2.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition shadow-2xs"
                      title="In đề thi giấy hoặc Xuất file Word (.doc)"
                    >
                      <Printer className="h-3.5 w-3.5 text-blue-600" />
                      <span className="hidden sm:inline">In/Word</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {setDeleteError('');setDeleteConfirmation('');setExamToDelete(exam);}}
                      disabled={submissionsCount===null}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-rose-200 bg-rose-50/50 text-rose-600 hover:bg-rose-100 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      title={submissionsCount===null?"Chưa xác nhận số bài nộp — tải lại danh sách":"Xóa đề thi"}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* Share Modal */}
      {selectedShareExam && (
        <ShareExamModal
          isOpen={true}
          onClose={() => setSelectedShareExam(null)}
          actorId={actorId}
          examIsPublic={selectedShareExam.isPublic}
          editRevision={selectedShareExam.editRevision}
          onUnavailable={invalidateShare}
          examId={selectedShareExam.id}
          examTitle={selectedShareExam.title}
          durationMinutes={selectedShareExam.durationMinutes}
          totalQuestions={selectedShareExam.totalQuestions}
        />
      )}

      {/* Exam Settings Modal */}
      {selectedSettingsExam && (
        <ExamSettingsModal
          isOpen={true}
          onClose={() => {settingsRequest.current++;setSelectedSettingsExam(null);}}
          settings={selectedSettingsExam.settings || DEFAULT_EXAM_SETTINGS}
          onSaveSettings={handleSaveSettings}
        />
      )}

      {/* Delete Confirmation Modal */}
      {examToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-exam-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <AlertTriangle className="h-6 w-6" />
            </div>

            <h3 id="delete-exam-title" className="text-base font-bold text-gray-900 mb-2">
              Xác nhận xóa đề thi?
            </h3>
            <p className="text-xs text-gray-500 mb-6 leading-relaxed">
              Bạn có chắc chắn muốn xóa đề thi{' '}
              <strong className="text-gray-900 font-semibold">&quot;{examToDelete.title}&quot;</strong>?
              Đề và {examToDelete.submissionCount??'chưa xác định'} bài nộp trực tiếp sẽ bị xóa vĩnh viễn, không thể khôi phục. Bài giao và điểm Classroom vẫn giữ nguyên.
            </p>

            <label className="mb-3 block text-sm font-semibold text-rose-900">Nhập XÓA để xác nhận<input aria-label="Nhập XÓA để xác nhận" value={deleteConfirmation} onChange={e=>setDeleteConfirmation(e.target.value)} className="mt-1 w-full rounded-lg border border-rose-200 p-2" autoComplete="off" disabled={deletingId!==null}/></label>
            {deleteError&&<div role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-xs text-rose-900">
              <p>{deleteError}</p>
              <button type="button" className="mt-2 font-bold underline" onClick={()=>{setExamToDelete(null);loadExams();}}>Tải lại danh sách</button>
            </div>}
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                disabled={deletingId!==null}
                onClick={() => setExamToDelete(null)}
                className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleDeleteExam}
                disabled={deletingId !== null||deleteConfirmation!=='XÓA'}
                className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 transition cursor-pointer disabled:opacity-50"
              >
                {deletingId ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang xóa...</span>
                  </>
                ) : (
                  <span>Xóa vĩnh viễn</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
