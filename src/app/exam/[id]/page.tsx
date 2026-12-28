'use client';
import {oversizedAnswerIds,MAX_ANSWER_TEXT_CHARS,answerTextTooLong,answerCountTooHigh,MAX_ANSWER_COUNT,withAnswer} from '../../../utils/answerLimits';
import {matchesPaperRead,matchesPaperClock,deadlineAfterPaperRead} from '../../../utils/examPaperRead';
import {deadlineForIssuedLease,matchesAttemptLease,readLeaseWindow} from '../../../utils/attemptLease';
import {matchesSubmissionReceipt} from '../../../utils/submissionReceipt';
import {guestIdentityError} from '../../../utils/guestIdentity';
import {examRequestJson} from '../../../utils/examRequest';
import {SessionRetryNotice} from '@/components/SessionRetryNotice';

import React, { useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '../../../context/AuthContext';
import Link from 'next/link';
import { audioPlaybackLimit,type AudioPlays } from '../../../utils/audioPlayback';
import { mergeTrueFalseAnswer } from '../../../utils/trueFalseAnswer';
import { Exam, Question, StudentAnswerValue, SubQuestionItem, Submission, DEFAULT_EXAM_SETTINGS } from '../../../types/exam';
import { draftIndexKey, draftKey, questionOrder, readAttempt, secondsLeft, inspectDraftForStart, findDraftBackup, prepareDraftBackup, pendingDraftProof, captureDraftStorage, draftStorageMatches, writeAttemptDraft, clearAttemptDraft, type DraftStorageSnapshot } from '@/utils/attemptDraft';
import {confirmedReceiptKey,readConfirmedReceipt,storeConfirmedReceipt} from '@/utils/confirmedAttemptReceipt';
import {practiceSlot,practiceRetakeHref} from '@/utils/practiceRetake';
import { shuffleExamQuestions, validateExamAccess } from '../../../utils/examSettings';
import { useProctoring } from '../../../hooks/useProctoring';
import { countedViolation, shouldCollectExam } from '@/proctoring/violationPolicy';
import { createExamClock } from '@/utils/examClock';
import { QuestionCard } from '../../../components/QuestionCard';
import { isComplete, missingParts } from '@/utils/answerProgress';
import { QuestionNavGrid } from '../../../components/QuestionNavGrid';
import { ProctoringModal } from '../../../components/ProctoringModal';
import {
  Printer,
  Timer,
  Award,
  Clock,
  Shield,
  AlertCircle,
  FileText,
  User,
  ArrowRight,
  BookOpen,
  Lock,
  Calendar,
  Home,
  LogIn,
  LayoutGrid,
  X,
  List,
  Layers,
  ChevronLeft,
  ChevronRight,
  Flag,
  PlayCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

const DEFAULT_SAMPLE_EXAM: Exam = {
  id: 'sample-exam-1',
  title: 'Đề thi minh họa chuẩn GDPT 2018 (3 Dạng câu hỏi)',
  durationMinutes: 20,
  totalQuestions: 4,
  createdAt: new Date().toISOString(),
  settings: DEFAULT_EXAM_SETTINGS,
  questions: [
    {
      id: 1,
      type: 'multiple_choice',
      rawText: 'Câu 1...',
      content: 'Tìm tập nghiệm của phương trình bậc hai $x^2 - 5x + 6 = 0$.',
      options: [
        { key: 'A', content: '$S = \\{1; 6\\}$' },
        { key: 'B', content: '$S = \\{2; 3\\}$' },
        { key: 'C', content: '$S = \\{-2; -3\\}$' },
        { key: 'D', content: '$S = \\{-1; -6\\}$' },
      ],
      correctAnswer: 'B',
      explanation: 'Ta có $x^2 - 5x + 6 = (x - 2)(x - 3) = 0 \\Leftrightarrow x = 2$ hoặc $x = 3$.',
      score: 2.5,
    },
    {
      id: 2,
      type: 'multiple_choice',
      rawText: 'Câu 2...',
      content: 'Tính tích phân sau: $$\\int_0^1 (2x + 1) dx$$',
      options: [
        { key: 'A', content: '$1$' },
        { key: 'B', content: '$2$' },
        { key: 'C', content: '$3$' },
        { key: 'D', content: '$0$' },
      ],
      correctAnswer: 'B',
      explanation: 'Ta có $\\int_0^1 (2x + 1) dx = [x^2 + x]_0^1 = (1 + 1) - 0 = 2$.',
      score: 2.5,
    },
    {
      id: 3,
      type: 'true_false',
      rawText: 'Câu 3...',
      content: 'Cho hàm số $y = f(x) = x^3 - 3x^2 + 2$. Các khẳng định sau đúng hay sai?',
      options: [],
      subItems: [
        { key: 'a', content: 'Đồ thị hàm số đi qua điểm $A(0; 2)$', correctAnswer: true },
        { key: 'b', content: 'Đạo hàm là $f\'(x) = 3x^2 - 6x$', correctAnswer: true },
        { key: 'c', content: 'Hàm số đạt cực đại tại $x = 2$', correctAnswer: false },
        { key: 'd', content: 'Giá trị cực tiểu của hàm số bằng $-2$', correctAnswer: true },
      ],
      score: 2.5,
      explanation: 'Hàm số đạt cực đại tại x = 0 (f(0) = 2) và cực tiểu tại x = 2 (f(2) = -2).',
    },
    {
      id: 4,
      type: 'short_answer',
      rawText: 'Câu 4...',
      content: 'Tìm số điểm cực trị của đồ thị hàm số $g(x) = x^4 - 2x^2 + 3$.',
      options: [],
      acceptedAnswers: ['3'],
      score: 2.5,
      explanation: 'Ta có $g\'(x) = 4x(x^2 - 1) = 0 \\Leftrightarrow x = 0, x = \\pm 1$ (3 điểm cực trị).',
    },
  ],
};


export default function ExamTakingPage() {
  const { user, loading, sessionUnavailable, refreshUser } = useAuth();
  const params = useParams();
  const query = useSearchParams();
  if (loading) return <p role="status" className="p-6 text-center">Đang tải đề thi…</p>;
  if(sessionUnavailable&&!user)return <SessionRetryNotice onRetry={()=>void refreshUser()} description="Hãy kiểm tra kết nối và thử lại. Chưa mở đề hoặc tạo lượt thi để tránh nhầm tài khoản."/>;
  return <ExamSession key={JSON.stringify([params?.id, user?.id, query.get('retry'), query.get('preview'), practiceSlot(query.get('practiceFrom'))])} />;
}

function ExamSession() {
  const params = useParams();
  const router = useRouter();
  const examId = (params?.id as string) || 'sample-exam-1';
  const searchParams = useSearchParams();
  const isRetryParam = searchParams?.get('retry') === 'true';
  const [isRetryMode, setIsRetryMode] = useState(false);
  const isPreview = searchParams?.get('preview') === 'true';
  const requestedRetakeSlot = !isPreview && !isRetryParam ? practiceSlot(searchParams?.get('practiceFrom')) : undefined;
  const [viewMode, setViewMode] = useState<'all' | 'single'>('all');
  const latestViewMode=useRef<'all'|'single'>('all');
  const [fontSize, setFontSize] = useState<'normal' | 'large' | 'xlarge'>('normal');
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const latestQuestionIndex=useRef(0);



  const [exam, setExam] = useState<Exam>(DEFAULT_SAMPLE_EXAM);
  const retakeSlot = exam.settings?.enableProctoring ? undefined : requestedRetakeSlot;
  const [displayQuestions, setDisplayQuestions] = useState<Question[]>(DEFAULT_SAMPLE_EXAM.questions);
  const [studentName, setStudentName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [locked, setLocked] = useState(false);
  const [readyId, setReadyId] = useState('');
  const [checking, setChecking] = useState(false);
  const ticket = useRef('');
  const version = useRef('');
  const attemptToken=useRef<string|undefined>();
  const [serverClock] = useState(createExamClock);
  const indexKey=useRef('');
  const draftCandidate = useRef<{ identity: string; key: string } | null>(null);
  const [protectedDraft, setProtectedDraft] = useState(false);
  const [scheduleBlocked,setScheduleBlocked]=useState<string|null>(null);
  const [scheduleRecheckNeeded,setScheduleRecheckNeeded]=useState(false);
  const [deadlineConflict,setDeadlineConflict]=useState<string|null>(null);
  const [deadlineTightened,setDeadlineTightened]=useState(false);
  const serverTime=()=>serverClock.now();
  const [versionConflict, setVersionConflict] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [accessError, setAccessError] = useState<string | null>(null);
  const { user } = useAuth();
  const starting = useRef(false);
  const candidate = useRef<{userId:string|null;name:string;phone:string|null}|null>(null);
  const recovering=useRef(false);
  const [isRecovering,setIsRecovering]=useState(false);
  const [recoverMessage,setRecoverMessage]=useState<string|null>(null);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const [identityError, setIdentityError] = useState<string|null>(null);
  const [sessionWarning,setSessionWarning]=useState(false);
  const expectedActor=user?.id??'';
  const identityChangedMessage='Phiên đăng nhập đã thay đổi. Hãy đăng nhập lại đúng tài khoản.';
  const identityConflict=(data:any)=>['EXAM_EDITOR_IDENTITY_CHANGED','AUTH_SESSION_INVALID'].includes(data?.code);


  useEffect(() => {
    if (user?.fullName) {
      setStudentName(user.fullName);
    }
    if (user?.phone) {
      setStudentPhone(user.phone);
    }
  }, [user]);

  const [hasStarted, setHasStarted] = useState(false);

  // Keyboard navigation for single mode
  useEffect(() => {
    if (!hasStarted || viewMode !== 'single') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea') return;

      if (e.key === 'ArrowLeft') {
        navigateTo(prev => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        navigateTo(prev => Math.min(displayQuestions.length - 1, prev + 1));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasStarted, viewMode, displayQuestions.length]);

  const handleJumpToQuestion = (questionId: number) => {
    const idx = displayQuestions.findIndex(q => q.id === questionId);
    if (idx !== -1) {
      navigateTo(idx);
    }
    if (viewMode === 'all') {
      setTimeout(() => {
        const el = document.getElementById(`question-${questionId}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 50);
    }
  };
  const [duplicateReceipt,setDuplicateReceipt]=useState<string|null>(null);
  const [confirmedReceipt,setConfirmedReceipt]=useState<{id:string;recovered:boolean}|null>(null);
  const [previewResult, setPreviewResult] = useState<Submission | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const [payloadError,setPayloadError]=useState<string|null>(null);
  const pendingAttempt = useRef<string | null>(null);
  const draftPending=useRef(false);
  const submitInFlight = useRef(false);
  const [isAutoSubmitting, setIsAutoSubmitting] = useState(false);
  const autoCollect = useRef(false);
  const autoCollectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [answers, setAnswers] = useState<Record<number, StudentAnswerValue>>({});
  // The accepted input event owns the latest sheet, even before React renders.
  const latestAnswers=useRef<Record<number, StudentAnswerValue>>({});
  const unfinished = displayQuestions.filter(q => !isComplete(q, answers[q.id]));
  const completedCount = displayQuestions.length - unfinished.length;
  const oversizedIds=oversizedAnswerIds(answers);
  const tooManyAnswers=answerCountTooHigh(answers);
  const [flaggedIds, setFlaggedIds] = useState<Set<number>>(new Set());
  const latestFlags=useRef<Set<number>>(new Set());
  const [audioPlays,setAudioPlays]=useState<AudioPlays>({});
  const latestAudioPlays=useRef<AudioPlays>({});
  const [timeLeftSeconds, setTimeLeftSeconds] = useState(20 * 60);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);
  const [showMobileNav, setShowMobileNav] = useState(false);

  const isProctoringEnabled = Boolean(exam.settings?.enableProctoring);
  const maxViolations = exam.settings?.maxViolations ?? 3;

  // Proctoring telemetry sensor
  const { report, latestViolation, requestFullscreen, getReport } = useProctoring({
    enabled: hasStarted && isProctoringEnabled,
    onViolation: (event, currentReport) => {
      if (storageConflictRef.current || !isProctoringEnabled || !countedViolation(event) || autoCollect.current ||
          submitInFlight.current || submitError || finished.current) return;
      setShowWarningModal(true);
      if (shouldCollectExam(event, currentReport, maxViolations)) {
        autoCollect.current = true;
        if(!persist(true))return;
        setIsAutoSubmitting(true);
        // Use the latest committed answers, and schedule collection only once.
        autoCollectTimer.current = setTimeout(() => {
          autoCollectTimer.current = null;
          latestSubmit.current();
        }, 1500);
      }
    },
  });

  const deadline = useRef(0);
  const storageKey = useRef('');
  const finished = useRef(false);
  const timeoutSent = useRef(false);
  const latestSubmit = useRef(handleTimeout);
  const [restored, setRestored] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const saveFailedRef=useRef(false);
  function reportSaveFailure(failed:boolean){
    saveFailedRef.current=failed;
    setSaveFailed(failed);
  }
  const draftSnapshot=useRef<DraftStorageSnapshot|null>(null);
  const storageConflictRef=useRef(false);
  const [storageConflict,setStorageConflict]=useState(false);
  function markStorageConflict(){
    storageConflictRef.current=true;
    setStorageConflict(true);
    setShowConfirmSubmit(false);
    setShowWarningModal(false);
    setIsAutoSubmitting(false);
  }
  const [offline, setOffline] = useState(false);
  // sessionStorage can be blocked, full, or modified by a competing view.
  // Keep the only in-memory copy safe from accidental reload/exit. A durable
  // draft can still be resumed normally and confirmed submissions never warn.
  const unsafeExit=()=>hasStarted&&!isPreview&&(saveFailedRef.current||storageConflictRef.current||submitInFlight.current);
  useEffect(()=>{
    // Register for the active official attempt, not only after a failed render:
    // storage can fail and page exit can follow the very same input event.
    if(!hasStarted||isPreview)return;
    const warn=(event:BeforeUnloadEvent)=>{
      if(finished.current||!unsafeExit())return;
      event.preventDefault();
      event.returnValue='';
    };
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[hasStarted,isPreview]);

  function handleTimeout() { void handleSubmitExam(); }
  useEffect(() => { latestSubmit.current = handleTimeout; });
  useEffect(() => () => {
    if (autoCollectTimer.current !== null) clearTimeout(autoCollectTimer.current);
  }, []);
  useEffect(() => {
    const refresh = () => setOffline(!navigator.onLine);
    refresh();
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, []);

  // Load exam and draft
  useEffect(() => {
    let active = true;
    setReadyId('');
    setHasStarted(false);
    setDuplicateReceipt(null);
    setConfirmedReceipt(null);
    setPasswordInput('');
    ticket.current = '';
    version.current = '';
    attemptToken.current=undefined;
    setScheduleBlocked(null);
    setScheduleRecheckNeeded(false);
    setDeadlineTightened(false);
    setAccessError(null);
    // 2. Fetch official exam from server database
    examRequestJson(`/api/exams/${encodeURIComponent(examId)}`, {cache:'no-store',headers:{'x-zenox-expected-user':expectedActor}})
      .then(({response,data}) => {
        if (!active) return;
        if (response.ok && data?.success && !matchesPaperRead(data,examId)){
          setAccessError('Nội dung đề nhận được không hợp lệ hoặc không khớp mã đề. Chưa mở bài; hãy tải lại hoặc liên hệ giáo viên.');
          return;
        }
        if (response.ok && matchesPaperRead(data,examId)) {
          if (isPreview && !data.isAuthor) {
            setAccessError('Chỉ người tạo đề hoặc quản trị viên được làm thử.');
            return;
          }
          serverClock.sync(data.serverNow);
          setScheduleBlocked(data.scheduleBlocked||null);
          version.current = typeof data.examVersion === 'string' ? data.examVersion : '';
          setLocked(!!data.locked);
          setReadyId(examId);
          setExam(data.exam);
          let questionsToDisplay = data.exam.questions || [];
          if (isRetryParam && typeof window !== 'undefined') {
            try {
              const stored = sessionStorage.getItem('n5_retry_wrong_qids_' + examId);
              if (stored) {
                const wrongIds = JSON.parse(stored);
                const filtered = questionsToDisplay.filter((q: any) =>
                  wrongIds.includes(q.id) || wrongIds.includes(Number(q.id)) || wrongIds.includes(String(q.id))
                );
                if (filtered.length > 0) {
                  questionsToDisplay = filtered;
                  setIsRetryMode(true);
                }
              }
            } catch {}
          }
          setDisplayQuestions(questionsToDisplay);
          const customTime = isRetryParam ? Math.max(5, questionsToDisplay.length * 3) : data.exam.durationMinutes;
          setTimeLeftSeconds(customTime * 60);
          // The official paper is already held in this tab's state. Never copy
          // teacher answer keys or private papers into shared persistent storage.
        } else {
          setAccessError(identityConflict(data)?identityChangedMessage:data?.error || 'Không tải được đề thi.');
        }
      })
      .catch(err => {
        if (active) setAccessError('Không tải được đề thi. Hãy tải lại trang.');
      });

    return () => { active = false; };
  }, [examId, isPreview, expectedActor]);

  const persistDraft = (ordered:Question[],pending = false) => {
    if(storageConflictRef.current)return false;
    if (finished.current || isPreview) return true;
    // The pending marker is also an in-memory input guard when storage is
    // unavailable. Do not depend on successfully acquiring a storage key.
    draftPending.current ||= pending;
    if (!storageKey.current || !indexKey.current || !draftSnapshot.current) return true;
    try {
      const raw=JSON.stringify({
        attemptId: pendingAttempt.current, examVersion:version.current || undefined, attemptToken:attemptToken.current, deadline: deadline.current,
        answers:latestAnswers.current, flags: Array.from(latestFlags.current), audioPlays:latestAudioPlays.current, order: questionOrder(ordered),
        current: latestQuestionIndex.current, mode: latestViewMode.current, submitted: draftPending.current
      });
      const result=writeAttemptDraft(sessionStorage,storageKey.current,indexKey.current,draftSnapshot.current,raw);
      draftSnapshot.current=result.snapshot;
      if(result.kind==='conflict'){markStorageConflict();return false;}
      reportSaveFailure(result.kind==='unavailable');
    } catch { reportSaveFailure(true); }
    // Unavailable storage is not a known conflicting draft: the learner may
    // still submit the in-memory answers or explicitly export them.
    return true;
  };
  const persist = (pending = false) => hasStarted ? persistDraft(displayQuestions,pending) : true;
  useEffect(()=>{
    if(!hasStarted||isPreview)return;
    const watch=(event:StorageEvent)=>{
      if(event.key!==null&&event.key!==storageKey.current&&event.key!==indexKey.current)return;
      try{
        if(event.storageArea===sessionStorage&&draftSnapshot.current&&storageKey.current&&indexKey.current&&
          !draftStorageMatches(sessionStorage,storageKey.current,indexKey.current,draftSnapshot.current))markStorageConflict();
      }catch{reportSaveFailure(true);}
    };
    window.addEventListener('storage',watch);
    return()=>window.removeEventListener('storage',watch);
  },[hasStarted,isPreview]);

  useEffect(() => {
    if (!hasStarted || isPreview) return;
    const save = () => persist(autoCollect.current || submitInFlight.current || submitError);
    save();
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, [hasStarted, answers, flaggedIds, audioPlays, currentQuestionIndex, viewMode, displayQuestions, submitError, isPreview]);

  useEffect(() => {
    if (!hasStarted) return;
    const tick = () => {
      const left = secondsLeft(deadline.current,serverTime());
      setTimeLeftSeconds(left);
      if (!left && !timeoutSent.current && !finished.current) {
        timeoutSent.current = true;
        setShowConfirmSubmit(false);
        latestSubmit.current();
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    let active = true;
    let clockRequest: AbortController | null = null;
    const syncClock = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || finished.current || submitInFlight.current) return;
      // Some platforms pause their monotonic clock during device sleep. Obtain a
      // fresh server anchor on return, without replacing the attempt or questions.
      clockRequest?.abort();
      const controller = new AbortController();
      clockRequest = controller;
      fetch(`/api/exams/${encodeURIComponent(examId)}`, {
        cache: 'no-store', signal: controller.signal,
        headers: {'x-zenox-expected-user':candidate.current?.userId??'',...(ticket.current?{'x-exam-ticket':ticket.current}:{})},
      }).then(async response=>({ok:response.ok,data:await response.json()})).then(({ok,data}) => {
        if (!active || controller.signal.aborted||finished.current||submitInFlight.current)return;
        if(identityConflict(data))setSessionWarning(true);
        else if(ok&&matchesPaperClock(data,examId)){
          setSessionWarning(false);
          if(!isPreview&&serverClock.sync(data.serverNow)){
            const cutoff=deadlineAfterPaperRead(data,examId,version.current,deadline.current,readLeaseWindow(attemptToken.current)?.start);
            if(cutoff<deadline.current){
              deadline.current=cutoff;
              // Durably keep the earlier bound before any expiry collection.
              // Read-only refresh never replaces the original attempt or sheet.
              persistDraft(displayQuestions,draftPending.current);
              setDeadlineTightened(true);
            }
            tick();
          }
        }
        // Keep the original candidate, questions, answers and signed grant pinned.
        // Transient failures do not erase a confirmed identity warning.

      }).catch(() => { /* Offline or unavailable: retain the monotonic estimate. */ });
    };
    const onVisibility = () => { tick(); syncClock(); };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', syncClock);
    window.addEventListener('focus',syncClock);
    return () => {
      active = false;
      clockRequest?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', syncClock);
      window.removeEventListener('focus',syncClock);
    };
  }, [hasStarted, examId, isPreview, serverClock]);

  const handleSelectOption = (questionId: number, val: StudentAnswerValue|undefined) => {
    if (storageConflictRef.current || draftPending.current || autoCollect.current || submitInFlight.current || submitError || finished.current || serverTime() >= deadline.current) return;
    const next=withAnswer(latestAnswers.current,questionId,val);
    latestAnswers.current=next;
    // Persist before returning from the input handler. A queued pagehide,
    // reload or timer must not depend on a later passive React effect.
    persist(false);
    setAnswers(next);
  };

  const handleSelectTrueFalse = (questionId: number, key: SubQuestionItem['key'], value: boolean) => {
    handleSelectOption(questionId, mergeTrueFalseAnswer(latestAnswers.current[questionId], key, value));
  };

  const persistNavigation = () => persist(draftPending.current || autoCollect.current || submitInFlight.current || submitError);
  const navigateTo = (index: number | ((previous: number) => number)) => {
    if (storageConflictRef.current) return;
    const next = typeof index === 'function' ? index(latestQuestionIndex.current) : index;
    if (next===latestQuestionIndex.current) return;
    latestQuestionIndex.current=next;
    setCurrentQuestionIndex(next);
    persistNavigation();
  };
  const changeViewMode = (mode: 'all'|'single') => {
    if (storageConflictRef.current || mode===latestViewMode.current) return;
    latestViewMode.current=mode;
    setViewMode(mode);
    persistNavigation();
  };
  const handleAudioCompleted = (question: Question) => {
    if(storageConflictRef.current||draftPending.current||autoCollect.current||submitInFlight.current||submitError||finished.current||serverTime()>=deadline.current)return;
    const limit=audioPlaybackLimit(question);
    const count=latestAudioPlays.current[question.id]??0;
    if(!question.audioUrl||limit===null||count>=limit)return;
    const next={...latestAudioPlays.current,[question.id]:count+1};
    latestAudioPlays.current=next;
    setAudioPlays(next);
    persist(false);
  };

  const handleToggleFlag = (questionId: number) => {
    if(storageConflictRef.current||draftPending.current||autoCollect.current||submitInFlight.current||submitError||finished.current||serverTime()>=deadline.current)return;
    const next = new Set(latestFlags.current);
    if (next.has(questionId)) next.delete(questionId);
    else next.add(questionId);
    latestFlags.current=next;
    setFlaggedIds(next);
    persistNavigation();
  };

  const handleStartExam = async () => {
    if (isRetryParam || starting.current || recovering.current || hasStarted) return;
    starting.current = true;
    try { await startExam(); } finally { starting.current = false; }
  };

  const startExam = async () => {
    // Validate the same guest label boundary used by the server before a
    // signed lease is allocated. Never silently shorten a learner's identity.
    const activeName = user?.fullName || studentName.trim();
    const identityIssue = !user ? guestIdentityError(activeName,studentPhone) : null;
    if (identityIssue || !activeName) {
      setAccessError(identityIssue || 'Vui lòng nhập họ và tên của bạn trước khi bắt đầu làm bài thi!');
      return;
    }

    const startingCandidate = {userId:user?.id??null,name:activeName,phone:user?.phone||studentPhone.trim()||null};
    // Validate access (password / time limits)
    if (readyId !== examId || checking) return;
    setAccessError(null);
    setProtectedDraft(false);
    setScheduleRecheckNeeded(false);

    let questionsToDisplay = displayQuestions;
    let activeExam=exam;
    const check = validateExamAccess(exam.settings ? {...exam.settings,password:undefined} : undefined, '',new Date(serverTime()));
    if (!isPreview && !check.allowed) {
      // A cached lobby reaching its old closing time is not proof that the
      // teacher has not reopened it. Verify before allocating a new lease or
      // restoring a saved one. Never silently switch paper or access mode.
      setChecking(true);
      try {
        const {response,data}=await examRequestJson('/api/exams/'+encodeURIComponent(examId),{cache:'no-store',headers:{'x-zenox-expected-user':expectedActor}});
        if(!mounted.current)return;
        if(identityConflict(data)){setAccessError(identityChangedMessage);return;}
        if(!response.ok||!matchesPaperRead(data,examId)){setAccessError('Chưa xác nhận được lịch thi hiện tại. Hãy thử lại; bản nháp vẫn được giữ.');return;}
        serverClock.sync(data.serverNow);
        if(data.scheduleBlocked){setScheduleBlocked(data.scheduleBlocked);return;}
        if(Boolean(data.locked)!==locked||(!locked&&data.examVersion!==version.current)){
          setScheduleRecheckNeeded(true);
          setAccessError('Quyền truy cập hoặc phiên bản đề đã thay đổi. Hãy tải lại trước khi làm bài; bản nháp vẫn được giữ.');
          return;
        }
        activeExam=data.exam;
        setExam(activeExam);
      }catch{setAccessError('Chưa xác nhận được lịch thi hiện tại. Hãy thử lại; bản nháp vẫn được giữ.');return;}
      finally{setChecking(false);}
    }
    if (locked) {
      setChecking(true);
      try {
        const {response,data:access} = await examRequestJson('/api/auth/exam-access', {
          method:'POST',headers:{'Content-Type':'application/json','x-zenox-expected-user':expectedActor},
          body:JSON.stringify({id:examId,pin:passwordInput})
        });
        if(!mounted.current)return;
        if (!response.ok) {
          setAccessError(identityConflict(access)?identityChangedMessage:response.status === 429 ? 'Thử lại sau một phút.' : response.status === 403 ? 'PIN chưa đúng.' : 'Không xác thực được PIN.');
          return;
        }
        const {response:paperResponse,data} = await examRequestJson('/api/exams/' + encodeURIComponent(examId), {
          cache:'no-store',headers:{'x-exam-ticket':access.ticket,'x-zenox-expected-user':expectedActor}
        });
        if(!mounted.current)return;
        if(identityConflict(data)){setAccessError(identityChangedMessage);return;}
        if(!paperResponse.ok||!matchesPaperRead(data,examId)){setAccessError('Nội dung đề nhận được không hợp lệ hoặc không khớp mã đề. Chưa mở bài; hãy tải lại hoặc liên hệ giáo viên.');return;}
        serverClock.sync(data.serverNow);
        if(data.scheduleBlocked){setScheduleBlocked(data.scheduleBlocked);setAccessError('Đề thi không còn trong thời gian mở.');return;}
        if (!data.success || data.locked || !data.exam?.questions?.length) throw new Error();
        ticket.current = access.ticket;
        version.current = typeof data.examVersion === 'string' ? data.examVersion : '';
        setExam(data.exam);
        activeExam=data.exam;
        questionsToDisplay = data.exam.questions;
          if (isRetryParam && typeof window !== 'undefined') {
            try {
              const stored = sessionStorage.getItem('n5_retry_wrong_qids_' + examId);
              if (stored) {
                const wrongIds = JSON.parse(stored);
                const filtered = questionsToDisplay.filter((q: any) =>
                  wrongIds.includes(q.id) || wrongIds.includes(Number(q.id)) || wrongIds.includes(String(q.id))
                );
                if (filtered.length > 0) {
                  questionsToDisplay = filtered;
                  setIsRetryMode(true);
                }
              }
            } catch {}
          }

        if (isRetryParam) setTimeLeftSeconds(Math.max(5,questionsToDisplay.length * 3)*60);
      } catch {
        setAccessError('Không thể mở đề. Hãy thử lại.');
        return;
      } finally {
        setPasswordInput('');
        setChecking(false);
      }
    }
    if (!version.current) { setAccessError('Không xác định được phiên bản đề. Hãy tải lại trang.'); return; }
    const duration = (isRetryParam ? Math.max(5, questionsToDisplay.length * 3) : activeExam.durationMinutes) * 60;
    deadline.current = serverTime() + duration * 1000;
    pendingAttempt.current = crypto.randomUUID();
    let resume: ReturnType<typeof readAttempt> = null;
    if (!isPreview) {
      setChecking(true);
      try {
        const identity = user?.id ? 'account:' + user.id : 'guest:' + JSON.stringify([activeName, studentPhone.trim()]);
        const slot = activeExam.settings?.enableProctoring ? undefined : requestedRetakeSlot;
        const key = await draftKey(examId, identity, isRetryParam, questionsToDisplay, slot);
        const index = await draftIndexKey(examId,identity,isRetryParam,slot);
        draftCandidate.current = { identity, key };
        const receiptRaw=sessionStorage.getItem(confirmedReceiptKey(index));
        if(receiptRaw!==null){
          const receipt=readConfirmedReceipt(receiptRaw);
          // A completed practice attempt owns its own receipt. Keeping its slot
          // intact lets Back reopen the previous result without losing proof.
          if(receipt && !isRetryParam && !activeExam.settings?.enableProctoring && receipt.submissionId!==slot){
            router.push(practiceRetakeHref(examId,receipt.submissionId));
            return;
          }
          setProtectedDraft(true);
          setAccessError(receipt
            ? 'Lượt thi này đã có mã xác nhận nộp bài. Hãy kiểm tra bài đã nộp hoặc mở lượt khác trong thẻ mới.'
            : 'Mã xác nhận nộp bài đã lưu không đọc được. Hệ thống giữ nguyên dữ liệu; hãy mở lượt khác trong thẻ mới nếu cần.');
          return;
        }
        const snapshot=captureDraftStorage(sessionStorage,key,index);
        const decision = inspectDraftForStart(sessionStorage, key, index, questionsToDisplay, duration, serverTime());
        if (decision.kind === 'protected') {
          storageKey.current = '';
          indexKey.current = '';
          setProtectedDraft(true);
          setAccessError(decision.reason === 'different-content'
            ? 'Đề đã thay đổi nội dung. Bản nháp cũ vẫn được giữ. Hãy tải bản nháp trước khi bắt đầu lượt khác.'
            : 'Bản nháp đã lưu không thể tiếp tục (có thể đã quá cũ hoặc bị lỗi). Hãy tải bản nháp; hệ thống không ghi đè dữ liệu cũ.');
          return;
        }
        storageKey.current = key;
        indexKey.current = index;
        draftSnapshot.current=snapshot;
        resume = decision.kind === 'resume' ? decision.attempt : null;
      } catch {
        // If reading storage failed, do not risk writing over an unseen draft.
        storageKey.current = '';
        indexKey.current = '';
        draftSnapshot.current=null;
        reportSaveFailure(true);
      }
      finally { setChecking(false); }
    }
    if(!mounted.current)return;
    const resumedDifferentVersion=Boolean(resume?.saved.examVersion&&resume.saved.examVersion!==version.current);
    if (resume) {
      const { saved } = resume;
      deadline.current = saved.deadline;
      pendingAttempt.current = saved.attemptId;
      attemptToken.current=saved.attemptToken;
      if (resumedDifferentVersion) {
        // Never attach old answers to a new answer key, even if visible questions are unchanged.
        version.current = saved.examVersion!;
      }
    }
    let issuedLease=false;
    if(!isPreview && !attemptToken.current && !resumedDifferentVersion){
      setChecking(true);
      try{
        const {response,data}=await examRequestJson('/api/exams/'+encodeURIComponent(examId)+'/attempt',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({attemptId:pendingAttempt.current,examVersion:version.current,ticket:ticket.current,expectedUserId:startingCandidate.userId})});
        if(!mounted.current)return;
        if(!response.ok||!data.success){
          setAccessError(data.error||'Máy chủ chưa xác nhận bắt đầu bài thi. Hãy thử lại.');
          if(data.code==='EXAM_NOT_STARTED'||data.code==='EXAM_ENDED')setScheduleBlocked(data.code);
          return;
        }
        if(!matchesAttemptLease(data,{examId,attemptId:pendingAttempt.current!,examVersion:version.current,userId:startingCandidate.userId})){
          setAccessError('Mã xác nhận bắt đầu không khớp với lượt thi này. Chưa mở bài; hãy thử lại.');
          return;
        }
        serverClock.sync(data.serverNow);
        // The server read that issued this grant also owns the current exam
        // controls; stale lobby flags must not start the wrong surveillance or
        // question order. Whitelist controls rather than copying the receipt.
        const {durationMinutes,shuffleQuestions,shuffleOptions,enableProctoring,maxViolations}=data.policy;
        const needsConsent=enableProctoring&&(!activeExam.settings?.enableProctoring||(activeExam.settings?.maxViolations??DEFAULT_EXAM_SETTINGS.maxViolations)!==maxViolations);
        activeExam={...activeExam,durationMinutes,settings:{...DEFAULT_EXAM_SETTINGS,...activeExam.settings,shuffleQuestions,shuffleOptions,enableProctoring,maxViolations}};
        setExam(activeExam);
        if(needsConsent){
          // Issuing a lease is stateless. Do not open or save it until the
          // learner explicitly starts under the now displayed controls.
          setAccessError('Giáo viên đã cập nhật chế độ giám sát. Hãy kiểm tra và bấm bắt đầu lại. Bản nháp vẫn được giữ.');
          return;
        }
        attemptToken.current=data.attemptToken;
        issuedLease=true;
        deadline.current=deadlineForIssuedLease(data.deadline,resume?.saved.deadline,isRetryParam?serverTime()+duration*1000:undefined);
      }catch{setAccessError('Không thể kết nối để bắt đầu. Bản nháp vẫn được giữ.');return;}
      finally{setChecking(false);}
    }
    // A fresh grant has already checked the latest server schedule. Only use
    // the loaded absolute boundary for a restored lease, not stale lobby data.
    const endTime=!isPreview&&!issuedLease&&activeExam.settings?.endTime?Date.parse(activeExam.settings.endTime):NaN;
    if(Number.isFinite(endTime))deadline.current=Math.min(deadline.current,endTime);
    setTimeLeftSeconds(secondsLeft(deadline.current,serverTime()));
    // Apply shuffling
    const shuffled = shuffleExamQuestions(
      questionsToDisplay,
      activeExam.settings?.shuffleQuestions ?? false,
      activeExam.settings?.shuffleOptions ?? false
    );
    const ordered=resume?.ordered ?? shuffled;
    if(!mounted.current)return;
    setDisplayQuestions(ordered);
    // Only restore UI answers after a successful lease (or an existing saved
    // lease). A rejected start must not carry one candidate's answers into
    // somebody else's new attempt on the same page.
    latestAnswers.current=resume?.saved.answers ?? {};
    setAnswers(latestAnswers.current);
    latestFlags.current=new Set(resume?.saved.flags ?? []);
    latestAudioPlays.current=resume?.saved.audioPlays??{};
    setAudioPlays(latestAudioPlays.current);
    latestViewMode.current=resume?.saved.mode ?? 'all';
    latestQuestionIndex.current=resume?.saved.current ?? 0;
    setFlaggedIds(latestFlags.current);
    setViewMode(latestViewMode.current);
    setCurrentQuestionIndex(latestQuestionIndex.current);
    setRestored(Boolean(resume));
    setVersionConflict(resumedDifferentVersion);
    timeoutSent.current = resumedDifferentVersion || Boolean(resume?.saved.submitted);
    draftPending.current=timeoutSent.current;
    setSubmitError(timeoutSent.current);


    candidate.current = startingCandidate;
    setSessionWarning(false);
    // Store the granted lease, order and empty/restored sheet before showing
    // the first question. A late effect must not be the first durable write.
    persistDraft(ordered,draftPending.current);
    setHasStarted(true);

    if (activeExam.settings?.enableProctoring) {
      await requestFullscreen();
    }
  };

  const handleSubmitExam = async () => {
    if (isRetryParam || !exam || storageConflictRef.current || versionConflict || deadlineConflict || submitInFlight.current || recovering.current || finished.current) return;
    setShowConfirmSubmit(false);
    // Manual submit must not seal an editable, invalid answer sheet. At
    // expiry/auto-collection preserve the original bytes and let the existing
    // server rejection/export path handle the immutable draft.
    if(!draftPending.current&&!autoCollect.current&&serverTime()<deadline.current&&(oversizedAnswerIds(latestAnswers.current).length||answerCountTooHigh(latestAnswers.current)))return;
    if (autoCollectTimer.current !== null) {
      clearTimeout(autoCollectTimer.current);
      autoCollectTimer.current = null;
    }
    if(!persist(true))return;
    pendingAttempt.current ??= crypto.randomUUID();
    submitInFlight.current = true;
    setIsSubmitting(true);
    setSubmitError(false);
    setPayloadError(null);
    setIdentityError(null);
    try {
      const finalReport = getReport();
      const {response,data} = await examRequestJson('/api/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: exam.id,
          ticket: ticket.current,
          attemptId: pendingAttempt.current,
          examVersion:version.current,
          attemptToken:attemptToken.current,
          expectedUserId: candidate.current?.userId,
          studentName: candidate.current?.name || 'Học sinh',
          studentPhone: candidate.current?.phone ?? null,
          answers:latestAnswers.current,
          proctoringReport: finalReport,
          isPreview,
        }),
      });
      if(!mounted.current)return;
      const submission: Submission | undefined = data.submission;
      if (!response.ok || !data.success || typeof submission?.id!=='string' || !submission.id) {
        if(['ATTEMPT_IDENTITY_CHANGED','AUTH_SESSION_INVALID'].includes(data.code))setIdentityError(data.error||'Phiên đăng nhập đã thay đổi. Hãy dùng lại đúng tài khoản ban đầu.');
        if(['INVALID_SUBMISSION_PAYLOAD','INVALID_EXAM_SCORE'].includes(data.code))setPayloadError(data.error||'Dữ liệu bài nộp không hợp lệ. Hãy tải bản nháp.');
        if (data.code === 'EXAM_VERSION_CHANGED') { setVersionConflict(true); timeoutSent.current = true; }
        if(['EXAM_NOT_STARTED','EXAM_ENDED','EXAM_ATTEMPT_EXPIRED','EXAM_ATTEMPT_INVALID','EXAM_ACCESS_CHANGED'].includes(data.code)){setDeadlineConflict(data.error||'Đã hết thời gian làm bài.');timeoutSent.current=true;}
        setSubmitError(true);
        return;
      }
      // A successful HTTP response alone does not identify this exact attempt.
      // A foreign/malformed receipt must leave the signed pending draft intact.
      if(submission.examId!==exam.id||(!isPreview&&(typeof data.alreadySubmitted!=='boolean'||!pendingAttempt.current||!await matchesSubmissionReceipt(exam.id,candidate.current?.userId??null,pendingAttempt.current,submission.id)))) {
        if(mounted.current)setSubmitError(true);
        return;
      }
      if(!mounted.current)return;
      finished.current = true;
      // An idempotent response confirms the first official grade, not that
      // this tab's possibly divergent answers were accepted. Preserve both.
      if(!isPreview&&data.alreadySubmitted===true){
        setDuplicateReceipt(submission.id);
        setHasStarted(false);
        return;
      }
      if(!isPreview&&data.alreadySubmitted===false)try {
        if(storageKey.current&&indexKey.current&&draftSnapshot.current&&attemptToken.current&&
          storeConfirmedReceipt(sessionStorage,indexKey.current,{attemptId:pendingAttempt.current,examVersion:version.current,attemptToken:attemptToken.current,submissionId:submission.id}))
          clearAttemptDraft(sessionStorage,storageKey.current,indexKey.current,draftSnapshot.current);
      } catch {}
      if (isPreview) {
        setHasStarted(false);
        setPreviewResult(submission);
        return;
      }
      // The server has confirmed the official grade. Stop the exam screen
      // immediately, even if the result route is slow or temporarily offline.
      setConfirmedReceipt({id:submission.id,recovered:false});
      setHasStarted(false);
      router.push(`/exam/${encodeURIComponent(examId)}/result/${encodeURIComponent(submission.id)}`);
    } catch {
      if(mounted.current)setSubmitError(true);
    } finally {
      submitInFlight.current = false;
      if(mounted.current)setIsSubmitting(false);
    }
  };

  const downloadFile=(content:string,type:string,name:string)=>{
    const blob=new Blob([content],{type});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement('a');
    anchor.href=url;anchor.download=name;anchor.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const exportAnswers=(data:object)=>downloadFile(JSON.stringify(data,null,2),'application/json','Zenox-bai-lam-chua-nop.json');
  const downloadDraft = () => exportAnswers({examId:exam.id,examVersion:version.current,attemptId:pendingAttempt.current,answers:latestAnswers.current});
  const lookupSavedIdentity=async()=>{
    const name=user?.fullName||studentName.trim();
    if(!name)throw new Error('Nhập đúng họ tên đã dùng lúc làm bài để tìm bản nháp.');
    const identity=user?.id?'account:'+user.id:'guest:'+JSON.stringify([name,studentPhone.trim()]);
    const index=await draftIndexKey(examId,identity,isRetryParam,retakeSlot);
    return {identity,index};
  };
  const lookupSavedDraft=async()=>{
    const {identity,index}=await lookupSavedIdentity();
    const currentKey=draftCandidate.current?.identity===identity ? draftCandidate.current.key :
      readyId===examId && !locked && displayQuestions.length ? await draftKey(examId,identity,isRetryParam,displayQuestions,retakeSlot) : undefined;
    return findDraftBackup(sessionStorage,index,currentKey);
  };
  const downloadSavedDraft=async()=>{
    try{
      const raw=await lookupSavedDraft();
      if(raw===null){setAccessError('Không tìm thấy bản nháp trong thẻ này.');return;}
      const backup=prepareDraftBackup(examId,raw);
      if(backup.kind==='answers')exportAnswers(backup.data);
      else {
        downloadFile(backup.raw,'text/plain;charset=utf-8','Zenox-ban-nhap-goc.txt');
        setAccessError('Không đọc được cấu trúc bản nháp; hãy giữ tệp gốc vừa tải. Không chia sẻ công khai vì tệp có thể chứa thông tin của lượt thi.');
      }
    }catch(error){setAccessError(error instanceof Error&&error.message.startsWith('Nhập đúng')?error.message:'Không đọc được bản nháp đã lưu.');}
  };
  const recoverSubmission=async()=>{
    if(starting.current||recovering.current||submitInFlight.current||isPreview)return;
    recovering.current=true;setIsRecovering(true);setRecoverMessage(null);
    try{
      const pendingProof=hasStarted && pendingAttempt.current&&attemptToken.current&&version.current
        ? {attemptId:pendingAttempt.current,attemptToken:attemptToken.current,examVersion:version.current}
        : pendingDraftProof(await lookupSavedDraft());
      const receipt=!pendingProof&&!hasStarted?readConfirmedReceipt(sessionStorage.getItem(confirmedReceiptKey((await lookupSavedIdentity()).index))):null;
      const proof=pendingProof||(receipt&&{attemptId:receipt.attemptId,examVersion:receipt.examVersion,attemptToken:receipt.attemptToken});
      if(!proof){setRecoverMessage('Không tìm thấy bản nháp đang chờ xác nhận hoặc mã xác nhận nộp bài trong thẻ này.');return;}
      const proofActor=hasStarted?candidate.current?.userId??null:user?.id??null;
      const {response,data}=await examRequestJson('/api/submissions/recover',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({examId,...proof,expectedUserId:proofActor})});
      if(!mounted.current)return;
      if(!response.ok||!data.success||typeof data.submissionId!=='string'||!/^sub-[a-f0-9]{64}$/.test(data.submissionId)){
        setRecoverMessage(data.error||'Chưa xác nhận được bài đã nộp. Bản nháp vẫn được giữ.');return;
      }
      if(!await matchesSubmissionReceipt(examId,proofActor,proof.attemptId,data.submissionId)||(receipt&&data.submissionId!==receipt.submissionId)){
        if(mounted.current)setRecoverMessage('Mã bài nộp không khớp với lượt thi đã lưu. Dữ liệu vẫn được giữ.');return;
      }
      if(!mounted.current)return;
      // A stored official submission has been verified. Leave the draft intact
      // so a failed navigation cannot remove the only local recovery proof.
      finished.current=true;
      if(autoCollectTimer.current!==null){clearTimeout(autoCollectTimer.current);autoCollectTimer.current=null;}
      setConfirmedReceipt({id:data.submissionId,recovered:!receipt});
      setHasStarted(false);
      router.push(`/exam/${encodeURIComponent(examId)}/result/${encodeURIComponent(data.submissionId)}`);
    }catch(error){if(mounted.current)setRecoverMessage(error instanceof Error&&error.message.startsWith('Nhập đúng')?error.message:'Chưa thể kiểm tra bài nộp. Hãy giữ bản nháp và thử lại.');}
    finally{recovering.current=false;if(mounted.current)setIsRecovering(false);}
  };
  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (!exam) {
    return (
      <div className="flex h-screen items-center justify-center text-gray-500">
        Đang tải đề thi...
      </div>
    );
  }

  if(confirmedReceipt){
    const resultUrl=`/exam/${encodeURIComponent(examId)}/result/${encodeURIComponent(confirmedReceipt.id)}`;
    return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center p-4 sm:p-6">
      <section className="space-y-4 rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600"/>
        <h1 className="text-xl font-bold text-gray-900">Bài thi đã được nộp</h1>
        <p role="status" className="text-sm text-gray-600">Máy chủ đã xác nhận bài nộp chính thức. Không cần nộp lại. Nếu trang kết quả chưa mở, hãy dùng liên kết bên dưới.</p>
        {confirmedReceipt.recovered&&<p className="text-xs text-amber-900">Bản nháp đã lưu được giữ nguyên để đối chiếu nếu cần.</p>}
        <a href={resultUrl} className="zenox-primary block rounded-xl px-4 py-3 text-sm font-semibold">Mở kết quả</a>
        {!isProctoringEnabled && <Link href={practiceRetakeHref(examId,confirmedReceipt.id)} className="block rounded-xl border border-indigo-300 px-4 py-3 text-sm font-semibold text-indigo-800">Làm lại đề trong thẻ này</Link>}
      </section>
    </main>;
  }

  if(duplicateReceipt){
    return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center p-4 sm:p-6">
      <section className="rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-sm space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-600"/>
        <h1 className="text-xl font-bold text-gray-900">Lượt thi này đã có bài nộp</h1>
        <p className="break-words text-sm text-gray-600">{exam.title}</p>
        <p role="status" className="text-sm text-amber-900">Máy chủ giữ nguyên bài nộp chính thức đầu tiên, không chấm lại các đáp án từ thẻ này. Hãy tải bản nháp hiện tại trước khi rời trang nếu cần đối chiếu.</p>
        <div className="grid gap-2">
          <button type="button" onClick={downloadDraft} className="rounded-xl border border-amber-300 px-4 py-3 text-sm font-semibold">Tải bản nháp hiện tại</button>
          <button type="button" onClick={downloadSavedDraft} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold">Tải bản nháp đã lưu</button>
          {accessError&&<p role="alert" className="text-sm text-amber-900">{accessError}</p>}
          <Link href={`/exam/${encodeURIComponent(exam.id)}/result/${encodeURIComponent(duplicateReceipt)}`} className="zenox-primary rounded-xl px-4 py-3 text-sm font-semibold">Xem bài đã nộp</Link>
        </div>
      </section>
    </main>;
  }

  // A test run is never persisted, so show its result in this session instead of
  // navigating to an official result URL that cannot exist.
  if (previewResult) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center p-4 sm:p-6">
        <section className="rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-emerald-600" />
          <h1 className="text-xl font-bold text-gray-900">Kết quả làm thử</h1>
          <p className="mt-2 break-words text-sm text-gray-500">{exam.title}</p>
          <p className="my-6 text-4xl font-bold text-indigo-700 tabular-nums">{previewResult.score} / {previewResult.totalScore}</p>
          <p className="mb-6 text-sm text-gray-600">Kết quả này không được ghi vào bảng điểm hoặc lịch sử học sinh.</p>
          <div className="flex flex-col gap-3">
            <button type="button" onClick={() => window.location.reload()} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white">Làm thử lại</button>
            <Link href="/teacher/exams" className="rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-700">Về danh sách đề thi</Link>
          </div>
        </section>
      </main>
    );
  }

  if(!isPreview && readyId!==examId){
    return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center p-4">
      <section className="rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-bold text-gray-900">{accessError?'Chưa thể mở đề thi':'Đang tải đề thi...'}</h1>
        {accessError&&<><p role="alert" className="my-4 break-words text-sm text-gray-600">{accessError}</p>
          {!user&&<div className="mb-3 space-y-2 text-left">
            <label className="block text-xs font-semibold">Họ tên đã dùng khi làm bài<input value={studentName} onChange={e=>setStudentName(e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-sm" /></label>
            <label className="block text-xs font-semibold">Lớp / Số điện thoại đã dùng (nếu có)<input value={studentPhone} onChange={e=>setStudentPhone(e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-sm" /></label>
          </div>}
          <button type="button" onClick={downloadSavedDraft} className="mb-2 w-full rounded-xl border border-gray-300 py-3 text-sm font-semibold">Tải bản nháp đã lưu</button>
          <button type="button" onClick={recoverSubmission} disabled={isRecovering} className="mb-2 w-full rounded-xl border border-indigo-300 py-3 text-sm font-semibold text-indigo-800">Kiểm tra bài đã nộp</button>
          {recoverMessage&&<p role="status" className="mb-2 text-sm text-amber-900">{recoverMessage}</p>}
          <button type="button" onClick={()=>window.location.reload()} className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white">Kiểm tra lại đề thi</button>
        </>}
      </section>
    </main>;
  }
  if (isPreview && readyId !== examId && accessError) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center p-4">
        <section className="rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto mb-3 h-10 w-10 text-rose-500" />
          <h1 className="text-xl font-bold text-gray-900">Không thể làm thử đề</h1>
          <p role="alert" className="my-4 text-sm text-gray-600">{accessError}</p>
          <Link href={`/exam/${examId}`} className="block rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white">Vào phòng thi thông thường</Link>
        </section>
      </main>
    );
  }

  // Old wrong-question links used to send subset answers into the official
  // gradebook. Keep their draft/export/recovery path, but never submit again.
  if(isRetryParam){
    return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center p-4">
      <section className="space-y-4 rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-bold text-gray-900">Luyện lại câu sai đã chuyển về trang kết quả</h1>
        <p className="text-sm text-gray-600">Lượt luyện tập cũ không được nộp vào bảng điểm. Bản nháp nếu có vẫn được giữ; bạn có thể tải về hoặc kiểm tra bài đã nộp trước đây.</p>
        {!user&&<div className="space-y-2 text-left">
          <label className="block text-sm font-semibold">Họ tên đã dùng khi làm bài<input value={studentName} onChange={e=>setStudentName(e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>
          <label className="block text-sm font-semibold">Lớp / Số điện thoại đã dùng (nếu có)<input value={studentPhone} onChange={e=>setStudentPhone(e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>
        </div>}
        {accessError&&<p role="alert" className="text-sm text-amber-900">{accessError}</p>}
        {recoverMessage&&<p role="status" className="text-sm text-amber-900">{recoverMessage}</p>}
        <button type="button" onClick={downloadSavedDraft} className="w-full rounded-xl border px-4 py-3 text-sm font-semibold">Tải bản nháp đã lưu</button>
        <button type="button" disabled={isRecovering} onClick={recoverSubmission} className="w-full rounded-xl border px-4 py-3 text-sm font-semibold">Kiểm tra bài đã nộp</button>
        <button type="button" onClick={()=>router.back()} className="w-full rounded-xl border px-4 py-3 text-sm font-semibold">Quay lại kết quả</button>
        <Link href={`/exam/${examId}`} className="block rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white">Vào phòng thi đầy đủ</Link>
      </section>
    </main>;
  }

  // Pre-exam Start Screen (Lobby)
  if (!hasStarted) {
    const hasPassword = locked;

    return (
      <div className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center p-6">
        <div className="w-full rounded-2xl border border-gray-200 bg-white p-8 shadow-xl text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <FileText className="h-8 w-8" />
          </div>

          <h1 className="mb-2 text-2xl font-bold text-gray-900">{readyId===examId?exam.title:accessError?'Chưa thể mở đề thi':'Đang tải đề thi…'}</h1>
          {readyId===examId&&<p className="mb-6 text-sm text-gray-500">
            Thời gian: <strong>{exam.durationMinutes} phút</strong> | Số lượng:{' '}
            <strong>{exam.totalQuestions} câu hỏi</strong> (Trắc nghiệm, Đúng/Sai, Trả lời ngắn)
          </p>}

          {/* Teacher Preview Mode Banner if active */}
          {isPreview && readyId === examId && (
            <div className="mb-6 rounded-2xl bg-amber-50 p-4 border border-amber-200 text-left flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                <PlayCircle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-xs text-amber-900 uppercase tracking-wider">Chế độ Làm thử của Giáo viên (Test Run)</h4>
                <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                  Bạn đang trải nghiệm đề thi với tư cách giáo viên. Kết quả thi và lịch sử làm bài sẽ không được ghi vào bảng điểm của học sinh hay ảnh hưởng đến thống kê xếp hạng.
                </p>
              </div>
            </div>
          )}

          {/* Mode Badge & Guidance Card */}
          {isProctoringEnabled ? (
            <div className="mb-6 rounded-xl bg-indigo-50/70 p-4 text-left border border-indigo-100 text-sm text-indigo-950">
              <div className="flex items-center gap-2 font-semibold text-indigo-900 mb-2">
                <Shield className="h-4 w-4 text-indigo-600" />
                <span>Quy chế thi có Giám sát Chống gian lận</span>
              </div>
              <ul className="list-disc space-y-1 pl-5 text-xs text-indigo-900/80">
                <li>Hệ thống yêu cầu chế độ <strong>toàn màn hình (Fullscreen)</strong>.</li>
                <li>Hành vi chuyển tab hoặc thoát toàn màn hình sẽ được ghi nhận vào biên bản thi.</li>
                {maxViolations > 0 && (
                  <li>
                    Vi phạm vượt quá <strong>{maxViolations} lần</strong> sẽ bị hệ thống tự động cưỡng chế thu bài!
                  </li>
                )}
                <li>Khi hết giờ làm bài, hệ thống sẽ tự động thu bài thi.</li>
              </ul>
            </div>
          ) : (
            <div className="mb-6 rounded-xl bg-emerald-50/70 p-4 text-left border border-emerald-200 text-sm text-emerald-950">
              <div className="flex items-center gap-2 font-semibold text-emerald-900 mb-1">
                <BookOpen className="h-4 w-4 text-emerald-600" />
                <span>Chế độ Ôn tập / Tự luyện</span>
              </div>
              <p className="text-xs text-emerald-800 leading-relaxed">
                Đề thi tự do không bật giám sát. Bạn có thể phóng to, thu nhỏ, tra cứu tài liệu và chuyển tab mà không bị tính vi phạm gian lận.
              </p>
            </div>
          )}

          {/* Timing notice if set */}
          {(exam.settings?.startTime || exam.settings?.endTime) && (
            <div className="mb-4 text-xs text-gray-500 flex flex-wrap items-center justify-center gap-3">
              {exam.settings?.startTime && (
                <span className="flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-gray-400" />
                  Mở đề: {new Date(exam.settings.startTime).toLocaleString('vi-VN')}
                </span>
              )}
              {exam.settings?.endTime && (
                <span className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-gray-400" />
                  Hạn nộp: {new Date(exam.settings.endTime).toLocaleString('vi-VN')}
                </span>
              )}
            </div>
          )}

          {/* Candidate Identity Section */}
          {user ? (
            <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-center justify-between text-left">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shadow-sm">
                  {user.fullName.charAt(0)}
                </div>
                <div>
                  <div className="text-xs font-bold text-emerald-950">{user.fullName}</div>
                  <div className="text-[11px] text-emerald-700">SĐT: {user.phone}</div>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-200">
                Đã xác thực
              </span>
            </div>
          ) : (
            <div className="mb-5 text-left space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Họ và tên thí sinh <span className="text-rose-500">*</span>:
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={studentName}
                    disabled={checking || isRecovering}
                    onChange={e => setStudentName(e.target.value)}
                    placeholder="Nhập họ và tên của bạn để nộp bài..."
                    className="w-full rounded-xl border border-gray-300 py-2.5 pl-10 pr-4 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                  />
                  <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-gray-400" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Lớp / Số điện thoại <span className="text-gray-400 font-normal">(tùy chọn)</span>:
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={studentPhone}
                    disabled={checking || isRecovering}
                    onChange={e => setStudentPhone(e.target.value)}
                    placeholder="Ví dụ: Lớp 12A1 hoặc 0912..."
                    className="w-full rounded-xl border border-gray-300 py-2.5 pl-10 pr-4 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white"
                  />
                  <FileText className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-gray-400" />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-gray-500 pt-0.5">
                <span>Đã có tài khoản Zenox Exam?</span>
                <Link
                  href={`/login?redirect=/exam/${exam.id}`}
                  className="font-semibold text-indigo-600 hover:text-indigo-800 transition underline underline-offset-2 flex items-center gap-1"
                >
                  <LogIn className="h-3 w-3" />
                  <span>Đăng nhập tài khoản</span>
                </Link>
              </div>
            </div>
          )}

          {/* Password Gate if required */}
          {hasPassword && (
            <div className="mb-6 text-left">
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Mật khẩu đề thi (PIN):
              </label>
              <div className="relative">
                <input
                  type="password"
                  value={passwordInput}
                  disabled={checking || isRecovering}
                  onChange={e => setPasswordInput(e.target.value)}
                  placeholder="Nhập mật khẩu do giáo viên cung cấp..."
                  className="w-full rounded-xl border border-gray-300 py-2.5 pl-10 pr-4 text-sm font-medium focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-gray-400" />
              </div>
            </div>
          )}

          {retakeSlot && !isProctoringEnabled && <p className="mb-4 rounded-xl bg-emerald-50 p-3 text-left text-sm text-emerald-800">Lượt ôn tập mới. Kết quả và bản nháp của lượt trước vẫn được giữ.</p>}
          {!isPreview && <p className="mb-4 rounded-xl bg-indigo-50 p-3 text-left text-xs leading-5 text-indigo-900">
            Khi tải lại trong cùng thẻ, hãy vào lại bằng đúng thông tin ban đầu để tiếp tục. Thời gian vẫn chạy; nếu đã hết hạn, hãy tải bản nháp và liên hệ giáo viên.
          </p>}
          {scheduleBlocked && <p role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{scheduleBlocked==='EXAM_NOT_STARTED'?'Chưa đến giờ mở đề thi.':'Đã hết hạn nộp bài.'}</p>}
          {/* Access error message */}
          {accessError && (
            <div className="mb-4 rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 border border-rose-200">
              {accessError}
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              disabled={checking || isRecovering || readyId !== examId || Boolean(scheduleBlocked) || (locked && !passwordInput.trim())}
              onClick={handleStartExam}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-700 active:scale-95 transition"
            >
              <span>{checking ? 'Đang mở đề…' : isProctoringEnabled ? 'Bật Fullscreen & Bắt đầu thi' : 'Bắt đầu làm bài thi'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            {(scheduleBlocked||scheduleRecheckNeeded) && <button type="button" onClick={()=>window.location.reload()} className="w-full rounded-xl border border-gray-300 py-2.5 text-sm font-semibold">Kiểm tra lại giờ mở đề</button>}
            {!isPreview && <><button type="button" onClick={downloadSavedDraft} className="w-full rounded-xl border border-gray-300 py-2.5 text-sm font-semibold">Tải bản nháp đã lưu</button>
              <button type="button" onClick={recoverSubmission} disabled={isRecovering} className="w-full rounded-xl border border-indigo-300 py-2.5 text-sm font-semibold text-indigo-800">Kiểm tra bài đã nộp</button>
              {recoverMessage&&<p role="status" className="text-sm text-amber-900">{recoverMessage}</p>}</>}
            {protectedDraft && <a href={`/exam/${encodeURIComponent(examId)}`} target="_blank" rel="noopener noreferrer" className="block w-full rounded-xl border border-amber-300 bg-amber-50 py-2.5 text-sm font-semibold text-amber-900">Mở lượt khác trong thẻ mới (giữ bản nháp cũ)</a>}
            <Link
              href={`/exam/${exam.id}/print`}
              target="_blank"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50/80 py-2.5 text-xs font-bold text-blue-800 hover:bg-blue-100 hover:border-blue-300 active:scale-95 transition shadow-2xs"
            >
              <Printer className="h-4 w-4 text-blue-600" />
              <span>In đề thi giấy & Tải file Word (.doc) 📄</span>
            </Link>
            <Link
              href={`/exam/${exam.id}/leaderboard`}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50/90 py-2.5 text-xs font-bold text-amber-900 hover:bg-amber-100 hover:border-amber-400 active:scale-95 transition shadow-sm"
            >
              <Award className="h-4 w-4 text-amber-600" />
              <span>Xem Bảng Xếp Hạng & Điểm Cao 🏆</span>
            </Link>

            <Link
              href="/"
              className="flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-gray-500 hover:text-gray-800 transition"
            >
              <Home className="h-3.5 w-3.5" />
              <span>Quay về Trang chủ</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // The persisted pending marker is monotonic. Do not advertise editable
  // controls once the answer sheet is frozen, even when acknowledgement fails.
  const answerSheetFrozen = storageConflict || isAutoSubmitting || isSubmitting || submitError || draftPending.current || timeLeftSeconds === 0;
  // Active Exam Taking Screen
  return (
    <div className="zenox-workspace min-h-screen pb-16">
      {submitError && (
        <div role="alert" className="fixed inset-x-3 top-3 z-[70] mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 shadow-md">
          <p>{storageConflict ? 'Bản nháp đã thay đổi. Không nộp từ màn hình này; hãy tải cả hai bản.' : versionConflict ? 'Phiên bản đề đã thay đổi. Bài chưa được nộp; hãy tải bản nháp và liên hệ giáo viên.' : deadlineConflict || payloadError || identityError || 'Máy chủ chưa xác nhận nộp bài. Câu trả lời đang được giữ.'}</p>
          {storageConflict || versionConflict || deadlineConflict || payloadError ? (
            <button type="button" onClick={downloadDraft} className="zenox-primary rounded-lg px-3 py-2 font-semibold">Tải bản nháp</button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={isRecovering} onClick={() => handleSubmitExam()} className="zenox-primary rounded-lg px-3 py-2 font-semibold">Thử nộp lại</button>
              <button type="button" onClick={downloadDraft} className="rounded-lg border border-amber-400 px-3 py-2 font-semibold">Tải bản nháp</button>
            </div>
          )}
          {!isPreview&&<button type="button" disabled={isRecovering} onClick={recoverSubmission} className="rounded-lg border border-indigo-300 bg-white px-3 py-2 font-semibold text-indigo-800">Kiểm tra bài đã nộp</button>}
          {recoverMessage&&<p role="status" className="w-full text-xs">{recoverMessage}</p>}
        </div>
      )}
      {answerSheetFrozen&&!storageConflict&&!submitError&&<div role="status" className="mx-auto max-w-7xl border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">Bài làm đã được khóa để nộp. Vui lòng chờ máy chủ xác nhận.</div>}
      {oversizedIds.length>0&&!answerSheetFrozen&&<div role="alert" className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        <p className="min-w-0">{oversizedIds.length} câu trả lời vượt quá {MAX_ANSWER_TEXT_CHARS.toLocaleString('vi-VN')} ký tự. Nội dung vẫn được giữ nguyên; hãy rút gọn trước khi nộp.</p>
        <button type="button" onClick={()=>handleJumpToQuestion(oversizedIds[0])} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold">Đến câu cần sửa</button>
        {!isPreview&&<button type="button" onClick={downloadDraft} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold">Tải bản nháp hiện tại</button>}
      </div>}
      {tooManyAnswers&&!answerSheetFrozen&&<div role="alert" className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        <p className="min-w-0">Bài làm có {Object.keys(answers).length.toLocaleString('vi-VN')} câu đã ghi đáp án, vượt giới hạn {MAX_ANSWER_COUNT.toLocaleString('vi-VN')}. Hãy tải bản nháp và liên hệ giáo viên, hoặc chủ động bỏ chọn câu để có thể nộp. Không có đáp án nào bị tự động xóa.</p>
        {!isPreview&&<button type="button" onClick={downloadDraft} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold">Tải bản nháp hiện tại</button>}
      </div>}
      {deadlineTightened&&!submitError&&!answerSheetFrozen&&<div role="status" className="mx-auto max-w-7xl border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">Giáo viên đã cập nhật hạn nộp sớm hơn. Thời gian còn lại đã được điều chỉnh; bài làm vẫn được giữ.</div>}
      {sessionWarning&&!submitError&&<div role="status" className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        <p className="min-w-0">Phiên đăng nhập đã thay đổi. Bài làm và giờ thi vẫn được giữ nguyên. {isProctoringEnabled?'Hãy báo giáo viên; chuyển thẻ có thể bị tính vi phạm.':'Hãy đăng nhập lại đúng tài khoản trong thẻ khác trước khi nộp bài.'}</p>
        <button type="button" onClick={downloadDraft} className="rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold">Tải bản nháp hiện tại</button>
      </div>}
      {/* Sticky Test Header */}
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/95 px-3 sm:px-6 py-2.5 sm:py-3 backdrop-blur shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {!isProctoringEnabled && (
              <Link
                href="/"
                className="flex items-center justify-center h-8 w-8 sm:w-auto sm:h-auto gap-1 rounded-lg border border-gray-200 bg-gray-50 sm:px-2.5 sm:py-1 text-xs font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition shrink-0"
                title="Quay về Trang chủ"
                onClick={event=>{
                  if(unsafeExit()&&!finished.current&&!window.confirm('Bài làm có thể chưa được lưu hoặc nộp thành công. Hãy ở lại để tải bản nháp. Bạn vẫn muốn rời phòng thi?'))event.preventDefault();
                }}
              >
                <Home className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Trang chủ</span>
              </Link>
            )}

            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-bold text-gray-900 truncate max-w-[140px] xs:max-w-[180px] sm:max-w-md">{exam.title}</h1>
              <p className="text-[11px] sm:text-xs text-gray-500 truncate max-w-[140px] xs:max-w-[180px] sm:max-w-md" title={candidate.current?.name}>
                Thí sinh: <strong>{candidate.current?.name || 'Học sinh'}</strong>
              </p>
            </div>

            {/* Teacher Preview Badge */}
            {isPreview && (
              <span className="hidden sm:inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 border border-amber-200">
                <PlayCircle className="h-3 w-3 text-amber-600" />
                Làm thử
              </span>
            )}

            {/* Mode Indicator badge */}
            {isProctoringEnabled ? (
              <span className="hidden md:inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700 border border-indigo-200">
                <Shield className="h-3 w-3" />
                Giám sát
              </span>
            ) : (
              <span className="hidden md:inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                <BookOpen className="h-3 w-3" />
                Ôn tập tự do
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {/* Mobile Sheet Trigger */}
            <button
              type="button"
              onClick={() => setShowMobileNav(true)}
              className="lg:hidden flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50/80 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition active:scale-95"
              title="Mở danh sách câu hỏi"
            >
              <LayoutGrid className="h-4 w-4" />
              <span className="hidden xs:inline">Câu hỏi</span>
              <span className="bg-indigo-600 text-white rounded-full text-[10px] px-1.5 py-0.2">
                {completedCount}/{displayQuestions.length}
              </span>
            </button>

            {/* Timer Badge */}
            <div role="timer" aria-label="Thời gian còn lại"
              className={`flex items-center gap-1 rounded-xl px-2.5 sm:px-3.5 py-1.5 font-mono text-xs sm:text-sm font-bold shadow-inner ${
                timeLeftSeconds < 300
                  ? 'bg-rose-50 text-rose-600 animate-pulse border border-rose-200'
                  : 'bg-indigo-50 text-indigo-700 border border-indigo-100'
              }`}
            >
              <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>{formatTimer(timeLeftSeconds)}</span>
            </div>

            <button
              type="button"
              disabled={answerSheetFrozen || oversizedIds.length>0 || tooManyAnswers}
              onClick={() => {if(!storageConflictRef.current)setShowConfirmSubmit(true);}}
              className="rounded-xl bg-indigo-600 px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-bold text-white shadow-md hover:bg-indigo-700 active:scale-95 transition disabled:opacity-50 touch-manipulation cursor-pointer"
            >
              {isSubmitting ? 'Đang nộp...' : 'Nộp bài'}
            </button>
          </div>
        </div>
      </header>

      {/* Sticky Progress Bar & View Mode Toggle */}
      <div className="sticky top-[53px] sm:top-[57px] z-10 border-b border-slate-200/80 bg-white/95 px-3 sm:px-6 py-2 backdrop-blur shadow-2xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-slate-700">
            <span>Tiến độ:</span>
            <span className="text-indigo-600 font-bold">{completedCount}/{displayQuestions.length} câu</span>
            <span className="text-slate-400">({displayQuestions.length > 0 ? Math.round((completedCount / displayQuestions.length) * 100) : 0}%)</span>
            {flaggedIds.size > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full ml-1">
                <Flag className="w-3 h-3 text-amber-500 fill-amber-500" />
                {flaggedIds.size} cờ
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Font Size Zoom Switcher */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setFontSize('normal')}
                className={`px-2 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  fontSize === 'normal'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title="Cỡ chữ tiêu chuẩn (100%)"
              >
                A
              </button>
              <button
                type="button"
                onClick={() => setFontSize('large')}
                className={`px-2 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  fontSize === 'large'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title="Cỡ chữ lớn (115%)"
              >
                A+
              </button>
              <button
                type="button"
                onClick={() => setFontSize('xlarge')}
                className={`px-2 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  fontSize === 'xlarge'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
                title="Cỡ chữ rất lớn (130%)"
              >
                A++
              </button>
            </div>

            {/* View Mode Switcher */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl border border-slate-200">
              <button
                type="button"
                aria-label="Xem tất cả"
                onClick={() => changeViewMode('all')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === 'all'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Xem tất cả</span>
              </button>
              <button
                type="button"
                aria-label="Tập trung từng câu"
                onClick={() => changeViewMode('single')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                  viewMode === 'single'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tập trung từng câu</span>
              </button>
            </div>
          </div>
        </div>

        {/* Visual Progress Line */}
        <div className="mx-auto max-w-7xl mt-1.5 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300 rounded-full"
            style={{
              width: `${displayQuestions.length > 0 ? Math.round((completedCount / displayQuestions.length) * 100) : 0}%`,
            }}
          />
        </div>
      </div>

      {/* Main Examination Layout: 2 Columns */}
      <main className="mx-auto max-w-7xl px-3 sm:px-6 pt-4 sm:pt-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
          {!isPreview && <div role="status" className={`lg:col-span-4 flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium ${offline || saveFailed || storageConflict ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'}`}>
            {storageConflict ? 'Bản nháp đã thay đổi trong phiên này. Không ghi đè hoặc nộp từ màn hình này; hãy tải cả hai bản và mở lại.' : saveFailed ? 'Không lưu được bản nháp. Hãy giữ nguyên thẻ này.' : restored ? 'Đã khôi phục bài trong thẻ này' : 'Tự lưu trong thẻ này'}
            {offline && <strong>Mất kết nối. Hãy kết nối lại để nộp bài.</strong>}
            {(offline || saveFailed || storageConflict) && <button type="button" onClick={downloadDraft} className="rounded-lg border border-amber-400 bg-white px-2 py-1 font-semibold">Tải bản nháp hiện tại</button>}
            {storageConflict&&<><button type="button" onClick={downloadSavedDraft} className="rounded-lg border border-amber-400 bg-white px-2 py-1 font-semibold">Tải bản nháp đã lưu</button>
              {!submitError&&<button type="button" onClick={recoverSubmission} disabled={isRecovering} className="rounded-lg border bg-white px-2 py-1 font-semibold">Kiểm tra bài đã nộp</button>}
              {recoverMessage&&!submitError&&<span>{recoverMessage}</span>}
              {accessError&&<span>{accessError}</span>}</>}
          </div>}
          <div className="lg:col-span-4 flex flex-wrap gap-2 items-center rounded-2xl border border-indigo-100 bg-white p-3 text-sm">
            <strong className="mr-auto text-indigo-950">Hoàn thành {completedCount}/{displayQuestions.length} câu</strong>
            {(['missing','flag'] as const).map(kind => {
              const list = kind === 'missing' ? unfinished : displayQuestions.filter(q => flaggedIds.has(q.id));
              if (!list.length) return null;
              const next = displayQuestions.slice(currentQuestionIndex + 1).find(q => list.includes(q)) || list[0];
              return <button key={kind} type="button" onClick={() => handleJumpToQuestion(next.id)}
                className="rounded-xl bg-indigo-50 px-3 py-2 font-semibold text-indigo-800 hover:bg-indigo-100">
                {kind === 'missing' ? 'Câu chưa xong' : 'Câu gắn cờ'} ({list.length}) → {displayQuestions.indexOf(next)+1}
              </button>;
            })}
          </div>
          <div className="space-y-4 lg:col-span-3">
            {viewMode === 'all' ? (
              displayQuestions.map((q, index) => (
                <QuestionCard
                  key={q.id}
                  question={q}
                  displayNumber={index + 1}
                  selectedOption={answers[q.id]}
                  answerTooLong={answerTextTooLong(answers[q.id])}
                  isFlagged={flaggedIds.has(q.id)}
                  onSelectOption={val => handleSelectOption(q.id, val)}
                  onClearAnswer={() => handleSelectOption(q.id, undefined)}
                  onSelectTrueFalse={(key, value) => handleSelectTrueFalse(q.id, key, value)}
                  onToggleFlag={() => handleToggleFlag(q.id)}
                  audioPlayCount={audioPlays[q.id]??0}
                  onAudioCompleted={() => handleAudioCompleted(q)}
                  readOnly={answerSheetFrozen}
                  audioDisabled={answerSheetFrozen}
                  showAnswer={false}
                  fontSize={fontSize}
                />
              ))
            ) : (
              displayQuestions[currentQuestionIndex] && (
                <div className="space-y-4">
                  <QuestionCard
                    key={displayQuestions[currentQuestionIndex].id}
                    question={displayQuestions[currentQuestionIndex]}
                    displayNumber={currentQuestionIndex + 1}
                    selectedOption={answers[displayQuestions[currentQuestionIndex].id]}
                    answerTooLong={answerTextTooLong(answers[displayQuestions[currentQuestionIndex].id])}
                    isFlagged={flaggedIds.has(displayQuestions[currentQuestionIndex].id)}
                    onSelectOption={val => handleSelectOption(displayQuestions[currentQuestionIndex].id, val)}
                    onClearAnswer={() => handleSelectOption(displayQuestions[currentQuestionIndex].id, undefined)}
                    onSelectTrueFalse={(key, value) => handleSelectTrueFalse(displayQuestions[currentQuestionIndex].id, key, value)}
                    onToggleFlag={() => handleToggleFlag(displayQuestions[currentQuestionIndex].id)}
                    audioPlayCount={audioPlays[displayQuestions[currentQuestionIndex].id]??0}
                    onAudioCompleted={() => handleAudioCompleted(displayQuestions[currentQuestionIndex])}
                    readOnly={answerSheetFrozen}
                    audioDisabled={answerSheetFrozen}
                    showAnswer={false}
                    fontSize={fontSize}
                  />

                  {/* Single Mode Navigation Bar */}
                  <div className="flex items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-gray-200/80 shadow-xs">
                    <button
                      type="button"
                      disabled={currentQuestionIndex === 0}
                      onClick={() => navigateTo(prev => Math.max(0, prev - 1))}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 disabled:opacity-40 transition cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Câu trước</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-3 py-1.5 rounded-xl">
                        Câu {currentQuestionIndex + 1} / {displayQuestions.length}
                      </span>
                      <span className="hidden md:inline text-[11px] text-slate-400">
                        (Dùng phím ← / →)
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={currentQuestionIndex >= displayQuestions.length - 1}
                      onClick={() => navigateTo(prev => Math.min(displayQuestions.length - 1, prev + 1))}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold text-xs hover:bg-indigo-700 disabled:opacity-40 transition shadow-xs cursor-pointer"
                    >
                      <span>Câu tiếp theo</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )
            )}
          </div>

          {/* Navigation & Info Sidebar (1 Col) */}
          <div className="hidden lg:block space-y-4 lg:col-span-1">
            <QuestionNavGrid
              questions={displayQuestions}
              answers={answers}
              activeQuestionId={viewMode === "all" ? undefined : displayQuestions[currentQuestionIndex]?.id}
              flaggedQuestionIds={flaggedIds}
              onSelectQuestion={handleJumpToQuestion}
            />

            {/* Anti-cheat or Practice card */}
            {isProctoringEnabled ? (
              <div className="rounded-xl border border-indigo-100 bg-white p-4 text-xs text-gray-600 shadow-sm">
                <div className="flex items-center gap-2 font-bold text-indigo-900 mb-2">
                  <Shield className="h-4 w-4 text-indigo-600" />
                  <span>Quy chế giám sát</span>
                </div>
                <div className="space-y-1.5 text-gray-500">
                  <div className="flex justify-between">
                    <span>Rời màn hình:</span>
                    <strong className={report.outScreenCount > 0 ? 'text-amber-600' : 'text-gray-700'}>
                      {report.outScreenCount} / {maxViolations > 0 ? maxViolations : '∞'} lần
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Thoát toàn màn hình:</span>
                    <strong className={report.fullscreenExitCount > 0 ? 'text-amber-600' : 'text-gray-700'}>
                      {report.fullscreenExitCount} lần
                    </strong>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-100 bg-white p-4 text-xs text-gray-600 shadow-sm">
                <div className="flex items-center gap-2 font-bold text-emerald-800 mb-1">
                  <BookOpen className="h-4 w-4 text-emerald-600" />
                  <span>Chế độ Ôn tập</span>
                </div>
                <p className="text-[11px] text-gray-500 leading-relaxed">
                  Đề thi tự do không tính vi phạm. Bạn có thể tự ôn luyện và kiểm tra lại câu trả lời trước khi nộp.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>

            {/* Mobile Bottom Sheet Drawer for Question Navigation */}
      {showMobileNav && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/50 backdrop-blur-xs lg:hidden animate-fade-in">
          <div className="w-full rounded-t-2xl bg-white p-4 shadow-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-2">
              <div className="flex items-center gap-2">
                <LayoutGrid className="h-4 w-4 text-indigo-600" />
                <span className="font-bold text-sm text-gray-900">Danh sách câu hỏi</span>
                <span className="text-xs text-gray-500 font-medium">({completedCount}/{displayQuestions.length} đã làm)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileNav(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 py-2">
              <QuestionNavGrid
                questions={displayQuestions}
                answers={answers}
                activeQuestionId={viewMode === "all" ? undefined : displayQuestions[currentQuestionIndex]?.id}
                flaggedQuestionIds={flaggedIds}
                onSelectQuestion={(questionId) => {
                  setShowMobileNav(false);
                  handleJumpToQuestion(questionId);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Floating Action Button for Mobile Question Grid */}
      <div className="fixed bottom-4 right-4 z-30 lg:hidden">
        <button
          type="button"
          onClick={() => setShowMobileNav(true)}
          className="flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-3 text-xs font-bold text-white shadow-xl shadow-indigo-300 hover:bg-indigo-700 active:scale-95 transition cursor-pointer"
        >
          <LayoutGrid className="h-4 w-4" />
          <span>Bảng câu ({completedCount}/{displayQuestions.length})</span>
        </button>
      </div>

      {/* Warning Modal for Proctoring Violations */}
      <ProctoringModal
        isOpen={showWarningModal && !submitError}
        violationCount={report.outScreenCount + report.fullscreenExitCount}
        maxViolations={maxViolations}
        isAutoSubmitting={isAutoSubmitting}
        latestViolation={latestViolation}
        onDismiss={async () => {
          setShowWarningModal(false);
          await requestFullscreen();
        }}
      />

      {/* Enhanced Confirmation Modal before Submit */}
      {showConfirmSubmit && (() => {
        const answeredCount = completedCount;
        const unansweredList = unfinished;
        const flaggedList = displayQuestions.filter(q => flaggedIds.has(q.id));

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100 mb-4">
                <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                  unansweredList.length > 0 ? 'bg-amber-50 text-amber-600 border border-amber-200' : 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                }`}>
                  {unansweredList.length > 0 ? <AlertTriangle className="h-6 w-6" /> : <CheckCircle2 className="h-6 w-6" />}
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Rà soát trước khi Nộp bài</h3>
                  <p className="text-xs text-gray-500">Kiểm tra kỹ các câu hỏi trước khi xác nhận nộp bài</p>
                </div>
              </div>

              {/* Stats Overview */}
              <div className="grid grid-cols-3 gap-2.5 mb-4">
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-center">
                  <div className="text-lg font-black text-slate-800">{answeredCount}/{displayQuestions.length}</div>
                  <div className="text-[11px] text-slate-500 font-semibold mt-0.5">Đã xong</div>
                </div>
                <div className={`p-3 rounded-2xl border text-center ${
                  unansweredList.length > 0 ? 'bg-amber-50/80 border-amber-200 text-amber-800' : 'bg-emerald-50/80 border-emerald-200 text-emerald-800'
                }`}>
                  <div className="text-lg font-black">{unansweredList.length}</div>
                  <div className="text-[11px] font-semibold mt-0.5">Chưa xong</div>
                </div>
                <div className="p-3 rounded-2xl bg-indigo-50/80 border border-indigo-200 text-center text-indigo-800">
                  <div className="text-lg font-black">{flaggedList.length}</div>
                  <div className="text-[11px] font-semibold mt-0.5">Đang gắn cờ</div>
                </div>
              </div>

              {/* Warning if unanswered */}
              {unansweredList.length > 0 && (
                <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <div className="font-bold flex items-center gap-1.5 mb-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Bạn còn {unansweredList.length} câu chưa hoàn thành:</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
                    {unansweredList.map((q) => {
                      const qIdx = displayQuestions.findIndex(x => x.id === q.id);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => {
                            setShowConfirmSubmit(false);
                            handleJumpToQuestion(q.id);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold text-xs hover:bg-amber-100 transition shadow-2xs cursor-pointer"
                          title="Bấm để chuyển tới làm câu này"
                        >
                          Câu {qIdx + 1}
                          {q.type === 'true_false' && q.subItems?.length ? ' · thiếu ' + missingParts(q, answers[q.id]).join(', ') : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Notice if flagged */}
              {flaggedList.length > 0 && (
                <div className="mb-4 p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                  <div className="font-bold flex items-center gap-1.5 mb-1.5">
                    <Flag className="w-4 h-4 text-indigo-600" />
                    <span>Các câu bạn đã gắn cờ xem lại ({flaggedList.length}):</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-1">
                    {flaggedList.map((q) => {
                      const qIdx = displayQuestions.findIndex(x => x.id === q.id);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => {
                            setShowConfirmSubmit(false);
                            handleJumpToQuestion(q.id);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-indigo-300 text-indigo-900 font-bold text-xs hover:bg-indigo-100 transition shadow-2xs cursor-pointer"
                          title="Bấm để xem lại câu này"
                        >
                          Câu {qIdx + 1}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setShowConfirmSubmit(false);
                    const target = unansweredList[0] ?? flaggedList[0];
                    if (target) handleJumpToQuestion(target.id);
                  }}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  {unansweredList.length > 0 ? 'Làm tiếp câu còn thiếu' : 'Tiếp tục rà soát'}
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleSubmitExam()}
                  className="px-5 py-2.5 rounded-xl zenox-primary text-xs font-bold shadow-sm transition disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Đang nộp...' : 'Xác nhận nộp bài'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
