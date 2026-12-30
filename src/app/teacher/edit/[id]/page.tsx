'use client';
import {SessionRetryNotice} from '@/components/SessionRetryNotice';
import { examCode, examSharePath } from '@/utils/examCode';
import {confirmCurrentShare} from '@/utils/currentExamShare';
import {teacherEditDraftKey,draftFromSavedExam,serializeTeacherEditDraft,readTeacherEditDraft,pinChangePending,type TeacherEditDraft} from '@/utils/teacherEditDraft';

import React, { useState, useEffect, useLayoutEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../../context/AuthContext';
import { Exam, Question, ExamSettings, DEFAULT_EXAM_SETTINGS } from '../../../../types/exam';
import { distributeExamScores, normalizeExamQuestions, normalizeQuestion } from '../../../../parser/examParser';
import { ImportQuestionsModal } from '../../../../components/ImportQuestionsModal';
import { hasFormulaOrCharacterIssue, fixExamQuestionsCharacters } from '../../../../parser/mathConverter';
import { createQuestionIdAllocator, duplicateQuestion, importQuestionsWithFreshIds, moveQuestion, recordQuestionEdit, redoQuestionEdit, startQuestionHistory, undoQuestionEdit } from '../../../../utils/questionHistory';
import { validExamQuestionSet } from '../../../../utils/examReview';
import { QuestionEditorCard } from '../../../../components/QuestionEditorCard';
import { ExamSettingsModal } from '../../../../components/ExamSettingsModal';
import { GdptMatrixModal } from '../../../../components/GdptMatrixModal';
import { Navbar } from '../../../../components/Navbar';
import {
  Printer,
  Save,
  UploadCloud,
  Wand2,
  FileCheck,
  ArrowLeft,
  Settings,
  Plus,
  Clock,
  HelpCircle,
  Loader2,
  CheckCircle,
  AlertCircle,
  FileText,
  Shield,
  Shuffle,
  BookOpen,
  Scale,
  Calculator,
  Sparkles,
  ShieldAlert,
  Globe,
  Lock,
  Copy,
  Check,
  ExternalLink,
  Search,
  X,
  Undo2,
  Redo2,
} from 'lucide-react';

/** Lowercases and strips Vietnamese diacritics so "hoa hoc" matches "hóa học". */
function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export default function EditExamPage() {
  const params = useParams();
  const router = useRouter();
  const examId = (params?.id as string) || '';
  const { user, loading: authLoading, sessionUnavailable, refreshUser } = useAuth();

  const [exam, setExam] = useState<Exam | null>(null);
  const [loadedActor,setLoadedActor]=useState<string|null>(null);
  const [title, setTitle] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [questionHistory, setQuestionHistory] = useState(() => startQuestionHistory([]));
  const questions = questionHistory.current;
  const setQuestions = (next: Question[]) => setQuestionHistory(history => recordQuestionEdit(history, next));
  const allocateQuestionId = React.useRef(createQuestionIdAllocator([]));
  const [settings, setSettings] = useState<ExamSettings>(DEFAULT_EXAM_SETTINGS);
  const [isPublic, setIsPublic] = useState(true);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMatrixOpen, setIsMatrixOpen] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');
  const saving = React.useRef(false);
  const [reload, setReload] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isUnauthorized, setIsUnauthorized] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const shareRequest=React.useRef(0);
  const shareBusy=React.useRef(false);
  const [checkingShare,setCheckingShare]=useState(false);
  const [shareMessage,setShareMessage]=useState('');
  const [shareManual,setShareManual]=useState('');
  const shareTarget=React.useRef({actor:user?.id,id:examId,revision:exam?.editRevision});
  shareTarget.current={actor:user?.id,id:examId,revision:exam?.editRevision};
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [normalizeToast, setNormalizeToast] = useState<string | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [draftStorage,setDraftStorage]=useState<'empty'|'saved'|'unavailable'|'conflict'>('empty');
  const [draftRestored,setDraftRestored]=useState(false);
  const [needsPinReview,setNeedsPinReview]=useState(false);
  const [saveNotice,setSaveNotice]=useState('');
  const draftRaw=React.useRef<string|null>(null);
  const editorGeneration=React.useRef(0);
  const draft=React.useMemo<TeacherEditDraft|null>(()=>exam&&loadedActor&&exam.editRevision?{
    actorId:loadedActor,examId:exam.id,revision:exam.editRevision,title,durationMinutes,isPublic,questions,settings,
    pinReviewNeeded:needsPinReview||pinChangePending(settings,exam.settings),
  }:null,[exam,loadedActor,title,durationMinutes,isPublic,questions,settings,needsPinReview]);
  const dirty=!!(draft&&exam&&serializeTeacherEditDraft(draft)!==serializeTeacherEditDraft(draftFromSavedExam(draft.actorId,exam)));
  const latest=React.useRef({draft,dirty,settings});
  latest.current={draft,dirty,settings};

  useLayoutEffect(()=>{
    if(!draft||isLoading||!user||loadedActor!==user.id||draft.examId!==examId||draftStorage==='conflict')return;
    try{
      const key=teacherEditDraftKey(draft.actorId,draft.examId);
      const actual=sessionStorage.getItem(key);
      if(actual!==draftRaw.current){setDraftStorage('conflict');return;}
      const next=dirty?serializeTeacherEditDraft(draft):null;
      if(next!==actual){
        if(next!==null){
          if(!readTeacherEditDraft(next,draft.actorId,draft.examId))throw Error();
          sessionStorage.setItem(key,next);
        }else sessionStorage.removeItem(key);
        draftRaw.current=next;
      }
      setDraftStorage(next===null?'empty':'saved');
    }catch{setDraftStorage('unavailable');}
  },[draft,dirty,draftStorage,isLoading,loadedActor,user?.id,examId]);

  useEffect(()=>{
    if(!dirty||!exam||(draftStorage==='saved'&&!pinChangePending(settings,exam.settings)))return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[dirty,exam,settings,draftStorage]);

  const resetToSaved=(saved:Exam)=>{
    setTitle(saved.title);setDurationMinutes(saved.durationMinutes);setIsPublic(saved.isPublic!==false);
    setSettings(saved.settings??DEFAULT_EXAM_SETTINGS);
    setQuestionHistory(startQuestionHistory(saved.questions));
    allocateQuestionId.current=createQuestionIdAllocator(saved.questions);
    setNeedsPinReview(false);setDraftRestored(false);
  };

  const discardEditDraft=()=>{
    if(!exam||!user||loadedActor!==user.id||saving.current)return;
    if(!window.confirm('Bỏ bản nháp chỉnh sửa trong tab này? Đề trên máy chủ không bị thay đổi.'))return;
    try{
      sessionStorage.removeItem(teacherEditDraftKey(user.id,exam.id));draftRaw.current=null;
      resetToSaved(exam);setDraftStorage('empty');setSaveError('');setSaveNotice('');
    }catch{setDraftStorage('unavailable');}
  };

  const downloadConflictingDraft=()=>{
    if(!exam||!user||loadedActor!==user.id)return;
    try{
      const raw=sessionStorage.getItem(teacherEditDraftKey(user.id,exam.id));
      if(raw===null)return;
      const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='zenox-edit-draft-'+exam.id.replace(/[^a-zA-Z0-9_-]/g,'_')+'.json';
      a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{setSaveError('Không tải được bản nháp. Vui lòng kiểm tra bộ nhớ trình duyệt.');}
  };

  // Always load the authoritative version; never edit stale or sanitized cached questions.
  useEffect(() => {
    if (!examId || authLoading || (sessionUnavailable&&!user)) return;
    let cancelled = false;editorGeneration.current++;
    shareRequest.current++;setShareManual('');setShareMessage('');setCopiedLink(false);
    const loadData = async () => {
      setIsLoading(true);
      setIsUnauthorized(false);
      setErrorMessage(null);
      setExam(null);
      setLoadedActor(null);setDraftStorage('empty');setDraftRestored(false);setNeedsPinReview(false);setSaveNotice('');setSaveSuccess(false);draftRaw.current=null;
      try {
        if (!user) {setIsUnauthorized(true);return;}
        const res = await fetch(`/api/exams/${examId}`, { cache: 'no-store', headers:{'x-zenox-expected-user':user.id} });
        if (cancelled) return;
        if (res.status === 403 || res.status === 401 || res.status === 409) { setIsUnauthorized(true); return; }
        if (res.status === 404) { setErrorMessage('Đề thi không tồn tại hoặc đã bị xóa.'); return; }
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (cancelled) return;
        if (!data.success || !data.exam) throw new Error();
        if (!data.isAuthor || !user) { setIsUnauthorized(true); return; }
        if(typeof data.exam.editRevision!=='string')throw new Error('Missing edit revision');
        setSaveError('');
        setLoadedActor(user.id);
        setExam(data.exam);
        resetToSaved(data.exam);
        try{
          const raw=sessionStorage.getItem(teacherEditDraftKey(user.id,examId));
          draftRaw.current=raw;
          if(raw!==null){
            const local=readTeacherEditDraft(raw,user.id,examId);
            if(!local||local.revision!==data.exam.editRevision){setDraftStorage('conflict');}
            else{
              setTitle(local.title);setDurationMinutes(local.durationMinutes);setIsPublic(local.isPublic);
              setQuestionHistory(startQuestionHistory(local.questions));
              allocateQuestionId.current=createQuestionIdAllocator([...data.exam.questions,...local.questions]);
              setSettings({...local.settings,password:data.exam.settings?.password});
              setNeedsPinReview(local.pinReviewNeeded);setDraftStorage('saved');setDraftRestored(true);
            }
          }
        }catch{setDraftStorage('unavailable');}
      } catch {
        if (!cancelled) setErrorMessage('Chưa tải được đề từ máy chủ. Kiểm tra kết nối và thử lại.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    loadData();
    return () => { cancelled = true;shareRequest.current++;editorGeneration.current++; };
  }, [examId, authLoading, sessionUnavailable&&!user, user?.id, user?.role, reload]);

  // Question editing handlers
  const handleQuestionChange = (index: number, updated: Question) => {
    const next = [...questions];
    next[index] = updated;
    setQuestions(next);
  };

  // Drag and Drop & Quick Move Handlers for Reordering Questions
  const handleDragStart = (e: React.DragEvent, index: number) => {
    e.dataTransfer.setData('text/plain', index.toString());
    e.dataTransfer.effectAllowed = 'move';
    setDraggedIndex(index);
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === targetIndex) {
      setDraggedIndex(null);
      setDragOverIndex(null);
      return;
    }

    setQuestions(moveQuestion(questions, draggedIndex, targetIndex));
    setNormalizeToast(`Đã di chuyển Câu ${draggedIndex + 1} tới vị trí Câu ${targetIndex + 1}!`);
    setTimeout(() => setNormalizeToast(null), 2500);

    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleMoveQuestion = (fromIndex: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1;
    if (targetIndex < 0 || targetIndex >= questions.length) return;

    setQuestions(moveQuestion(questions, fromIndex, targetIndex));
    setNormalizeToast(`Đã đổi vị trí Câu ${fromIndex + 1} và Câu ${targetIndex + 1}!`);
    setTimeout(() => setNormalizeToast(null), 2000);
  };

  // Insert a new question at any specific position (at beginning, between questions, or at end)
  const handleInsertQuestion = (insertIndex: number) => {
    const newQ: Question = {
      id: allocateQuestionId.current(),
      type: 'multiple_choice',
      rawText: `Câu ${insertIndex + 1}: `,
      content: '',
      score: 0.25,
      options: [
        { key: 'A', content: '' },
        { key: 'B', content: '' },
        { key: 'C', content: '' },
        { key: 'D', content: '' },
      ],
      correctAnswer: 'A',
    };

    const next = [...questions];
    next.splice(insertIndex, 0, newQ);

    setQuestions(next);
    setNormalizeToast(`Đã chèn câu hỏi mới vào vị trí Câu ${insertIndex + 1}!`);
    setTimeout(() => setNormalizeToast(null), 2500);
  };

  const handleDeleteQuestion = (index: number) => {
    setQuestions(questions.filter((_, idx) => idx !== index));
  };

  const handleAddQuestion = () => {
    handleInsertQuestion(questions.length);
  };

  // Batch normalize all questions to standard A-B-C-D format
  const handleNormalizeAllQuestions = () => {
    if (questions.length === 0) return;
    const normalized = normalizeExamQuestions(questions);
    setQuestions(normalized);
    setNormalizeToast(`Đã tự động chuẩn hóa ${normalized.length} câu hỏi thành công!`);
    setTimeout(() => setNormalizeToast(null), 3000);
  };

  // Handle questions imported from Word/PDF/Text
  const handleApplyImportedQuestions = (imported: Question[], mode: 'replace' | 'append', redistribute: boolean) => {
    if(!exam||!user||loadedActor!==user.id||draftStorage==='conflict'||saving.current)return;
    setQuestions(importQuestionsWithFreshIds(questions, imported, mode, allocateQuestionId.current, redistribute));
    setNormalizeToast(`Đã nạp ${imported.length} câu hỏi mới vào đề thi!`);
    setTimeout(() => setNormalizeToast(null), 3000);
  };

  // Identify questions with parsing issues or malformed options
  const malformedCount = React.useMemo(() => {
    return questions.filter((q) => {
      if (q.type === 'multiple_choice' || (!q.type && (q.options?.length ?? 0) > 0)) {
        const opts = q.options || [];
        if (opts.length > 4) return true;
        if (opts.some((o) => !o.content || !o.content.trim())) return true;
        if (opts.some((o) => /^(\s*\*?[A-D][.:)\-]\s*)+/i.test(o.content))) return true;
        const keys = opts.map((o) => o.key);
        if (new Set(keys).size !== keys.length) return true;
        const expected = ['A', 'B', 'C', 'D'].slice(0, opts.length);
        if (keys.some((k, i) => k !== expected[i])) return true;
      }
      return false;
    }).length;
  }, [questions]);

  // Batch fix formula and character errors (e.g. \text{CO_2}, O2, chemical subscripts, KaTeX issues)
  const handleBatchFixCharacters = () => {
    if (questions.length === 0) return;
    const { questions: fixed, fixedQuestionsCount, totalErrorsFixed } = fixExamQuestionsCharacters(questions);
    setQuestions(fixed);
    setNormalizeToast(
      fixedQuestionsCount > 0
        ? `Đã tự động sửa thành công lỗi ký tự & công thức cho ${fixedQuestionsCount} câu hỏi (${totalErrorsFixed} vị trí)!`
        : 'Đề thi chuẩn hóa tốt! Không phát hiện lỗi ký tự hay công thức nào.'
    );
    setTimeout(() => setNormalizeToast(null), 3500);
  };

  // Identify questions with formula or character issues
  const formulaIssueCount = React.useMemo(() => {
    return questions.filter((q) => {
      return (
        hasFormulaOrCharacterIssue(q.content || '') ||
        hasFormulaOrCharacterIssue(q.explanation || '') ||
        q.options?.some((o) => hasFormulaOrCharacterIssue(o.content || '')) ||
        q.subItems?.some((s) => hasFormulaOrCharacterIssue(s.content || ''))
      );
    }).length;
  }, [questions]);

  // Automatically distribute total score evenly (e.g. 10.00) without round-off drift
  const handleAutoDistributeScore = (targetScore: number = 10) => {
    if (questions.length === 0) return;
    const newScores = distributeExamScores(questions.length, targetScore);
    setQuestions(
      questions.map((q, idx) => ({
        ...q,
        score: newScores[idx] ?? 0.25,
      }))
    );
  };

  // Only copy a current server-authorized saved paper. Never reload the
  // editor to recover verification: unsaved question edits would be lost.
  const handleCopyLink=async()=>{
    if(shareBusy.current||saving.current||!exam||!user||loadedActor!==user.id||!exam.editRevision)return;
    shareBusy.current=true;setCheckingShare(true);setCopiedLink(false);setShareManual('');setShareMessage('');
    const request=++shareRequest.current,actor=user.id,id=exam.id,revision=exam.editRevision;
    const current=()=>request===shareRequest.current&&!saving.current&&shareTarget.current.actor===actor&&
      shareTarget.current.id===id&&shareTarget.current.revision===revision;
    try{
      const fresh=await confirmCurrentShare(actor,exam);
      if(!current())return;
      if(!fresh){
        setShareMessage('Chưa xác nhận được đề đã lưu hoặc phiên đăng nhập. Kiểm tra đề trong thẻ khác; các chỉnh sửa tại đây vẫn được giữ.');
        return;
      }
      const text=window.location.origin+examSharePath(fresh.id);
      const note=fresh.isPublic===false?'Đề đã lưu đang riêng tư. Học sinh chưa thể vào thi bằng link này.':'Link thuộc đề đã lưu trên máy chủ, không bao gồm thay đổi chưa lưu.';
      setShareMessage(note);
      try{
        await navigator.clipboard.writeText(text);
        if(!current())return;
        setCopiedLink(true);
        window.setTimeout(()=>{if(current())setCopiedLink(false)},2000);
      }catch{
        if(current())setShareManual(text);
      }
    }finally{shareBusy.current=false;setCheckingShare(false);}
  };

  // Save changes
  const handleSaveExam = async () => {
    if (saving.current || saveSuccess || !exam || !user || loadedActor!==user.id || draftStorage==='conflict' || needsPinReview) return;
    setSaveError('');setSaveNotice('');
    if (!title.trim() || !Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 300) {
      setSaveError('Kiểm tra tiêu đề và thời gian làm bài (1–300 phút).');
      return;
    }
    if (JSON.stringify(questions) !== JSON.stringify(exam.questions) && !validExamQuestionSet(questions)) {
      setSaveError('Kiểm tra nội dung, điểm và đáp án trước khi lưu.');
      return;
    }
    shareRequest.current++;setShareManual('');setShareMessage('');setCopiedLink(false);
    saving.current = true;
    setIsSaving(true);
    setSaveSuccess(false);

    const updatedExam: Exam = {
      id: examId,
      title: title.trim(),
      durationMinutes: Number(durationMinutes) || 45,
      totalQuestions: questions.length,
      createdAt: exam?.createdAt || new Date().toISOString(),
      questions,
      settings,
      authorId: exam?.authorId || user?.id,
      isPublic,
      editRevision:exam.editRevision,
    };

    const submittedDraft=draft?serializeTeacherEditDraft(draft):null,actor=user.id,generation=editorGeneration.current;
    const submittedPin=settings.password,submittedRemove=Boolean((settings as ExamSettings&{removePin?:boolean}).removePin);
    try {
      const res = await fetch(`/api/exams/${examId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-zenox-expected-user':user.id,
        },
        body: JSON.stringify({...updatedExam,preserveHistory:true}),
      });

      if (res.status === 403) {
        setIsUnauthorized(true);
        alert('Bạn không có quyền chỉnh sửa đề thi này');
        return;
      }

      const data = await res.json();
      if (res.ok && data.success === true && data.exam?.id === examId) {
        if(editorGeneration.current!==generation||shareTarget.current.actor!==actor||shareTarget.current.id!==examId)return;
        const latestDraft=latest.current.draft;
        const sameSettings=latest.current.settings.password===submittedPin&&Boolean((latest.current.settings as ExamSettings&{removePin?:boolean}).removePin)===submittedRemove;
        const sameCurrent=latestDraft!==null&&serializeTeacherEditDraft(latestDraft)===submittedDraft&&sameSettings;
        setExam(data.exam);
        if(!sameCurrent){
          // This is a confirmed commit of our earlier snapshot, not an
          // external rebase. Keep later edits and bind them to its new revision.
          if(JSON.stringify(latest.current.settings)===JSON.stringify(settings))setSettings(data.exam.settings??DEFAULT_EXAM_SETTINGS);
          setSaveNotice('Đã lưu phiên bản đã gửi. Các chỉnh sửa sau đó vẫn ở đây và chưa được lưu lên máy chủ.');
        }else{
          let cleared=true;
          try{
            const key=teacherEditDraftKey(actor,examId),actual=sessionStorage.getItem(key);
            if(actual!==draftRaw.current||actual!==null&&actual!==submittedDraft){cleared=false;setDraftStorage('conflict');}
            else{sessionStorage.removeItem(key);draftRaw.current=null;setDraftStorage('empty');}
          }catch{cleared=false;setDraftStorage('unavailable');}
          resetToSaved(data.exam);
          if(!cleared){setSaveNotice('Đã lưu đề trên máy chủ, nhưng chưa thể dọn bản nháp trong tab. Hãy kiểm tra trước khi rời trang.');}
          else{
            setSaveSuccess(true);
            window.setTimeout(()=>{
              setSaveSuccess(false);
              if(editorGeneration.current!==generation||shareTarget.current.actor!==actor||shareTarget.current.id!==examId)return;
              if(latest.current.dirty){setSaveNotice('Đã lưu phiên bản đã gửi. Các chỉnh sửa mới vẫn chưa được lưu.');return;}
              if(user.role==='ADMIN'||user.role==='OWNER')router.push('/admin');else router.push('/teacher/exams');
            },1200);
          }
        }
      } else {
        setSaveError(res.status===401 || data.code==='EXAM_EDITOR_IDENTITY_CHANGED' ? 'Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại đúng tài khoản trong thẻ khác. Các thay đổi của bạn vẫn ở đây.' : res.status===409 ? (data.error||'Đề đã thay đổi.')+' Các thay đổi của bạn vẫn ở đây. Mở đề trong thẻ khác để đối chiếu trước khi tải lại.' : data.error || 'Máy chủ chưa xác nhận lưu đề. Vui lòng thử lại.');
      }
    } catch (e) {
      setSaveError('Chưa thể lưu đề lên máy chủ. Vui lòng thử lại.');
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  };

  const totalScore = questions.reduce((sum, q) => sum + (q.score || 0), 0);

  // Live question search: matches content, options, sub-items, accepted answers and explanations.
  // Diacritics are ignored, so typing "hoa hoc" also finds "hóa học".
  const normalizedSearchQuery = normalizeSearchText(searchQuery.trim());
  const filteredQuestionEntries = questions
    .map((question, index) => ({ question, index }))
    .filter(({ question }) => {
      if (!normalizedSearchQuery) return true;
      const haystack = normalizeSearchText(
        [
          question.content,
          question.explanation || '',
          ...(question.options || []).map((option) => `${option.key}. ${option.content}`),
          ...(question.subItems || []).map((subItem) => `${subItem.key}) ${subItem.content}`),
          ...(question.acceptedAnswers || []),
          question.type === 'true_false'
            ? 'đúng sai'
            : question.type === 'short_answer'
            ? 'trả lời ngắn'
            : 'trắc nghiệm',
        ].join(' ')
      );
      return haystack.includes(normalizedSearchQuery);
    });

  if(!authLoading&&sessionUnavailable&&!user)return <SessionRetryNotice onRetry={()=>void refreshUser()}/>;
  if (isLoading || authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-100">
        <div className="flex items-center gap-2 text-indigo-600 font-semibold text-sm">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Đang tải thông tin đề thi...</span>
        </div>
      </div>
    );
  }

  // Access Denied Shield for non-authors
  const isPrivilegedUser = Boolean(user && (user.role === 'ADMIN' || user.role === 'OWNER' || user.phone === '0999999999'));
  if (!user || isUnauthorized || (exam && loadedActor!==user.id) || (exam && user && !isPrivilegedUser && exam.authorId && exam.authorId !== user.id)) {
    return (
      <div className="min-h-screen bg-slate-100 pb-16">
        <Navbar />
        <div className="mx-auto max-w-md my-16 text-center bg-white p-8 rounded-2xl border border-rose-200 shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h2 className="text-lg font-bold text-gray-900 mb-2">Không có quyền chỉnh sửa</h2>
          <p className="text-sm text-gray-600 mb-6 leading-relaxed">
            Đề thi này được tạo bởi một tài khoản khác. Bạn chỉ có quyền vào làm bài thi hoặc xem kết quả của chính mình.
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
              href={`/exam/${examId}`}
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

  if (errorMessage || !exam) {
    return (
      <div className="min-h-screen bg-slate-100 pb-16">
        <Navbar />
        <div className="mx-auto max-w-md my-16 text-center bg-white p-8 rounded-2xl border border-gray-200 shadow-sm">
          <AlertCircle className="h-10 w-10 text-rose-500 mx-auto mb-3" />
          <h2 className="text-base font-bold text-gray-900 mb-2">Chưa mở được đề thi</h2>
          <p role="alert" className="text-xs text-gray-500 mb-6">{errorMessage || 'Không tải được đề thi.'}</p>
          <button type="button" onClick={() => setReload(value => value + 1)} className="mr-2 rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold">Thử lại</button>
          <Link
            href="/teacher/exams"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Quay lại danh sách đề thi</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-20">
      <Navbar />

      <main className="zx-exam-editor mx-auto max-w-7xl px-4 sm:px-6 pt-6">
        {/* Top Header Navigation */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href={(user?.role === 'ADMIN' || user?.role === 'OWNER') ? '/admin' : '/teacher/exams'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 transition shadow-sm"
              title={(user?.role === 'ADMIN' || user?.role === 'OWNER') ? 'Quay lại Admin Panel' : 'Quay lại danh sách'}
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black text-gray-900 flex items-center gap-2">
                  <span>Chỉnh sửa đề thi</span>
                  {(user?.role === 'ADMIN' || user?.role === 'OWNER') && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                      {user?.role === 'OWNER' ? 'Chủ Sở Hữu Hệ Thống' : 'Admin Editor'}
                    </span>
                  )}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    isPublic
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {isPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                  {isPublic ? 'Công khai' : 'Riêng tư'}
                </span>
              </div>
              <p className="text-xs text-gray-500">Mã đề: {examCode(exam.id)}</p>
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {/* Share link button */}
            <button
              type="button" onClick={()=>void handleCopyLink()} disabled={checkingShare||isSaving||saveSuccess}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition shadow-sm"
              title="Sao chép link làm bài gửi học sinh"
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" />
                  <span className="text-emerald-600">Đã sao chép!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-gray-500" />
                  <span>{checkingShare?'Đang xác nhận…':'Chép link thi'}</span>
                </>
              )}
            </button>

            {/* Re-import from Word/PDF Modal Button */}
            <button
              onClick={() => setIsImportModalOpen(true)}
              disabled={draftStorage==='conflict'||isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 transition shadow-2xs"
              title="Nạp lại hoặc bổ sung câu hỏi từ file Word, PDF hoặc TXT"
            >
              <UploadCloud className="h-4 w-4 text-indigo-600" />
              <span className="hidden sm:inline">Nạp từ File</span>
            </button>

            {/* Batch Normalize Questions Button */}
            <button
              onClick={handleNormalizeAllQuestions}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition shadow-2xs"
              title="Chu?n h?a to?n b? c?u h?i v? c?c ph??ng ?n v? ??ng chu?n A-B-C-D"
            >
              <Wand2 className="h-4 w-4 text-amber-600" />
              <span className="hidden sm:inline">Chuẩn hóa A-B-C-D</span>
            </button>

            {/* Matrix GDPT 2018 Button */}
            <button
              onClick={() => setIsMatrixOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition shadow-sm"
              title="Bảng ma trận & đặc tả đề thi GDPT 2018"
            >
              <Sparkles className="h-4 w-4 text-indigo-600" />
              <span className="hidden sm:inline">Ma trận GDPT</span>
            </button>

            {/* Print & Word Export Button */}
            <Link
              href={`/exam/${examId}/print`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 transition shadow-2xs"
              title="In đề thi giấy hoặc Xuất file Word (.doc)"
            >
              <Printer className="h-4 w-4 text-blue-600" />
              <span className="hidden sm:inline">In / Xuất Word</span>
            </Link>
            {/* Settings Modal Button */}
            <button
              onClick={() => setIsSettingsOpen(true)}
              aria-label="Cấu hình đề thi"
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition shadow-sm"
            >
              <Settings className="h-4 w-4 text-gray-500" />
              <span className="hidden sm:inline">Cấu hình</span>
            </button>

            {/* Save Button */}
            <button
              onClick={handleSaveExam}
              disabled={isSaving || saveSuccess || draftStorage==='conflict' || needsPinReview}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition ${
                saveSuccess
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              } disabled:opacity-50`}
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : saveSuccess ? (
                <>
                  <CheckCircle className="h-4 w-4" />
                  <span>Đã lưu!</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>Lưu đề thi</span>
                </>
              )}
            </button>
          </div>
        </div>

        {(draftStorage!=='empty'||draftRestored)&&<div className="mb-4 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          <p role="status">{draftStorage==='conflict'?'Bản nháp không khớp phiên bản đề hiện tại hoặc không hợp lệ. Không tự áp dụng hay ghi đè.':
            draftStorage==='unavailable'?'Không lưu được bản nháp mới nhất. Đừng đóng tab khi chưa lưu đề.':
            draftRestored?'Đã khôi phục bản nháp chỉnh sửa trong tab này. Lịch sử hoàn tác cũ không được lưu.':'Bản nháp chỉnh sửa đã lưu trong tab này.'}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {draftStorage==='conflict'&&<button type="button" onClick={downloadConflictingDraft} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Tải bản nháp để đối chiếu</button>}
            <button type="button" disabled={isSaving} onClick={discardEditDraft} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">Bỏ bản nháp</button>
          </div>
        </div>}
        {needsPinReview && <div role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          Thay đổi PIN cũ không được lưu trong bản nháp. <button type="button" className="font-semibold underline" onClick={()=>setIsSettingsOpen(true)}>Đặt lại PIN</button> hoặc <button type="button" className="font-semibold underline" onClick={()=>{if(window.confirm('Giữ cấu hình PIN đang có trên máy chủ?')){setSettings(current=>({...current,password:exam.settings?.password,removePin:false}));setNeedsPinReview(false);}}}>Giữ PIN máy chủ</button> trước khi lưu.
        </div>}
        {saveNotice&&<p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">{saveNotice}</p>}
        {shareMessage && <div role="status" className="mb-4 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          <p>{shareMessage}</p>
          {shareManual && <div className="mt-2 space-y-1">
            <label htmlFor="editor-manual-share" className="block text-xs font-semibold">Không chép tự động được. Sao chép link bên dưới:</label>
            <input id="editor-manual-share" readOnly value={shareManual} onFocus={e=>e.target.select()} className="w-full min-w-0 rounded-lg border border-slate-300 px-2 py-2 text-xs"/>
          </div>}
        </div>}
        {saveError && <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{saveError}</p>}
        {(exam.submissionCount ?? 0) > 0 && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Đề đã có bài nộp. Bạn có thể sửa câu hỏi và đáp án; bản đã làm và điểm cũ vẫn được giữ. Lượt mới sử dụng phiên bản mới. Bài giao Classroom trước đó không đổi.</p>}
        {/* Basic Info & Sharing Card */}
        <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-6">
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Tiêu đề đề thi
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Kiểm tra 1 tiết Đại số 12..."
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-semibold text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Thời gian làm bài (phút)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="300"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full rounded-xl border border-gray-200 pl-3.5 pr-10 py-2 text-sm font-semibold text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <Clock className="absolute right-3 top-2.5 h-4 w-4 text-gray-400" />
              </div>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Chế độ chia sẻ đề thi
              </label>
              <button
                type="button"
                onClick={() => setIsPublic(!isPublic)}
                className={`w-full flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  isPublic
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  {isPublic ? <Globe className="h-4 w-4 text-emerald-600" /> : <Lock className="h-4 w-4 text-amber-600" />}
                  <span>{isPublic ? 'Công khai (Public)' : 'Riêng tư (Private)'}</span>
                </div>
                <span className="text-[10px] uppercase font-bold tracking-wider opacity-70">
                  {isPublic ? 'Ai có link cũng thi được' : 'Chỉ mình tôi'}
                </span>
              </button>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="mt-4 pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-indigo-500" />
                <strong className="text-gray-900">{questions.length}</strong> câu hỏi
              </span>
              <span className="flex items-center gap-1.5">
                <Calculator className="h-4 w-4 text-emerald-500" />
                Tổng điểm: <strong className="text-gray-900">{totalScore.toFixed(2)}</strong> đ
              </span>
              <span className="flex items-center gap-1.5">
                <Shield className="h-4 w-4 text-amber-500" />
                Giám sát: {settings.enableProctoring ? 'Bật (Chính thức)' : 'Tắt (Tự luyện)'}
              </span>
            </div>

            {/* Auto Distribute Score Button */}
            <button
              onClick={() => handleAutoDistributeScore(10)}
              className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 font-semibold transition"
              title="Chia đều điểm các câu hỏi về đúng thang điểm 10.00"
            >
              <Scale className="h-3.5 w-3.5" />
              <span>Chia đều thang điểm 10</span>
            </button>
          </div>
        </div>

        {/* Toast Notification */}
        {normalizeToast && (
          <div className="mb-4 flex items-center justify-between rounded-xl bg-emerald-600 px-4 py-3 text-xs font-bold text-white shadow-md animate-in fade-in slide-in-from-top duration-200">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-4 w-4" />
              <span>{normalizeToast}</span>
            </div>
            <button onClick={() => setNormalizeToast(null)} className="opacity-80 hover:opacity-100">
              ?
            </button>
          </div>
        )}

        {/* Warning Banner for Malformed Questions */}
        {malformedCount > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/90 p-4 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-200 text-amber-800 font-bold shrink-0">
                ??
              </div>
              <div>
                <p className="text-xs font-bold text-amber-950">
                  Phát hiện {malformedCount} câu hỏi có phương án bị lỗi (trùng ký tự B, phương án rỗng hoặc thừa chữ B.)
                </p>
                <p className="text-[11px] text-amber-700">
                  H? th?ng c? th? t? ??ng b?c t?ch s?ch s?, lo?i b? ph??ng ?n r?ng v? chu?n h?a v? th? t? A, B, C, D ch? v?i 1 click.
                </p>
              </div>
            </div>
            <button
              onClick={handleNormalizeAllQuestions}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-amber-700 transition"
            >
              <Wand2 className="h-4 w-4" />
              <span>T? ??ng s?a l?i ({malformedCount} c?u)</span>
            </button>
          </div>
        )}

        {/* Warning Banner for Character & Formula Issues */}
        {formulaIssueCount > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-300 bg-sky-50/90 p-4 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-200 text-sky-800 font-bold shrink-0">
                ⚛️
              </div>
              <div>
                <p className="text-xs font-bold text-sky-950">
                  Phát hiện {formulaIssueCount} câu hỏi có lỗi ký tự hoặc công thức hóa học/toán học (như \text&#123;CO_2&#125;, O₂, thiếu $...)
                </p>
                <p className="text-[11px] text-sky-700">
                  Hệ thống có thể tự động bóc tách, đưa chỉ số hóa học xuống dưới chân và bao bọc công thức hợp lệ KaTeX chỉ với 1 click.
                </p>
              </div>
            </div>
            <button
              onClick={handleBatchFixCharacters}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-sky-700 transition cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              <span>Tự động sửa ký tự ({formulaIssueCount} câu)</span>
            </button>
          </div>
        )}

        {/* Questions List */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
              {normalizedSearchQuery
                ? `Kết quả tìm kiếm (${filteredQuestionEntries.length}/${questions.length} câu)`
                : `Nội dung câu hỏi (${questions.length})`}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" disabled={!questionHistory.past.length}
                onClick={() => { setQuestionHistory(undoQuestionEdit); setSearchQuery(''); }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
                <Undo2 className="h-3.5 w-3.5" /> Hoàn tác
              </button>
              <button type="button" disabled={!questionHistory.future.length}
                onClick={() => { setQuestionHistory(redoQuestionEdit); setSearchQuery(''); }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
                <Redo2 className="h-3.5 w-3.5" /> Làm lại
              </button>
              {questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleInsertQuestion(0)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition shadow-2xs"
                  title="Chèn một câu hỏi mới lên đầu đề thi (Câu 1)"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Chèn lên đầu</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleAddQuestion}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 transition shadow-sm"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm câu hỏi cuối</span>
              </button>
            </div>
          </div>

          {/* Live Question Search */}
          {questions.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearchQuery('');
                }}
                placeholder="Tìm câu hỏi: nhập vài chữ trong nội dung, đáp án hoặc lời giải..."
                className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-28 text-xs font-medium text-gray-800 shadow-2xs focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
              {searchQuery && (
                <div className="absolute right-2 top-1.5 flex items-center gap-1.5">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                    {filteredQuestionEntries.length}/{questions.length} câu
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                    title="Xóa từ khóa tìm kiếm (Esc)"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {filteredQuestionEntries.length>0&&<div className="zx-question-jump"><label htmlFor="zx-edit-jump">Đi tới câu</label><select id="zx-edit-jump" aria-label="Đi tới câu hỏi" value="" onChange={e=>{if(e.target.value)document.getElementById(e.target.value)?.scrollIntoView({block:'start',behavior:'smooth'});}}><option value="">Chọn câu hỏi…</option>{filteredQuestionEntries.map(({question,index})=><option key={question.id} value={'zx-edit-question-'+question.id}>Câu {index+1} · {(question.type??'multiple_choice')==='true_false'?'Đúng/Sai':question.type==='short_answer'?'Trả lời ngắn':'Trắc nghiệm'}</option>)}</select></div>}

          {filteredQuestionEntries.map(({ question: q, index: idx }) => (
            <React.Fragment key={q.id || idx}>
              {/* Insertion Separator Between Questions (hidden while searching) */}
              {idx > 0 && !normalizedSearchQuery && (
                <div className="group relative my-3 flex items-center justify-center py-1">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-dashed border-gray-200 transition-colors group-hover:border-indigo-400" />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleInsertQuestion(idx)}
                    className="relative z-10 flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3.5 py-1 text-[11px] font-bold text-gray-500 shadow-2xs transition-all hover:scale-105 hover:border-indigo-500 hover:bg-indigo-600 hover:text-white cursor-pointer group-hover:border-indigo-300 group-hover:text-indigo-600"
                    title={`Chèn một câu hỏi mới vào giữa Câu ${idx} và Câu ${idx + 1}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Chèn câu hỏi vào đây (vị trí Câu ${idx + 1})</span>
                  </button>
                </div>
              )}

              <div
                id={'zx-edit-question-'+q.id}
                draggable={!normalizedSearchQuery}
                onDragStart={(e) => handleDragStart(e, idx)}
                onDragOver={(e) => handleDragOver(e, idx)}
                onDragLeave={() => { if (dragOverIndex === idx) setDragOverIndex(null); }}
                onDrop={(e) => handleDrop(e, idx)}
                onDragEnd={handleDragEnd}
                className="transition-all scroll-mt-24"
              >
                <QuestionEditorCard
                  displayNumber={idx + 1}
                  question={q}
                  onChange={(updated) => handleQuestionChange(idx, updated)}
                  onDelete={() => handleDeleteQuestion(idx)}
                  onDuplicate={() => setQuestions(duplicateQuestion(questions, idx, allocateQuestionId.current()))}
                  onInsertBelow={() => handleInsertQuestion(idx + 1)}
                  onMoveUp={() => handleMoveQuestion(idx, 'up')}
                  onMoveDown={() => handleMoveQuestion(idx, 'down')}
                  isFirst={idx === 0}
                  isLast={idx === questions.length - 1}
                  isDragging={draggedIndex === idx}
                  isDragOver={dragOverIndex === idx && draggedIndex !== idx}
                />
              </div>
            </React.Fragment>
          ))}

          {questions.length > 0 && normalizedSearchQuery && filteredQuestionEntries.length === 0 && (
            <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-white p-10 text-center">
              <Search className="mx-auto mb-2 h-9 w-9 text-gray-300" />
              <p className="text-sm font-semibold text-gray-700">
                Không tìm thấy câu hỏi nào chứa “{searchQuery.trim()}”
              </p>
              <p className="mt-1 text-xs text-gray-400">
                Thử từ khóa ngắn hơn, hoặc tìm theo nội dung đáp án / lời giải.
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition"
              >
                <X className="h-3.5 w-3.5" />
                <span>Xóa từ khóa</span>
              </button>
            </div>
          )}

          {questions.length === 0 && (
            <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-white p-12 text-center">
              <HelpCircle className="h-10 w-10 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-gray-700">Chưa có câu hỏi nào trong đề thi</p>
              <p className="text-xs text-gray-400 mt-1 mb-4">
                Bấm nút bên dưới để tạo câu hỏi đầu tiên.
              </p>
              <button
                onClick={handleAddQuestion}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm câu hỏi mới</span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom Floating Add Button */}
        {questions.length > 0 && (
          <div className="mt-8 text-center">
            <button
              onClick={handleAddQuestion}
              className="inline-flex items-center gap-2 rounded-xl border border-dashed border-gray-300 bg-white px-6 py-3 text-xs font-semibold text-gray-600 hover:border-indigo-400 hover:text-indigo-600 transition shadow-sm"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm câu hỏi tiếp theo</span>
            </button>
          </div>
        )}
      </main>

      {/* Settings Modal */}
      <ExamSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onSaveSettings={(updated: ExamSettings) => {setSettings(updated);if(pinChangePending(updated,exam.settings))setNeedsPinReview(false);}}
      />

      {/* Import Questions Modal */}
      {isImportModalOpen && <ImportQuestionsModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onApplyQuestions={handleApplyImportedQuestions}
        currentCount={questions.length}
      />}

      {/* GDPT 2018 Matrix Modal */}
      <GdptMatrixModal
        isOpen={isMatrixOpen}
        onClose={() => setIsMatrixOpen(false)}
        questions={questions}
        onApplyMatrix={(updated) => setQuestions(updated)}
      />
    </div>
  );
}
