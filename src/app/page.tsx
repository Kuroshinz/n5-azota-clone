'use client';
import {GuideNotice} from '@/components/GuideNotice';
import {SessionRetryNotice} from '@/components/SessionRetryNotice';
import { examCode, examSharePath, examEntryPath, normalizeExamCode } from '@/utils/examCode';
import { submissionCode } from '@/utils/submissionCode';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../context/AuthContext';
import { Exam, Submission } from '../types/exam';
import { KeyRound, Flame } from 'lucide-react';
import {Navbar} from '@/components/Navbar';
import {
  BookOpen,
  Search,
  Clock,
  HelpCircle,
  Play,
  Copy,
  Shield,
  ArrowRight,
  History,
  Check,
  RotateCcw,
  Eye,
  Trophy,
  Calendar,
  ArrowUpRight,
  Globe,
  Lock,
  Edit3,
  Users,
  Plus,
} from 'lucide-react';

type HistorySubmission = Omit<Submission, 'score'> & { score: number | null; scoreHidden?: boolean };

function weekReport(rows: HistorySubmission[], now: number) {
  const day = (ms: number) => Math.floor((ms + 7 * 3600000) / 86400000);
  const today = day(now);
  const monday = today - (today + 3) % 7;
  const records = rows.filter(r => Date.parse(r.submittedAt) <= now);
  const days = new Set(records.map(r => day(Date.parse(r.submittedAt))));
  let streak = 0;
  const last = days.has(today) ? today : today - 1;
  while (days.has(last - streak)) streak++;
  const week = records.filter(r => day(Date.parse(r.submittedAt)) >= monday);
  const graded = week.filter(r => typeof r.score === 'number' && Number.isFinite(r.score) && r.totalScore > 0);
  const avg = graded.length ? (graded.reduce((n,r) => n + 10 * (r.score ?? 0) / r.totalScore, 0) / graded.length).toFixed(1) : '—';
  return { days, monday, today, streak, count: new Set(week.map(r => r.examId)).size, avg };
}

export default function StudentDashboardPage() {
  const router = useRouter();
  const { user, loading: authLoading, sessionUnavailable, refreshUser,classroomRole } = useAuth();
  const student=classroomRole==='student';
 const teacher=classroomRole==='teacher';

  const [loadedExams, setExams] = useState<Exam[]>([]);
  const [loadedSubmissions, setSubmissions] = useState<HistorySubmission[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [examsError,setExamsError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [loadingData, setIsLoading] = useState(true);
  const [confirmedScope, setConfirmedScope] = useState('');
  const currentScope=JSON.stringify([user?.id,refresh]);
  const unknownSession=sessionUnavailable&&!user;
  const confirmed=!authLoading && !unknownSession && confirmedScope===currentScope;
  const isLoading=loadingData||!confirmed;
  const exams=confirmed?loadedExams:[];
  const submissions=confirmed?loadedSubmissions:[];

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'public' | 'private'>('all');
  const [examCodeInput, setExamCodeInput] = useState('');
  const [activeTab, setActiveTab] = useState<'my_exams' | 'history'>('my_exams');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Separate failures from verified empty results and discard responses from an old account.
  useEffect(() => {
    if(authLoading||unknownSession)return;
    const controller=new AbortController();
    const options={cache:'no-store' as const,signal:controller.signal,headers:user?{'x-zenox-expected-user':user.id}:undefined};
    setIsLoading(true);setExamsError(false);setHistoryError(false);setExams([]);setSubmissions([]);
    const fetchExams=fetch(user?'/api/exams':'/api/exams?public=true',options).then(async res=>{
      const data=await res.json();
      if(!res.ok||!data.success||!Array.isArray(data.exams))throw new Error();
      if(!controller.signal.aborted)setExams(data.exams);
    }).catch(()=>{if(!controller.signal.aborted)setExamsError(true);});
    const fetchHistory=user?fetch('/api/submissions?myHistory=true',options).then(async res=>{
      const data=await res.json();
      if(!res.ok||!data.success||!Array.isArray(data.submissions))throw new Error();
      if(!controller.signal.aborted)setSubmissions(data.submissions);
    }).catch(()=>{if(!controller.signal.aborted)setHistoryError(true);}):Promise.resolve();
    Promise.all([fetchExams,fetchHistory]).finally(()=>{if(!controller.signal.aborted){setConfirmedScope(currentScope);setIsLoading(false);}});
    return ()=>controller.abort();
  },[authLoading,unknownSession,user?.id,refresh,currentScope]);

  // Filtered and searched exams
  const filteredExams = useMemo(() => {
    return exams.filter((exam) => {
      const matchQuery =
        exam.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        exam.id.toLowerCase().includes(searchQuery.toLowerCase()) || examCode(exam.id).replace('-', '').includes(searchQuery.trim().toUpperCase().replace('-', ''));

      if (!matchQuery) return false;

      if (selectedFilter === 'public') {
        return exam.isPublic !== false;
      }
      if (selectedFilter === 'private') {
        return exam.isPublic === false;
      }

      return true;
    });
  }, [exams, searchQuery, selectedFilter]);

  const handleCopyLink = (examId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const url = `${window.location.origin}${examSharePath(examId)}`;
    navigator.clipboard.writeText(url);
    setCopiedId(examId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleEnterCode = (e: React.FormEvent) => {
    e.preventDefault();
    const path = examEntryPath(examCodeInput);
    if (path) router.push(path);
    else alert('Mã đề hoặc đường dẫn không hợp lệ.');
  };

  useEffect(() => {
    const sync = () => {
      const history = location.hash === '#history';
      setActiveTab(history ? 'history' : 'my_exams');
      if (history) document.getElementById('my-work')?.scrollIntoView();
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const report = useMemo(() => weekReport(submissions, clock), [submissions, clock]);
  const ready = clock > 0 && !isLoading && !historyError;
  const openList = (tab: typeof activeTab) => {
    setActiveTab(tab);
    window.history.replaceState(null, '', tab === 'history' ? '/#history' : '/');
    window.dispatchEvent(new Event('hashchange'));
    document.getElementById('my-work')?.scrollIntoView({block:'start'});
  };
  if(!authLoading&&unknownSession)return <SessionRetryNotice onRetry={()=>void refreshUser()}/>;
  return (
    <>
      <Navbar sectionLabel={activeTab==='history'?'Lịch sử làm bài':'Trang chủ'}/>
      <div className="zx-home">
      <header className="zd-hero zx-welcome-hero" data-audience={teacher?'teacher':'student'}>
        <div>
          <p className="zd-home-date">{clock ? new Date(clock).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh', weekday:'long',day:'numeric',month:'long'}) : 'Trang chủ'}</p>
          <h1>Xin chào, {user?.fullName || 'bạn'}</h1>
          <p>{teacher?'Chuẩn bị bài mới, giao bài cho lớp và theo dõi tiến độ học tập.':ready && report.days.has(report.today) ? 'Bạn đã học hôm nay. Xem lại kết quả để tìm câu cần ôn.' : 'Sẵn sàng cho một buổi học mới? Chọn bài được giao hoặc nhập mã đề để bắt đầu.'}</p>
          <div className="zx-home-actions">{teacher?<><Link href="/teacher/create" className="zx-home-primary">Soạn đề mới <ArrowRight size={18}/></Link><Link href="/classroom" className="zx-home-secondary">Đến lớp học</Link></>:<>{student&&user&&<Link href="/classroom" className="zx-home-primary">Xem bài được giao <ArrowRight size={18}/></Link>}<button className={student&&user?'zx-home-secondary':undefined} onClick={() => openList('history')}>Xem lịch sử làm bài <ArrowRight size={18}/></button></>}</div>
        </div>
        {!teacher&&ready&&<div className="zd-home-streak"><span><Flame size={22}/></span><div><strong>{report.streak} ngày</strong><p>Chuỗi học tập</p></div></div>}
      </header>
<div className="zd-top">
        <form onSubmit={handleEnterCode}><KeyRound size={20}/><input required aria-label="Mã đề hoặc liên kết" placeholder="Nhập mã đề, VD: K7XM-RT8P" value={examCodeInput} onChange={e => setExamCodeInput(e.target.value)}/><button>Vào thi <ArrowRight size={17}/></button></form>
      </div>
      {user&&activeTab!=='history'&&<GuideNotice topic="quick" className="mb-4"/>}
        
      {(!teacher||activeTab==='history')&&<section className="zd-week">
        <div><h2>Tuần này của bạn</h2><button onClick={() => openList('history')}>Xem lịch sử ›</button></div>
        {!ready ? <p className="p-5" role="status">{historyError ? 'Chưa tải được lịch sử. Hãy tải lại trang.' : 'Đang tải tiến độ…'}</p> :
        <article>
          <div><strong>{report.streak ? report.streak + ' ngày liên tiếp' : 'Bắt đầu chuỗi'}</strong>
            <div className="zd-days">{['T2','T3','T4','T5','T6','T7','CN'].map((name,i) => {
              const day = report.monday + i;
              return <span key={name}><b className={day === report.today ? 'now' : ''}>{report.days.has(day) && <Check size={16} aria-label="Đã làm bài"/>}</b>{day === report.today ? 'Nay' : name}</span>
            })}</div>
          </div>
          <div>Đề đã làm<strong>{report.count}</strong></div>
          <div>Điểm trung bình<strong>{report.avg} <small>/ 10</small></strong></div>
        </article>}
      </section>}
      <main id="my-work" className="zenox-home-content">
        <div className="zenox-section-header">
          <h2>{user ? (student?'Hoạt động gần đây':'Đề và kết quả') : 'Kho đề và luyện tập'}</h2>
          <div className="zenox-home-tabs" role="group" aria-label="Chọn nội dung">
            {!student&&<button type="button" aria-pressed={activeTab === 'my_exams'} onClick={() => openList('my_exams')}>
              <BookOpen size={17} aria-hidden="true" />
              {user ? 'Đề thi của tôi' : 'Đề thi công khai'}
              <span>{examsError||isLoading||authLoading?'—':exams.length}</span>
            </button>}
            {student&&<Link href="/classroom" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-indigo-700"><BookOpen size={17}/> Bài được giao</Link>}
            <button type="button" aria-pressed={activeTab === 'history'} onClick={() => openList('history')}>
              <History size={17} aria-hidden="true" /> Lịch sử làm bài <span>{historyError || isLoading ? '—' : submissions.length}</span>
            </button>
          </div>
        </div>

        {/* TAB 1: MY EXAMS (ĐỀ THI CỦA TÔI) */}
        {activeTab === 'my_exams' && !student && (
          <div className="space-y-6">
            {/* Filter & Search Bar */}
            <div className="zenox-filterbar flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              {/* Search input */}
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Tìm đề theo tên hoặc mã"
                  placeholder="Tìm theo tên hoặc mã đề"
                  className="zenox-search-input"
                />
              </div>

              {/* Filter Buttons */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                <button
                  type="button"
                  aria-pressed={selectedFilter === 'all'}
                  onClick={() => setSelectedFilter('all')}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition shrink-0 cursor-pointer ${
                    selectedFilter === 'all'
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  Tất cả ({examsError||isLoading||authLoading?'—':exams.length})
                </button>
                <button
                  type="button"
                  aria-pressed={selectedFilter === 'public'}
                  onClick={() => setSelectedFilter('public')}
                  className={`flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition shrink-0 cursor-pointer ${
                    selectedFilter === 'public'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <Globe className="h-3 w-3" />
                  <span>Công khai</span>
                </button>
                <button
                  type="button"
                  aria-pressed={selectedFilter === 'private'}
                  onClick={() => setSelectedFilter('private')}
                  className={`flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition shrink-0 cursor-pointer ${
                    selectedFilter === 'private'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <Lock className="h-3 w-3" />
                  <span>Riêng tư</span>
                </button>
              </div>
            </div>

            {/* Exam Cards Grid */}
            {isLoading || authLoading ? (
              <p role="status" className="zenox-empty-state">Đang tải đề thi…</p>
            ) : examsError ? (
              <div role="alert" className="zenox-empty-state">Không tải được danh sách đề thi. <button type="button" className="font-bold underline" onClick={()=>setRefresh(v=>v+1)}>Thử lại danh sách đề</button></div>
            ) : filteredExams.length === 0 ? (
              <div className="zenox-empty-state">
                <BookOpen className="h-10 w-10 text-gray-300 mx-auto mb-3" />
                <h3 className="text-sm font-bold text-gray-800 mb-1">
                  {searchQuery || selectedFilter !== 'all'
                    ? 'Không tìm thấy đề thi phù hợp'
                    : user ? 'Bạn chưa tạo đề thi nào' : 'Chưa có đề thi công khai'}
                </h3>
                <p className="text-xs text-gray-500 max-w-sm mx-auto mb-5">
                  {searchQuery || selectedFilter !== 'all'
                    ? 'Thử tìm với từ khóa khác hoặc xóa bộ lọc.'
                    : user ? 'Tải tệp Word hoặc soạn câu hỏi để tạo đề đầu tiên.' : 'Bạn có thể vào phòng thi bằng mã đề hoặc liên kết được chia sẻ.'}
                </p>
                {(searchQuery || selectedFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedFilter('all');
                    }}
                    className="zenox-primary rounded-xl px-4 py-2 text-sm font-semibold"
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredExams.map((exam) => {
                  const isProctored = exam.settings?.enableProctoring;
                  const totalQ = exam.questions?.length || exam.totalQuestions || 0;
                  const isPublic = exam.isPublic !== false;

                  return (
                    <div
                      key={exam.id}
                      className="zenox-exam-card group flex flex-col justify-between"
                    >
                      <div>
                        {/* Top Badges */}
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <span className="font-mono text-[11px] font-semibold text-gray-400 bg-slate-100 px-2 py-0.5 rounded-md truncate max-w-[130px]">
                            {examCode(exam.id)}
                          </span>

                          <div className="flex items-center gap-1.5">
                            {isPublic ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                                <Globe className="h-3 w-3" />
                                Công khai
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 border border-amber-200">
                                <Lock className="h-3 w-3" />
                                Riêng tư
                              </span>
                            )}

                            {isProctored && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-700 border border-purple-200">
                                <Shield className="h-3 w-3" />
                                Giám sát
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Title */}
                        <h3 className="text-base font-bold text-gray-900 group-hover:text-emerald-800 transition leading-snug line-clamp-2 mb-3">
                          {exam.title}
                        </h3>

                        {/* Exam Specs */}
                        <div className="grid grid-cols-2 gap-2 text-xs text-gray-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100 mb-4">
                          <div className="flex items-center gap-1.5">
                            <HelpCircle className="h-3.5 w-3.5 text-indigo-500" />
                            <span>{totalQ} câu hỏi</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-amber-500" />
                            <span>{exam.durationMinutes || 45} phút</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                            <span>
                              {exam.createdAt
                                ? new Date(exam.createdAt).toLocaleDateString('vi-VN')
                                : 'Hôm nay'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-indigo-600" />
                            <span className="font-semibold text-indigo-700">{exam.submissionCount ?? 0} bài nộp</span>
                          </div>
                        </div>
                      </div>

                      {/* Management & Sharing Action Bar */}
                      <div className="pt-3 border-t border-gray-100 space-y-2">
                        {/* Upper row: Edit & Submissions & Leaderboard */}
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/teacher/edit/${exam.id}`}
                            className="flex-1 flex items-center justify-center gap-1 rounded-xl border border-gray-200 bg-white py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition"
                            title="Sửa đề thi"
                          >
                            <Edit3 className="h-3.5 w-3.5 text-gray-500" />
                            <span>Sửa đề</span>
                          </Link>

                          <Link
                            href={`/teacher/submissions/${exam.id}`}
                            className="flex-1 flex items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50/70 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
                            title="Xem danh sách bài nộp"
                          >
                            <Users className="h-3.5 w-3.5 text-indigo-600" />
                            <span>Bài nộp</span>
                          </Link>

                          <Link
                            href={`/exam/${exam.id}/leaderboard`}
                            className="flex items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
                            title="Xem Bảng Xếp Hạng thí sinh"
                          >
                            <Trophy className="h-3.5 w-3.5 text-amber-600" />
                            <span className="hidden sm:inline">BXH</span>
                          </Link>
                        </div>

                        {/* Lower row: Copy Share Link & Take Test */}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => handleCopyLink(exam.id, e)}
                            className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition cursor-pointer"
                            title="Sao chép link làm bài gửi người khác"
                          >
                            {copiedId === exam.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span>Đã chép link!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 text-emerald-600" />
                                <span>Copy Link thi</span>
                              </>
                            )}
                          </button>

                          <Link
                            href={`/exam/${exam.id}`}
                            className="zenox-primary flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold active:scale-95 transition"
                          >
                            <Play className="h-3.5 w-3.5 fill-white" />
                            <span>Vào thi thử</span>
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MY EXAM HISTORY (LỊCH SỬ BÀI ĐÃ LÀM CỦA TÔI) */}
        {(activeTab === 'history'||student) && (
          <div className="space-y-4">
            {isLoading || authLoading ? (
              <p role="status" className="zenox-empty-state">Đang tải lịch sử…</p>
            ) : historyError ? <p role="alert">Không tải được lịch sử làm bài.</p> : submissions.length === 0 ? (
              <div className="zenox-empty-state">
                <History className="h-10 w-10 text-gray-300 mx-auto mb-3" />
                <h3 className="text-sm font-bold text-gray-800 mb-1">Bạn chưa hoàn thành bài thi nào</h3>
                <p className="text-xs text-gray-500 max-w-sm mx-auto mb-5">
                  Khi bạn tham gia làm bài thi từ link của người khác hoặc đề thi của mình, kết quả điểm số cá nhân sẽ được lưu trữ an toàn tại đây.
                </p>
                {student?<Link href="/classroom" className="zenox-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"><BookOpen className="h-4 w-4"/>Tìm bài được giao</Link>:<button
                  type="button"
                  onClick={() => openList('my_exams')}
                  className="zenox-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>Xem danh sách đề thi của bạn</span>
                </button>}
              </div>
            ) : (
              <div className="rounded-2xl border border-gray-200 bg-white overflow-hidden shadow-xs">
                <div className="bg-slate-50 px-5 py-3 border-b border-gray-200 flex items-center justify-between text-xs font-bold text-gray-700">
                  <span>Bài kiểm tra đã nộp ({submissions.length})</span>
                  <span>Điểm số / Đánh giá</span>
                </div>

                <div className="divide-y divide-gray-100">
                  {submissions.map((sub) => {
                    const score = sub.score ?? 0;
                    const scoreHidden = sub.scoreHidden || sub.score === null;
                    const isHigh = score >= 8.0;
                    const isPass = score >= 5.0;

                    return (
                      <div
                        key={sub.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition"
                      >
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <h4 className="font-bold text-sm text-gray-900 truncate">
                            {(sub as any).examTitle || `Đề thi: ${examCode(sub.examId)}`}
                          </h4>

                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                              Mã đề: {examCode(sub.examId)}
                            </span>
                            <span className="text-xs text-gray-400">
                              {submissionCode(sub.id)} · Nộp lúc: {new Date(sub.submittedAt).toLocaleString('vi-VN')}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 text-xs text-gray-500">
                            {sub.timeSpentSeconds ? (
                              <span className="flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5 text-gray-400" />
                                {Math.floor(sub.timeSpentSeconds / 60)}p {sub.timeSpentSeconds % 60}s
                              </span>
                            ) : null}
                            <span className="flex items-center gap-1">
                              <Shield className="h-3.5 w-3.5 text-gray-400" />
                              Vi phạm tab: {sub.proctoringViolations ?? 0} lần
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-3">
                          <div className="text-right">
                            <div className="text-xl font-black text-emerald-600">
                              {scoreHidden ? 'Chưa công bố' : score.toFixed(2)}{' '}
                              {!scoreHidden && <span className="text-xs font-normal text-gray-400">/ {sub.totalScore}</span>}
                            </div>
                            <span
                              className={`inline-block text-[10px] font-bold uppercase tracking-wider ${
                                isHigh
                                  ? 'text-emerald-600'
                                  : isPass
                                  ? 'text-blue-600'
                                  : 'text-amber-600'
                              }`}
                            >
                              {scoreHidden ? 'Chờ giáo viên' : isHigh ? 'Xuất sắc' : isPass ? 'Đạt' : 'Cần ôn lại'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Link
                              href={`/exam/${sub.examId}/result/${sub.id}`}
                              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 transition"
                              title="Xem chi tiết đáp án và lời giải"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>Kết quả</span>
                            </Link>

                            <Link
                              href={`/exam/${sub.examId}/leaderboard?highlight=${sub.id}`}
                              className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 transition"
                              title="Xem Bảng Xếp Hạng"
                            >
                              <Trophy className="h-3.5 w-3.5 text-amber-600" />
                              <span>BXH</span>
                            </Link>

                            <Link
                              href={`/exam/${sub.examId}`}
                              className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition"
                              title="Làm lại đề thi này"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Làm lại</span>
                            </Link>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
      </div>
    </>
  );
}
