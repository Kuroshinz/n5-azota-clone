'use client';
import {SessionRetryNotice} from '@/components/SessionRetryNotice';
import { examCode, examSharePath, examEntryPath, normalizeExamCode } from '@/utils/examCode';
import { submissionCode } from '@/utils/submissionCode';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../../context/AuthContext';
import { Exam, Submission } from '../../../../types/exam';
import { calculateScore } from '../../../../storage/examStorage';
import { QuestionCard } from '../../../../components/QuestionCard';
import { Navbar } from '../../../../components/Navbar';
import {
  ArrowLeft,
  Users,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Clock,
  User,
  Eye,
  Loader2,
  Search,
  Phone,
  FileCheck2,
  Calendar,
  ExternalLink,
  Download,
  Award,
  TrendingUp,
  Filter,
  Check,
  X,
  FileSpreadsheet,
} from 'lucide-react';

import { filteredGrades, scaled, csvDocument, gradeRows, type AttemptMode, type GradeFilter, type GradeSort } from '@/utils/submissionAnalysis';

function breakdown(exam: Exam, rows: Submission[]) {
  return exam.questions.map((q, index) => {
    const single = { ...exam, questions: [q] };
    const keyed = q.type === 'true_false' ? q.subItems?.length === 4 && q.subItems.every(i => typeof i.correctAnswer === 'boolean')
      : q.type === 'short_answer' ? q.acceptedAnswers?.some(a => a.trim()) : !!q.correctAnswer;
    let blank = 0, correct = 0;
    for (const row of rows) {
      const a = row.answers?.[q.id];
      if (a == null || (typeof a === 'string' ? !a.trim() : !Object.values(a).some(v => typeof v === 'boolean'))) blank++;
      else if (keyed) correct += calculateScore(single, row.answers).correctCount;
    }
    return { index, label: q.content || q.rawText, blank, correct, keyed };
  }).sort((a,b) => Number(!!b.keyed) - Number(!!a.keyed) || a.correct - b.correct || b.blank - a.blank);
}

export default function TeacherSubmissionsPage() {
  const params = useParams();
  const router = useRouter();
  const examId = (params?.id as string) || '';
  const { user, loading: authLoading, sessionUnavailable, refreshUser } = useAuth();

  const [exam, setExam] = useState<Exam | null>(null);
  const [papers,setPapers]=useState<Record<string,Exam>>({}),[currentVersion,setCurrentVersion]=useState('');
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [picked, setSelectedSub] = useState<Submission | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<GradeFilter>('all');
  const [sortBy, setSortBy] = useState<GradeSort>('date_desc');
  const [isUnauthorized, setIsUnauthorized] = useState(false);

  const [mode, setMode] = useState<AttemptMode>('all');
  const [refresh, setRefresh] = useState(0);
  const [failed, setFailed] = useState(false);
  const [identityChanged,setIdentityChanged]=useState(false);
  const [showQuestions, setShowQuestions] = useState(false);
  const [scope, setScope] = useState('');
  const currentScope = JSON.stringify([examId, user?.id, refresh]);

  const [exporting,setExporting]=useState(false);
  const [exportNotice,setExportNotice]=useState('');
  const pendingExport=useRef(false),mounted=useRef(false),scopeRef=useRef(currentScope);
  const filterScope=JSON.stringify([mode,searchTerm,filterType,sortBy,showQuestions]);
  const filterRef=useRef(filterScope);
  scopeRef.current=currentScope;filterRef.current=filterScope;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);

  useEffect(() => {
    if (authLoading || !user || !examId) return;
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: 'no-store' as const, headers: {'x-zenox-expected-user':user.id} };
    setIsLoading(true);
    setFailed(false);
    setExportNotice('');
    setIdentityChanged(false);
    setIsUnauthorized(false);
    // One authorized read snapshot: never pair a previous paper with newer grades.
    fetch('/api/submissions?examId=' + encodeURIComponent(examId) + '&includePaper=true', options).then(async response => {
      if (response.status===409) {
        if(!controller.signal.aborted){setIdentityChanged(true);setFailed(true);}
        return;
      }
      if ([401,403].includes(response.status)) {
        if (!controller.signal.aborted) setIsUnauthorized(true);
        return;
      }
      if (!response.ok) throw new Error();
      const results = await response.json();
      if (controller.signal.aborted) return;
      if (!results.success || !results.exam || results.exam.id!==examId || !Array.isArray(results.submissions)) throw new Error();
      if (results.isAuthor !== true) {
        setIsUnauthorized(true);
        return;
      }
      setExam(results.exam);setPapers(results.papers??{});setCurrentVersion(results.examVersion??'');
      setSubmissions(results.submissions);
      setScope(currentScope);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setIsLoading(false);
    });
    return () => controller.abort();
  }, [authLoading, user?.id, examId, refresh, currentScope]);

  // Use identical selection for the displayed and freshly exported snapshot.
  const filteredSubmissions=useMemo(()=>filteredGrades(submissions,mode,searchTerm,filterType,sortBy),
    [submissions,mode,searchTerm,filterType,sortBy]);

  // Summary Metrics
  const stats = useMemo(() => {
    if (filteredSubmissions.length === 0) {
      return { pass: 0, total: 0, avgScore: 0, maxScore: 0, minScore: 0, violationCount: 0 };
    }
    const total = filteredSubmissions.length;
    let sumScore = 0;
    let max = -Infinity;
    let min = Infinity;
    let violations = 0;

    filteredSubmissions.forEach(s => {
      sumScore += scaled(s);
      if (scaled(s) > max) max = scaled(s);
      if (scaled(s) < min) min = scaled(s);
      const report = s.proctoringReport;
      if ((report?.outScreenCount || 0) > 0 || (report?.fullscreenExitCount || 0) > 0) {
        violations++;
      }
    });

    return {
      pass: filteredSubmissions.filter(s => scaled(s) >= 5).length,
      total,
      avgScore: Number((sumScore / total).toFixed(2)),
      maxScore: Number(max.toFixed(2)),
      minScore: Number(min.toFixed(2)),
      violationCount: violations,
    };
  }, [filteredSubmissions]);

  const selectedSub = filteredSubmissions.find(s => s.id === picked?.id) ?? filteredSubmissions[0];
  const bins = [0,0,0,0];
  for (const row of filteredSubmissions) {
    const mark = scaled(row);
    bins[mark < 5 ? 0 : mark < 6.5 ? 1 : mark < 8 ? 2 : 3]++;
  }
  const currentRows=useMemo(()=>filteredSubmissions.filter(s=>!s.paperId||s.paperId===currentVersion),[filteredSubmissions,currentVersion]);
  const selectedPaper=selectedSub?.paperId?papers[selectedSub.paperId]:exam;
  const questions = useMemo(() => showQuestions && exam?.questions ? breakdown(exam, currentRows) : [], [showQuestions, exam, currentRows]);

  const downloadCSV = (rows: (string | number)[][], suffix: string, paper: Exam) => {
    const url = URL.createObjectURL(new Blob([csvDocument(rows)], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    const safeTitle = (paper.title || 'bang_diem').replace(/[^\p{L}\p{N}_-]/gu, '_');
    link.href = url;
    link.download = safeTitle + '_' + suffix + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const exportFresh=async(kind:'grades'|'questions')=>{
    if(!user||authLoading||scope!==currentScope||isLoading||failed||isUnauthorized||!filteredSubmissions.length||pendingExport.current)return;
    const requestScope=currentScope,requestFilter=filterScope;
    pendingExport.current=true;setExporting(true);setExportNotice('');
    const reject=(status:number)=>{
      setExam(null);setSubmissions([]);setSelectedSub(null);
      if(status===401||status===403){setIsUnauthorized(true);}
      else{setIdentityChanged(status===409);setFailed(true);}
    };
    try{
      const res=await fetch('/api/submissions?examId='+encodeURIComponent(examId)+'&includePaper=true',
        {cache:'no-store',headers:{'x-zenox-expected-user':user.id}});
      if(!mounted.current||scopeRef.current!==requestScope)return;
      if(!res.ok){reject(res.status);return;}
      const data=await res.json();
      if(!mounted.current||scopeRef.current!==requestScope)return;
      if(!data.success||data.exam?.id!==examId||!Array.isArray(data.submissions)){reject(500);return;}
      if(data.isAuthor!==true){reject(403);return;}
      const paper:Exam=data.exam,rows:Submission[]=data.submissions;
      setExam(paper);setPapers(data.papers??{});setCurrentVersion(data.examVersion??'');setSubmissions(rows);
      if(filterRef.current!==requestFilter){setExportNotice('Bộ lọc đã thay đổi. Hãy kiểm tra dữ liệu mới và xuất lại.');return;}
      const fresh=filteredGrades(rows,mode,searchTerm,filterType,sortBy);
      if(!fresh.length){setExportNotice('Không còn bài nộp phù hợp để xuất.');return;}
      if(kind==='grades')downloadCSV(gradeRows(fresh),'bang_diem',paper);
      else {const current=fresh.filter(s=>!s.paperId||s.paperId===data.examVersion);if(!current.length){setExportNotice('Không có bài nộp cho phiên bản hiện tại.');return;}downloadCSV([
        ['Câu','Nội dung','Số bài','Đúng hoàn toàn','Chưa đúng hoàn toàn','Bỏ trống','Tỉ lệ đúng (%)'],
        ...breakdown(paper,current).map(q=>[q.index+1,q.label,current.length,q.keyed?q.correct:'',
          q.keyed?current.length-q.correct-q.blank:'',q.blank,
          q.keyed?Number((100*q.correct/current.length).toFixed(1)):''])
      ],'thong_ke_cau',paper);}
    }catch{if(mounted.current&&scopeRef.current===requestScope)reject(500);}
    finally{pendingExport.current=false;if(mounted.current)setExporting(false);}
  };
  const handleExportCSV=()=>void exportFresh('grades');
  const exportQuestions=()=>void exportFresh('questions');

  if (authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-indigo-600 font-semibold text-sm">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Đang xác thực quyền truy cập...</span>
        </div>
      </div>
    );
  }

  if(sessionUnavailable&&!user)return <SessionRetryNotice onRetry={()=>void refreshUser()}/>;
  // Access Denied Shield for non-authors
  if (user && !isUnauthorized && failed) return (
    <div className="p-10 text-center">{identityChanged?'Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại đúng tài khoản.':'Không tải được bảng điểm.'} <button className="font-bold text-emerald-800" onClick={() => setRefresh(v => v + 1)}>Thử lại</button></div>
  );
  if (user && !isUnauthorized && (isLoading || scope !== currentScope)) return <p role="status" className="p-10 text-center">Đang tải bảng điểm…</p>;
  if (!user || isUnauthorized) {
    return (
      <div className="min-h-screen bg-slate-50 pb-16">
        <Navbar examTitle="Bảng điểm" />
        <div className="mx-auto max-w-md my-16 text-center bg-white p-8 rounded-2xl border border-rose-200 shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h2 className="text-lg font-bold text-gray-900 mb-2">Không có quyền xem bảng điểm bài nộp</h2>
          <p className="text-sm text-gray-600 mb-6 leading-relaxed">
            Chỉ người tạo ra đề thi này hoặc Quản trị viên mới có quyền xem danh sách và bảng điểm của các học sinh nộp bài.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition shadow-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Về trang chủ</span>
            </Link>
            <Link
              href={examSharePath(examId)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 transition shadow-sm"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Vào làm bài thi này</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Universal Navigation */}
      <Navbar examTitle={exam?.title} />

      {/* Header */}
      <header className="border-b border-gray-200 bg-white px-4 sm:px-6 py-4 shadow-xs sticky top-14 z-20 backdrop-blur-md bg-white/95">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => router.push('/teacher/exams')}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              title="Quay lại danh sách đề thi"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-black text-gray-900 leading-tight">
                Bảng điểm & Giám sát thi: {exam?.title || 'Đề thi'}
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Tổng cộng <strong className="text-indigo-600 font-bold">{submissions.length} bài nộp</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button className="text-sm font-bold text-emerald-800 p-2" onClick={() => setRefresh(v => v + 1)}>Làm mới</button>
            <button
              type="button"
              disabled={exporting||!filteredSubmissions.length} onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 shadow-xs hover:bg-emerald-100 active:scale-95 transition cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              <span>Xuất CSV ({filteredSubmissions.length})</span>
            </button>

            <Link
              href={`/exam/${examId}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Link phòng thi</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 pt-6 space-y-6">
        {exportNotice&&<p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{exportNotice}</p>}
        {submissions.length > 0 && (
          <section className="rounded-2xl border border-emerald-100 bg-white p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">Phân tích kết quả</h2>
                <p className="text-xs text-slate-600 mt-1" aria-live="polite">{filteredSubmissions.length} bài đang chọn · {stats.pass} bài đạt từ 5/10 · Điểm quy về thang 10</p>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                <select aria-label="Lần thi theo tài khoản" className="rounded-xl border border-slate-200 p-2" value={mode} onChange={e => setMode(e.target.value as AttemptMode)}>
                  <option value="all">Tất cả lần thi</option>
                  <option value="latest">Lần gần nhất</option>
                  <option value="best">Điểm cao nhất</option>
                </select>
                <select aria-label="Sắp xếp bài nộp" className="rounded-xl border border-slate-200 p-2" value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}>
                  <option value="date_desc">Mới nộp trước</option>
                  <option value="score_desc">Điểm giảm dần</option>
                  <option value="score_asc">Điểm tăng dần</option>
                </select>
                <button className="rounded-xl px-3 py-2 bg-slate-100" onClick={() => {setMode('all'); setSearchTerm(''); setFilterType('all'); setSortBy('date_desc');}}>Đặt lại</button>
              </div>
            </div>
            {mode !== 'all' && <p className="text-xs text-slate-600">Chọn một bài cho mỗi tài khoản trước khi lọc. Bài của khách được tính riêng.</p>}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {['Dưới 5','5 đến dưới 6,5','6,5 đến dưới 8','8 trở lên'].map((label,i) => (
                <div key={label} className="rounded-xl bg-slate-50 p-3">
                  <div className="text-xs text-slate-600 flex justify-between gap-1">{label}<strong>{bins[i]}</strong></div>
                  <div className="h-2 rounded-full bg-slate-200 mt-2 overflow-hidden">
                    <div className={i === 0 ? 'bg-orange-400 h-full' : 'bg-emerald-600 h-full'} style={{width: (100 * bins[i] / (stats.total || 1)) + '%'}} />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-bold">
              <button aria-pressed={filterType === 'low_score'} className="rounded-xl bg-orange-50 text-orange-900 px-3 py-2" onClick={() => setFilterType(filterType === 'low_score' ? 'all' : 'low_score')}>{filterType === 'low_score' ? 'Bỏ lọc dưới 5' : 'Lọc bài dưới 5'}</button>
              <button aria-expanded={showQuestions} className="rounded-xl bg-emerald-800 text-white px-3 py-2" onClick={() => setShowQuestions(v => !v)}>{showQuestions ? 'Thu gọn' : 'Xem thống kê từng câu'}</button>
            </div>
            {showQuestions && <div>
              <button type="button" disabled={exporting||!currentRows.length} onClick={exportQuestions} className="mb-2 rounded-xl border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 disabled:opacity-50">Xuất thống kê câu hỏi CSV</button>
              <p className="text-xs text-slate-600 mb-2">Chỉ thống kê {currentRows.length} bài nộp cùng phiên bản đề hiện tại; {filteredSubmissions.length-currentRows.length} bài phiên bản cũ không gộp vào phân tích câu hỏi. Câu đúng/sai cần đúng cả 4 ý.</p>
              <div className="max-h-72 overflow-auto">
                {questions.map(q => <div key={q.index} className="border-t border-slate-100 py-3 text-sm">
                  <p className="break-words line-clamp-2" title={q.label}><strong>Câu {q.index + 1} · </strong>{q.label}</p>
                  <p className="text-xs text-emerald-800 mt-1">{!currentRows.length ? 'Chưa có bài phù hợp' : !q.keyed ? 'Thiếu đáp án' : Math.round(q.correct * 100 / currentRows.length) + '% đúng · ' + q.correct + ' đúng · ' + (currentRows.length - q.correct - q.blank) + ' chưa đúng hoàn toàn'} · {q.blank} bỏ trống</p>
                </div>)}
              </div>
            </div>}
          </section>
        )}
        {/* KPI Metrics Summary Cards */}
        {submissions.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            <div className="rounded-2xl border border-gray-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-gray-500 mb-1">
                <span className="text-xs font-medium">Lượt nộp bài</span>
                <Users className="h-4 w-4 text-indigo-500" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-gray-900">{stats.total}</div>
              <div className="text-[11px] text-gray-400 mt-0.5">Bài theo bộ lọc</div>
            </div>

            <div className="rounded-2xl border border-gray-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-gray-500 mb-1">
                <span className="text-xs font-medium">Điểm trung bình</span>
                <TrendingUp className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-emerald-600">{stats.avgScore} <span className="text-xs text-gray-400 font-normal">/ 10</span></div>
              <div className="text-[11px] text-gray-400 mt-0.5">Phổ điểm toàn lớp</div>
            </div>

            <div className="rounded-2xl border border-gray-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-gray-500 mb-1">
                <span className="text-xs font-medium">Cao nhất / Thấp nhất</span>
                <Award className="h-4 w-4 text-amber-500" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-gray-900">
                <span className="text-indigo-600">{stats.maxScore}</span> / <span className="text-gray-400">{stats.minScore}</span>
              </div>
              <div className="text-[11px] text-gray-400 mt-0.5">Phân hóa kết quả</div>
            </div>

            <div className="rounded-2xl border border-gray-200/80 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-gray-500 mb-1">
                <span className="text-xs font-medium">Nghi vấn gian lận</span>
                <ShieldAlert className="h-4 w-4 text-rose-500" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-rose-600">{stats.violationCount}</div>
              <div className="text-[11px] text-gray-400 mt-0.5">Rời tab hoặc thoát toàn màn hình</div>
            </div>
          </div>
        )}

        {submissions.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center shadow-xs">
            <Users className="mb-3 h-14 w-14 text-gray-300" />
            <h2 className="text-base font-bold text-gray-900 mb-1">Chưa có bài nộp nào</h2>
            <p className="text-xs text-gray-500 max-w-sm mb-4">
              Chưa có học sinh nào nộp bài cho đề thi này. Hãy chia sẻ link hoặc mã phòng thi để học sinh bắt đầu làm bài.
            </p>
            <Link
              href={`/exam/${examId}`}
              target="_blank"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 transition"
            >
              Mở link phòng thi
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Submissions Table / List */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-200/80 shadow-xs overflow-hidden">
              {/* Filter & Search Bar */}
              <div className="p-4 border-b border-gray-100 space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="Tìm tên học sinh, số điện thoại..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
                  />
                </div>

                {/* Filter Pills */}
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <button
                    onClick={() => setFilterType('all')}
                    className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] transition cursor-pointer ${
                      filterType === 'all' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                    }`}
                  >
                    Tất cả mức điểm
                  </button>
                  <button
                    onClick={() => setFilterType('violations')}
                    className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] transition cursor-pointer ${
                      filterType === 'violations' ? 'bg-rose-600 text-white shadow-xs' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                    }`}
                  >
                    Có cảnh báo
                  </button>
                  <button
                    onClick={() => setFilterType('high_score')}
                    className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] transition cursor-pointer ${
                      filterType === 'high_score' ? 'bg-emerald-600 text-white shadow-xs' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    Điểm giỏi (≥ 8)
                  </button>
                </div>
              </div>

              {/* Submissions List */}
              <div className="divide-y divide-gray-100 max-h-[600px] overflow-y-auto">
                {filteredSubmissions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-gray-400">
                    Không tìm thấy bài nộp phù hợp
                  </div>
                ) : (
                  filteredSubmissions.map(sub => {
                    const isSelected = selectedSub?.id === sub.id;
                    const report = sub.proctoringReport;
                    const violationCount = (report?.outScreenCount || 0) + (report?.fullscreenExitCount || 0);
                    const isViolation = violationCount > 0;
                    const dateFormatted = new Date(sub.submittedAt).toLocaleTimeString('vi-VN', {
                      hour: '2-digit',
                      minute: '2-digit',
                      day: '2-digit',
                      month: '2-digit',
                    });

                    return (
                      <div
                        key={sub.id}
                        role="button" tabIndex={0} aria-pressed={isSelected}
                        onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedSub(sub); } }}
                        onClick={() => setSelectedSub(sub)}
                        className={`p-3.5 flex items-center justify-between cursor-pointer transition ${
                          isSelected
                            ? 'bg-indigo-50/70 border-l-4 border-indigo-600'
                            : 'hover:bg-gray-50 border-l-4 border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-bold text-xs uppercase ${
                            isSelected ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'
                          }`}>
                            {sub.studentName.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-xs text-gray-900 truncate">
                                {sub.studentName} · {submissionCode(sub.id)}
                              </span>
                              {sub.answersUnavailable && <span className="text-[10px] text-amber-700" title="Chưa đọc được câu trả lời đã lưu">Lỗi dữ liệu</span>}
                              {report?.telemetryIncomplete && <span className="text-[10px] text-amber-700" title="Nhật ký giám sát không đầy đủ">Thiếu nhật ký</span>}
                              {isViolation && (
                                <span className="inline-flex items-center gap-0.5 rounded-sm bg-rose-100 px-1 py-0.2 text-[9px] font-bold text-rose-700" title={`Vi phạm giám sát: ${violationCount} lần`}>
                                  <ShieldAlert className="h-2.5 w-2.5" />
                                  {violationCount}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-gray-400 mt-0.5">
                              {sub.studentPhone && <span>{sub.studentPhone}</span>}
                              <span>•</span>
                              <span>{dateFormatted}</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className={`text-sm font-black ${
                            scaled(sub) >= 8 ? 'text-emerald-600' : scaled(sub) >= 5 ? 'text-indigo-600' : 'text-rose-600'
                          }`}>
                            {sub.score}
                          </span>
                          <span className="text-[10px] text-gray-400 font-medium">/{sub.totalScore || 10}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Column: Selected Submission Detail */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-200/80 shadow-xs p-5">
              {selectedSub ? (
                <div className="space-y-6">
                  {/* Candidate Header */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-100">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-gray-900">{selectedSub.studentName}</h2>
                        <span className="text-xs text-gray-400 font-mono">Mã bài: {submissionCode(selectedSub.id)}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 mt-1">
                        {selectedSub.studentPhone && (
                          <span className="flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-gray-400" />
                            {selectedSub.studentPhone}
                          </span>
                        )}
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-gray-400" />
                          {new Date(selectedSub.submittedAt).toLocaleString('vi-VN')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-2xl font-black text-indigo-600">
                          {selectedSub.score} <span className="text-xs text-gray-400 font-normal">/ {selectedSub.totalScore || 10}</span>
                        </div>
                        <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Điểm tổng kết</div>
                      </div>

                      <Link
                        href={`/exam/${examId}/result/${selectedSub.id}`}
                        target="_blank"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Xem trang kết quả</span>
                      </Link>
                    </div>
                  </div>

                  {/* Proctoring Log Inspection */}
                  <div className="rounded-xl border border-gray-200 bg-slate-50 p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                        <ShieldAlert className="h-4 w-4 text-indigo-600" />
                        Nhật ký giám sát thi trực tuyến
                      </span>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-gray-500">
                          Thoát màn hình: <strong className="text-rose-600">{selectedSub.proctoringReport?.outScreenCount || 0}</strong>
                        </span>
                        <span>•</span>
                        <span className="text-gray-500">
                          Thoát toàn màn hình: <strong className="text-amber-600">{selectedSub.proctoringReport?.fullscreenExitCount || 0}</strong>
                        </span>
                      </div>
                    </div>

                    {selectedSub.proctoringReport?.telemetryIncomplete && <p className="text-xs text-amber-700 mt-1">Nhật ký giám sát không đầy đủ; điểm và bài làm vẫn được giữ.</p>}
                    {selectedSub.proctoringReport?.events && selectedSub.proctoringReport.events.length > 0 ? (
                      <div className="space-y-1.5 mt-2 max-h-36 overflow-y-auto pr-1">
                        {selectedSub.proctoringReport.events.map((evt, idx) => (
                          <div key={idx} className="flex items-center justify-between text-[11px] bg-white rounded-lg p-2 border border-gray-200/60">
                            <span className="text-gray-700 font-medium">{evt.details || 'Cảnh báo vi phạm quy chế'}</span>
                            <span className="text-gray-400 font-mono">{new Date(evt.timestamp).toLocaleTimeString('vi-VN')}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-emerald-700 font-medium mt-1 flex items-center gap-1">
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        {selectedSub.proctoringReport?.telemetryIncomplete ? 'Không có nhật ký sự kiện đầy đủ.' : 'Không có cảnh báo trong nhật ký do thiết bị gửi.'}
                      </p>
                    )}
                  </div>

                  {/* Question-by-Question Answers */}
                  <div>
                    <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3">
                      Chi tiết đáp án thí sinh đã chọn ({exam?.questions?.length || 0} câu)
                    </h3>

                    {selectedSub.answersUnavailable && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Chưa đọc được dữ liệu câu trả lời đã lưu. Điểm đã ghi nhận không thay đổi.</p>}
                    <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2">
                      {selectedSub.paperId&&selectedSub.paperId!==currentVersion&&<p className="text-xs font-semibold text-amber-800">Bài làm thuộc phiên bản đề trước khi chỉnh sửa.</p>}
                      {!selectedSub.answersUnavailable && selectedPaper?.questions?.map((q, idx) => {
                        const studentAns = selectedSub.answers?.[q.id];
                        const hasAns = studentAns !== undefined && studentAns !== null && studentAns !== '';

                        return (
                          <div key={q.id} className="rounded-xl border border-gray-200 bg-white p-3.5 text-xs">
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="font-bold text-gray-800">
                                Câu {idx + 1}: <span className="font-normal text-gray-500">({q.score} điểm)</span>
                              </span>
                              <span className="text-[11px] font-semibold text-gray-400">
                                {q.type === 'multiple_choice' ? 'Trắc nghiệm' : q.type === 'true_false' ? 'Đúng / Sai' : 'Trả lời ngắn'}
                              </span>
                            </div>

                            <div className="text-gray-700 mb-2 line-clamp-2">{q.content}</div>

                            <div className="rounded-lg bg-gray-50 p-2 text-xs flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="text-gray-500">Thí sinh chọn: </span>
                                <strong className="text-indigo-700 font-bold">
                                  {hasAns ? (typeof studentAns === 'object' ? JSON.stringify(studentAns) : String(studentAns)) : 'Chưa trả lời'}
                                </strong>
                              </div>
                              {q.correctAnswer && (
                                <div>
                                  <span className="text-gray-500">Đáp án đúng: </span>
                                  <strong className="text-emerald-700 font-bold">{q.correctAnswer}</strong>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-20 text-center text-gray-400 text-xs">
                  Chọn một bài nộp ở danh sách bên trái để xem chi tiết
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
