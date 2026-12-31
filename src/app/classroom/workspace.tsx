'use client';
import Link from 'next/link';
import {GuideNotice} from '@/components/GuideNotice';
import dynamic from 'next/dynamic';
const ClassroomExamRoom=dynamic(()=>import('@/components/ClassroomExamRoom').then(m=>m.ClassroomExamRoom),{ssr:false,loading:()=><p role="status" className="p-5 text-center">Đang chuẩn bị câu hỏi…</p>});
import {classroomAssignmentKind,classroomAssignmentKindLabel,type ClassroomAssignmentKind} from '@/classroom/attemptPolicy';
import {classroomAssignmentErrors,validClassroomDuration,type ClassroomContractError} from '@/classroom/assignmentContract';
import {CLASSROOM_MAX_ANSWER_TEXT,classroomAnswerTooLong,classroomSheetTooLarge} from '@/classroom/answerLimits';
import {withAnswer} from '@/utils/answerLimits';
import {classCreationKey,readClassCreationIntent,matchesClassCreationReceipt,type ClassCreationIntent} from '@/classroom/classCreationIntent';
import {isLifecycleAction,matchesLifecycleReceipt} from '@/classroom/lifecycleReceipt';
import {examRequestJson} from '@/utils/examRequest';
import {createExamClock} from '@/utils/examClock';
import {matchesClassroomStart,matchesClassroomSubmission,matchesClassroomReview,matchesClassroomGradebook} from '@/classroom/attemptReceipt';
import {assignmentIntentKey,readAssignmentIntent,definiteAssignmentRefusal,validAssignmentRevision,matchesAssignmentReceipt,type AssignmentIntent} from '@/classroom/assignmentIntent';
import {classroomGradeCsv,gradeStatusLabel,type GradeStatus} from '@/classroom/gradeExport';
import {inspectClassroomDraft,parseClassroomDraft,writeClassroomDraft,removeClassroomDraft} from '@/classroom/draft';
import { useEffect,useRef,useState } from 'react';
import {BookOpen,UsersRound,UserRoundCheck,ClipboardList,School,KeyRound,LayoutDashboard,ChevronDown,Plus,ArrowRight} from 'lucide-react';
const QuestionCard=dynamic(()=>import('@/components/QuestionCard').then(m=>m.QuestionCard),{ssr:false,loading:()=><p role="status">Đang tải câu hỏi…</p>});
import {mergeTrueFalseAnswer} from '@/utils/trueFalseAnswer';
import {evaluateQuestion,formatQuestionPoints} from '@/utils/questionGrade';
import { classroomDashboard, classroomOptions, classroomAssignments, studentAssignmentGroup, matchesClassroomText, classroomGradeSummary, classroomVisibleGrades, type ClassroomGradeFilter, type ClassroomGradeSort, type StudentAssignmentGroup } from '@/classroom/dashboard';
import { fromLocalDateTime,toLocalDateTime } from '@/utils/examSettings';
import type { Question as ReviewQuestion, StudentAnswerValue } from '@/types/exam';

type ClassRow={id:string;name:string;join_code:string|null;rosterRevision:string};
type Member={class_id:string;user_id:string;full_name:string;phone:string;approval_id:string|null};
type ExamRow={id:string;title:string;editRevision:string|null;durationMinutes:number;totalQuestions:number;eligibility:{ok:true;policy:string;shuffleQuestions:boolean;shuffleOptions:boolean}|{ok:false;code:ClassroomContractError|'INVALID_EXAM'}};
type Assignment={id:string;class_id:string;class_name:string;title:string;version?:string;opens_at:string;closes_at:string;duration_minutes:number;attempt_limit?:number|null;shuffle_questions?:boolean;shuffle_options?:boolean;attempt_no?:number|null;can_retake?:boolean;cancelled_at:string|null;status?:'submitted'|'cancelled'|'expired'|'in_progress'|'not_open'|'closed'|'available'|'revoked';revoked_at?:string|null;revoked_count?:number;attempt_deadline?:string|null;extended_minutes?:number|null;makeup_closes_at?:string|null;attempt_id?:string|null;submitted_at?:string|null;score?:number|null;total_score?:number|null;assigned_count?:number;submitted_count?:number;can_review?:boolean};
type JoinRequest={id:string;class_id:string;full_name:string;created_at:string};
type MyRequest={id:string;class_name:string;status:'pending'|'approved'|'rejected'|'withdrawn';created_at:string;decided_at:string|null};
type ClassroomRole='teacher'|'student';
type ManagerSection='overview'|'members'|'assign'|'results';
type MyMembership={class_id:string;class_name:string;approval_id:string|null;teacher_name:string;member_count:number};
type Workspace={role:ClassroomRole|null;serverNow:number;myMemberships:MyMembership[];joinRequests:JoinRequest[];myRequests:MyRequest[];actorId:string;classes:ClassRow[];members:Member[];exams:ExamRow[];owned:Assignment[];assigned:Assignment[]};
type Question=ReviewQuestion;
type Attempt={id:string;deadline:string;serverNow:number;version:string;submitted:boolean;questions:Question[]};
type GradeRow={attempt_no?:number|null;status:GradeStatus;user_id:string;attempt_id:string|null;extended_minutes:number|null;can_extend:boolean;can_makeup:boolean;can_revoke:boolean;revoked_at:string|null;makeup_closes_at:string|null;full_name:string;started_at:string|null;deadline:string|null;submitted_at:string|null;score:number|null;total_score:number|null};
type HistoryRow={id:string;attempt_no:number;started_at:string;submitted_at:string|null;score:number|null;total_score:number|null};
type HistoryPage={actorId:string;assignmentId:string;studentId:string;rows:HistoryRow[];nextBefore:number|null};
type Answers=Record<number,StudentAnswerValue>;
type Review={assignmentId:string;title:string;version:string;questions:ReviewQuestion[];answers:Answers;score:number;totalScore:number;submittedAt:string};
const field='w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm';
const button='rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white';
const panel='min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-sm';
const api='/api/classroom';
const display=(v:string)=>new Date(v).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'});
const draftKey=(actor:string,attempt:string)=>'zenox:classroom:'+actor+':'+attempt;

export default function ClassroomWorkspace(){
  const [data,setData]=useState<Workspace|null>(null),[selected,setSelected]=useState('');
  const [roleChoice,setRoleChoice]=useState<ClassroomRole|null>(null);
  const [studentClass,setStudentClass]=useState('');
  const [studentFilter,setStudentFilter]=useState<StudentAssignmentGroup|'all'>('all');
  const [examSearch,setExamSearch]=useState('');
  const [memberQuery,setMemberQuery]=useState(''),[assignmentQuery,setAssignmentQuery]=useState('');
  const [gradeQuery,setGradeQuery]=useState(''),[gradeFilter,setGradeFilter]=useState<ClassroomGradeFilter>('all'),[gradeSort,setGradeSort]=useState<ClassroomGradeSort>('name');
  const [name,setName]=useState(''),[joinCode,setJoinCode]=useState(''),[examId,setExamId]=useState('');
  const [limit,setLimit]=useState('1');
  const [studentKind,setStudentKind]=useState<ClassroomAssignmentKind|'all'>('all');
  const [teacherKind,setTeacherKind]=useState<ClassroomAssignmentKind|'all'>('all');
  const practice=limit==='unlimited';
  const [durationOverride,setDurationOverride]=useState('');
  const [assignmentFilter,setAssignmentFilter]=useState<'all'|'open'|'upcoming'|'closed'|'cancelled'>('all');
  const [managerSection,setManagerSection]=useState<ManagerSection>('members');
  const managerLinkActor=useRef<string|null>(null);
  function navigateManager(next:ManagerSection){
    setManagerSection(next);
    const url=new URL(window.location.href);
    url.searchParams.set('section',next);
    window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
  }
  function chooseManagedClass(id:string){
    setSelected(id);
    const url=new URL(window.location.href);url.searchParams.set('class',id);
    window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
  }
  const [history,setHistory]=useState<HistoryPage|null>(null);
  const [opens,setOpens]=useState(''),[closes,setCloses]=useState('');
  const [classPending,setClassPending]=useState<ClassCreationIntent|null>(null),[classStorageBlocked,setClassStorageBlocked]=useState(false);
  const [assignPending,setAssignPending]=useState<AssignmentIntent|null>(null),[assignStorageBlocked,setAssignStorageBlocked]=useState(false);
  const [actionBusy,setBusy]=useState(false),[refreshing,setRefreshing]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const busy=actionBusy||refreshing;
  const [roomId,setRoomId]=useState<string|null>(null);
  function roomLocation(id:string|null){
    const url=new URL(window.location.href);
    if(id){url.searchParams.set('room',id);url.hash='';}else url.searchParams.delete('room');
    window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
    setRoomId(id);
    window.scrollTo({top:0});
  }
  const [attempt,setAttempt]=useState<Attempt|null>(null),[answers,setAnswers]=useState<Answers>({});
  const latestAnswers=useRef<Answers>({});
  function replaceAnswers(next:Answers){latestAnswers.current=next;setAnswers(next);}
  const [duplicateReceipt,setDuplicateReceipt]=useState<{actorId:string;attemptId:string;version:string;answers:Answers}|null>(null);
  const [remaining,setRemaining]=useState(0),[result,setResult]=useState<{score:number|null;totalScore:number|null}|null>(null);
  const [review,setReview]=useState<{actorId:string;paper:Review}|null>(null);
  const reviewSection=useRef<HTMLElement>(null);
  useEffect(()=>{if(review)reviewSection.current?.scrollIntoView({block:'start',behavior:'smooth'});},[review]);
  const [gradebook,setGradebook]=useState<{id:string;rows:GradeRow[]}|null>(null);
  useEffect(()=>{setMemberQuery('');setAssignmentQuery('');setAssignmentFilter('all');setTeacherKind('all');setGradebook(null);setHistory(null);},[selected,data?.actorId]);
  useEffect(()=>{setGradeQuery('');setGradeFilter('all');setGradeSort('name');},[gradebook?.id]);
  const [draftFailed,setDraftFailed]=useState(false);
  const [protectedDraft,setProtectedDraft]=useState(false);
  const [pendingSubmission,setPendingSubmission]=useState(false);
  const draft=useRef<{key:string;actor:string;assignmentId:string;raw:string|null;blocked:boolean;pending:boolean;unsaved:boolean}|null>(null);
  const busyRef=useRef(false),refreshPending=useRef(false),lastActor=useRef<string|null>(null);
  const refreshGeneration=useRef(0),confirmedActor=useRef<string|null>(null);
  const [extensionMinutes,setExtensionMinutes]=useState(15);
  const [makeupMinutes,setMakeupMinutes]=useState(30);
  const [serverClock]=useState(createExamClock);
  const secondsRemaining=(sheet:Attempt)=>Math.max(0,Math.ceil((Date.parse(sheet.deadline)-serverClock.now())/1000));
  const activeAssignment=data?.assigned.find(a=>a.attempt_id===attempt?.id);
  const activeStatus=activeAssignment?.status;
  const activeCancelled=activeStatus==='cancelled';
  const activeExpired=activeStatus==='expired';
  const activeRevoked=activeStatus==='revoked';
  const roomAssignment=data?.assigned.find(a=>a.id===roomId);
  const roomEligible=Boolean(roomAssignment&&(roomAssignment.status==='available'||roomAssignment.status==='in_progress'||(roomAssignment.can_retake&&roomAssignment.attempt_id)));
  useEffect(()=>{
    if(roomId&&!attempt&&data&&(data.role!=='student'||!roomEligible)){
      roomLocation(null);
    }
  },[roomId,!!attempt,data?.role,roomEligible,!!data]);
  const identityChanged=Boolean(attempt&&data&&draft.current&&draft.current.actor!==data.actorId);

  // Hide unverifiable private data without discarding local or in-memory drafts.
  function invalidateWorkspace(){
    refreshGeneration.current++;
    refreshPending.current=false;setRefreshing(false);
    confirmedActor.current=null;
    setData(null);setHistory(null);setReview(null);setGradebook(null);setResult(null);setNotice('');
  }

  async function refresh(){
    const generation=++refreshGeneration.current;
    refreshPending.current=true;setRefreshing(true);
    try{
      const {response:r,data:body}=await examRequestJson(api,{cache:'no-store'});
      if(!r.ok||!body.success||typeof body.actorId!=='string'||!body.actorId||![null,'student','teacher'].includes(body.role)||!Number.isSafeInteger(body.serverNow)||body.serverNow<=0||!['classes','members','exams','owned','assigned','joinRequests','myRequests','myMemberships'].every(key=>Array.isArray(body[key])))throw new Error(body.error||'Không tải được lớp.');
      if(generation!==refreshGeneration.current)return;
      serverClock.sync(body.serverNow);
      const sameActor=confirmedActor.current===body.actorId;
      if(lastActor.current!==null&&lastActor.current!==body.actorId){setName('');setJoinCode('');setStudentClass('');setStudentFilter('all');setStudentKind('all');setRoleChoice(null);}
      lastActor.current=body.actorId;
      confirmedActor.current=body.actorId;
      setReview(last=>last&&last.actorId===body.actorId&&body.assigned.some((a:Assignment)=>a.id===last.paper.assignmentId&&a.version===last.paper.version&&a.can_review)?last:null);
      setGradebook(last=>sameActor&&body.owned.some((a:Assignment)=>a.id===last?.id)?last:null);
      if(!sameActor){setResult(null);setHistory(null);setLimit('1');setDurationOverride('');setAssignmentFilter('all');}
      setDuplicateReceipt(last=>last?.actorId===body.actorId?last:null);
      try{
        const raw=sessionStorage.getItem(assignmentIntentKey(body.actorId));
        const saved=raw===null?null:readAssignmentIntent(raw,body.actorId);
        setAssignPending(saved);setAssignStorageBlocked(raw!==null&&!saved);
      }catch{setAssignPending(null);setAssignStorageBlocked(true);}
      try{
        const raw=sessionStorage.getItem(classCreationKey(body.actorId)),saved=raw===null?null:readClassCreationIntent(raw,body.actorId);
        setClassPending(saved);setClassStorageBlocked(raw!==null&&!saved);
        if(saved)setName(saved.name);
      }catch{setClassPending(null);setClassStorageBlocked(true);}
      setData(body);setSelected(last=>{const requested=new URLSearchParams(window.location.search).get('class');return body.classes.some((c:ClassRow)=>c.id===last)?last:body.classes.some((c:ClassRow)=>c.id===requested)?requested!:body.classes[0]?.id||'';});
      setExamId(last=>{const requested=new URLSearchParams(window.location.search).get('exam');return body.exams.some((e:ExamRow)=>e.id===last)?last:body.exams.some((e:ExamRow)=>e.id===requested)?requested!:body.exams.find((e:ExamRow)=>e.eligibility?.ok)?.id||body.exams[0]?.id||'';});
      setError('');
      return body as Workspace;
    }catch(e){
      if(generation!==refreshGeneration.current)return;
      invalidateWorkspace();
      if(e instanceof DOMException&&e.name==='TimeoutError')throw new Error('Quá thời gian xác nhận danh sách lớp. Bản nháp vẫn được giữ; hãy tải lại.');
      throw e;
    }finally{if(generation===refreshGeneration.current){refreshPending.current=false;setRefreshing(false);}}
  }
  useEffect(()=>{
    if(data?.role!=='teacher'||managerLinkActor.current===data.actorId)return;
    managerLinkActor.current=data.actorId;
    const params=new URLSearchParams(window.location.search),requested=params.get('section');
    setManagerSection(requested==='overview'||requested==='members'||requested==='assign'||requested==='results'?requested:params.has('exam')?'assign':'members');
  },[data?.role,data?.actorId]);
  // Direct links from the student's workspace open the existing sections once
  // the server-confirmed role and data are present. No duplicate classroom route.
  useEffect(()=>{
    if(data?.role!=='student'||roomId||attempt||identityChanged)return;
    const scroll=()=>{
      if(window.location.hash==='#classroom-join')document.getElementById('classroom-join')?.scrollIntoView({block:'start'});
    };
    scroll();
    window.addEventListener('hashchange',scroll);
    return ()=>window.removeEventListener('hashchange',scroll);
  },[data?.role,data?.actorId,roomId,!!attempt,identityChanged]);
  function refreshFromUi(){
    // A workspace refresh has current totals, not individual grade rows.
    // Never present an older open gradebook as if refreshed with those totals.
    setGradebook(null);setNotice('');
    void refresh().catch(e=>setError(e.message));
  }
  useEffect(()=>{
    const requested=new URLSearchParams(window.location.search).get('room');
    if(requested&&requested.length<=200)setRoomId(requested);
    setOpens(toLocalDateTime(new Date(Date.now()-60000).toISOString()));
    setCloses(toLocalDateTime(new Date(Date.now()+3600000).toISOString()));
    refresh().catch(e=>setError(e.message));
  },[]);
  useEffect(()=>{
    if(!attempt)return;
    const tick=()=>setRemaining(secondsRemaining(attempt));
    tick();const timer=setInterval(tick,1000);
    // Re-anchor on return from sleep/offline using the roster-scoped server
    // snapshot. It never replaces the pinned attempt or grants an extension.
    let active=true;
    const sync=()=>{
      tick();
      if(document.visibilityState!=='visible'||!navigator.onLine||busyRef.current||refreshPending.current)return;
      setGradebook(null);
      void refresh().then(()=>{if(active)tick();}).catch(e=>{if(active)setError(e.message);});
    };
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('focus',sync);
    window.addEventListener('online',sync);
    return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',sync);window.removeEventListener('focus',sync);window.removeEventListener('online',sync);};
  },[attempt,serverClock]);

  useEffect(()=>{
    const changedElsewhere=(event:StorageEvent)=>{
      const active=draft.current;
      if(active&&event.storageArea===localStorage&&(event.key===null||event.key===active.key)){
        if(event.key===null||event.newValue!==active.raw){active.blocked=true;setProtectedDraft(true);}
      }
    };
    window.addEventListener('storage',changedElsewhere);return()=>window.removeEventListener('storage',changedElsewhere);
  },[]);
  const hasUnsafeDraft=()=>Boolean(draft.current&&(draft.current.unsaved||
    (draft.current.blocked&&Object.keys(latestAnswers.current).length>0)));
  const confirmLeaveDraft=()=>!hasUnsafeDraft()||window.confirm('Bài làm có thể chưa được lưu trên thiết bị. Hãy tải bản nháp trước khi rời lượt thi. Bạn vẫn muốn rời?');
  useEffect(()=>{
    const warn=(event:BeforeUnloadEvent)=>{
      if(!hasUnsafeDraft())return;
      event.preventDefault();event.returnValue='';
    };
    // Next.js sidebar/header links are client navigations and do not trigger
    // beforeunload. Warn for an explicit same-tab navigation or logout too.
    const onNavigation=(event:MouseEvent)=>{
      if(!hasUnsafeDraft()||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const target=event.target instanceof Element?event.target:null;
      const link=target?.closest('a[href]') as HTMLAnchorElement|null;
      const logout=target?.closest('button[aria-label="Đăng xuất"]');
      if(link&&(link.download||link.target&&link.target!=='_self'||link.href===location.href))return;
      if((link||logout)&&!confirmLeaveDraft()){event.preventDefault();event.stopPropagation();}
    };
    window.addEventListener('beforeunload',warn);
    document.addEventListener('click',onNavigation,true);
    return()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',onNavigation,true);};
  },[]);
  async function action(payload:object,after?:(body:any)=>void|Promise<void>,rejected?:(body:any)=>void){
    const actor=data?.actorId;
    if(!actor||confirmedActor.current!==actor||busyRef.current||refreshPending.current)return;busyRef.current=true;setBusy(true);setError('');setNotice('');
    try{
      const {response:r,data:body}=await examRequestJson(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,expectedActorId:actor})});
      if(!r.ok||!body.success){
        rejected?.(body);
        if(r.status===401||body.code==='ATTEMPT_IDENTITY_CHANGED'||body.code==='AUTH_SESSION_INVALID')invalidateWorkspace();
        else if(r.status===403&&'action' in payload){if(payload.action==='review')setReview(null);if(payload.action==='gradebook')setGradebook(null);}
        if(['ASSIGNMENT_CANCELLED','ASSIGNMENT_EXPIRED','ASSIGNMENT_CLOSED','ASSIGNMENT_REVOKED','CLASS_JOIN_CODE_CHANGED','CLASS_MEMBERSHIP_CHANGED','ASSIGNMENT_SOURCE_CHANGED','ASSIGNMENT_ROSTER_CHANGED','ASSIGNMENT_CONFIRMATION_REQUIRED','RETAKE_STALE','ATTEMPT_LIMIT_REACHED','RETAKE_DENIED'].includes(body.code))await refresh().catch(()=>undefined);
        throw new Error(body.error||'Thao tác thất bại.');
      }
      if(confirmedActor.current!==actor)throw new Error('Phiên đăng nhập đã thay đổi; hãy tải lại để xác nhận thao tác.');
      if('action' in payload&&isLifecycleAction(payload.action)&&!matchesLifecycleReceipt(body,{...payload,actorId:actor}))
        throw new Error('Mã xác nhận thao tác không khớp với bài giao. Hãy làm mới danh sách và mở lại sổ điểm.');
      await after?.(body);
    }catch(e){
      // Do not leave an old answer key or gradebook open after a failed
      // authoritative read. This never discards attempts, local drafts or receipts.
      if('action' in payload){
        if(payload.action==='review')setReview(null);
        if(payload.action==='history')setHistory(null);
        if(payload.action==='gradebook'||isLifecycleAction(payload.action))setGradebook(null);
      }
      setError(e instanceof DOMException&&e.name==='TimeoutError'?('action' in payload&&isLifecycleAction(payload.action)?'Chưa xác nhận được thao tác. Hãy làm mới danh sách và mở lại sổ điểm trước khi thử lại.':'Chưa nhận được xác nhận từ máy chủ. Hãy giữ bản nháp và thử lại cùng yêu cầu.'):e instanceof Error?e.message:'Không kết nối được máy chủ.');
    }
    finally{busyRef.current=false;setBusy(false);}
  }
  function createClass(){
    if(!data||busyRef.current||refreshPending.current||classStorageBlocked)return;
    const actorId=data.actorId,key=classCreationKey(actorId);
    let intent:ClassCreationIntent,raw:string;
    try{
      const saved=sessionStorage.getItem(key);
      if(saved!==null){
        const parsed=readClassCreationIntent(saved,actorId);
        if(!parsed||!classPending||JSON.stringify(parsed)!==JSON.stringify(classPending)){setClassStorageBlocked(true);return;}
        intent=parsed;raw=saved;
      }else{
        if(classPending){setClassStorageBlocked(true);return;}
        raw=JSON.stringify({actorId,requestId:crypto.randomUUID(),name:name.trim()});
        const parsed=readClassCreationIntent(raw,actorId);
        if(!parsed){setError('Tên lớp không hợp lệ.');return;}
        sessionStorage.setItem(key,raw);
        if(sessionStorage.getItem(key)!==raw){setClassStorageBlocked(true);return;}
        intent=parsed;setClassPending(intent);setName(intent.name);
      }
    }catch{setClassStorageBlocked(true);return;}
    void action({action:'create_class',name:intent.name,requestId:intent.requestId},async body=>{
      if(!await matchesClassCreationReceipt(body,intent))throw new Error('Mã xác nhận tạo lớp không khớp. Hãy kiểm tra lại cùng yêu cầu.');
      // Verify the actual class in the current actor-bound workspace before
      // clearing the intent. A lost read can be retried with the same ID.
      const current=await refresh();
      if(!current||current.actorId!==intent.actorId||!current.classes.some((c:ClassRow)=>c.id===body.id&&c.name===intent.name))
        throw new Error('Chưa xác minh được lớp vừa tạo. Hãy kiểm tra lại cùng yêu cầu.');
      try{
        if(sessionStorage.getItem(key)!==raw)throw new Error();
        sessionStorage.removeItem(key);setClassPending(null);
      }catch{setClassStorageBlocked(true);throw new Error('Lớp đã được xác nhận nhưng chưa thể xóa yêu cầu chờ cục bộ.');}
      chooseManagedClass(body.id);setName('');navigateManager('members');setNotice('Đã tạo lớp.');
    });
  }
  function discardClassCreationIntent(){
    if(!data||busyRef.current||refreshPending.current||!window.confirm('Bỏ yêu cầu tạo lớp đang chờ trên thẻ này? Nếu lớp đã được tạo, thao tác này không xóa lớp. Hãy kiểm tra danh sách trước khi tạo lại.'))return;
    try{sessionStorage.removeItem(classCreationKey(data.actorId));setClassPending(null);setClassStorageBlocked(false);setName('');}
    catch{setClassStorageBlocked(true);}
  }
  function assignPaper(){
    if(!data||busyRef.current||refreshPending.current||assignStorageBlocked)return;
    const actorId=data.actorId,key=assignmentIntentKey(actorId);
    let intent:AssignmentIntent,raw:string;
    try{
      const saved=sessionStorage.getItem(key);
      if(saved!==null){
        const parsed=readAssignmentIntent(saved,actorId);
        if(!parsed||!assignPending||JSON.stringify(parsed)!==JSON.stringify(assignPending)){
          setAssignStorageBlocked(true);return;
        }
        intent=parsed;raw=saved;
      }else{
        if(assignPending){setAssignStorageBlocked(true);return;}
        const source=data.exams.find(e=>e.id===examId);
        const sourceRevision=source?.editRevision;
        if(!source||source.eligibility?.ok===false){setError(source?.eligibility?.ok===false?classroomAssignmentErrors[source.eligibility.code]:'Chọn đề trước khi giao.');return;}
        const duration=durationOverride===''?undefined:Number(durationOverride);
        if(!validClassroomDuration(duration??source.durationMinutes)){setError('Nhập thời lượng bài từ 1 đến 300 phút.');return;}
        if(!data.members.some(m=>m.class_id===selected)){setError('Lớp chưa có học sinh đang hoạt động. Hãy thêm học sinh trước khi giao đề.');return;}
        const rosterRevision=data.classes.find(c=>c.id===selected)?.rosterRevision;
        if(!validAssignmentRevision(sourceRevision)||!validAssignmentRevision(rosterRevision)){
          setError('Chưa xác nhận được phiên bản đề và danh sách lớp. Hãy tải lại và kiểm tra trước khi giao.');return;
        }
        const fresh={actorId,requestId:crypto.randomUUID(),classId:selected,examId,sourceRevision,rosterRevision,attemptLimit:limit==='unlimited'?null:Number(limit),...duration!==undefined?{durationMinutes:duration}:{},opensAt:fromLocalDateTime(opens),closesAt:fromLocalDateTime(closes)};
        raw=JSON.stringify(fresh);
        const parsed=readAssignmentIntent(raw,actorId);
        if(!parsed){setError('Kiểm tra đề, lớp và thời gian giao bài.');return;}
        sessionStorage.setItem(key,raw);intent=parsed;setAssignPending(intent);
      }
    }catch{setAssignStorageBlocked(true);return;}
    const clear=()=>{
      try{
        if(sessionStorage.getItem(key)!==raw){setAssignStorageBlocked(true);return;}
        sessionStorage.removeItem(key);setAssignPending(null);
      }catch{setAssignStorageBlocked(true);}
    };
    const {actorId:expectedActorId,...payload}=intent;
    void action({action:'assign',...payload,expectedActorId,...intent.sourceRevision===undefined?{recoverOnly:true}:{}},async body=>{
      if(!await matchesAssignmentReceipt(body,intent))throw new Error('Mã xác nhận giao đề không khớp với yêu cầu. Hãy kiểm tra lại cùng yêu cầu.');
      clear();await refresh();setNotice('Đã giao đề và lưu phiên bản cố định.');
    },body=>{if(definiteAssignmentRefusal(body.code))clear();});
  }
  function discardAssignmentIntent(){
    if(!data||busyRef.current||refreshPending.current||!window.confirm('Bỏ yêu cầu chờ trên thẻ này? Nếu máy chủ đã giao bài, thao tác này không hủy bài đó. Hãy kiểm tra danh sách trước khi giao lại.'))return;
    try{sessionStorage.removeItem(assignmentIntentKey(data.actorId));setAssignPending(null);setAssignStorageBlocked(false);}
    catch{setAssignStorageBlocked(true);}
  }
  function writeDraft(next:Answers,pending=false,allowUnsaved=false){
    const current=draft.current;
    if(!current||current.blocked||!attempt)return false;
    try{
      const result=writeClassroomDraft(localStorage,current.key,current.raw,{version:attempt.version,answers:next,pending});
      if(result.kind==='conflict'){
        current.blocked=true;setProtectedDraft(true);return false;
      }
      current.raw=result.raw;current.unsaved=false;setDraftFailed(false);return true;
    }catch{
      current.unsaved=true;setDraftFailed(true);
      // A full storage quota must not prevent a valid in-memory submission.
      // Still refuse if we cannot establish that the previous draft is intact.
      if(allowUnsaved)try{
        if(localStorage.getItem(current.key)===current.raw)return true;
        current.blocked=true;setProtectedDraft(true);
      }catch{}
      return false;
    }
  }
  function changed(qid:number,value:StudentAnswerValue|undefined){
    if(!attempt||!data||busyRef.current||refreshPending.current||draft.current?.blocked||draft.current?.pending||identityChanged||secondsRemaining(attempt)===0||activeCancelled||activeExpired||activeRevoked)return;
    const next=withAnswer(latestAnswers.current,qid,value);replaceAnswers(next);
    writeDraft(next);
  }
  function changedTrueFalse(qid:number,key:'a'|'b'|'c'|'d',value:boolean){
    changed(qid,mergeTrueFalseAnswer(latestAnswers.current[qid],key,value));
  }
  function openRoom(assignmentId:string){
    void import('@/components/ClassroomExamRoom').catch(()=>{});
    if(busyRef.current||refreshPending.current||identityChanged||!data?.assigned.some(a=>a.id===assignmentId))return;
    setError('');setNotice('');setReview(null);setResult(null);setDuplicateReceipt(null);
    roomLocation(assignmentId);
  }
  function leaveRoom(){
    if(busyRef.current||!confirmLeaveDraft())return;
    setAttempt(null);draft.current=null;replaceAnswers({});setError('');roomLocation(null);
    void refresh().catch(e=>setError(e.message));
  }
  function begin(assignmentId:string,retakeFrom?:string){
    if(refreshPending.current||busyRef.current||!data)return;
    if(identityChanged){setError('Hãy dùng lại tài khoản của lượt thi cũ trước khi mở bài khác.');return;}
    if(draft.current&&(draft.current.assignmentId!==assignmentId||retakeFrom)&&!confirmLeaveDraft())return;
    const selectedAssignment=data.assigned.find(a=>a.id===assignmentId);
    if(!selectedAssignment||!validAssignmentRevision(selectedAssignment.version)){setError('Chưa xác nhận được phiên bản bài giao. Hãy tải lại danh sách.');return;}
    if(draft.current?.assignmentId===assignmentId&&attempt?.version!==selectedAssignment.version){setError('Phiên bản bài giao không khớp với lượt đang làm. Bản nháp vẫn được giữ.');return;}
    const expected={actorId:data.actorId,assignmentId,version:selectedAssignment.version,attemptId:selectedAssignment.attempt_id,retakeFrom};
    void action({action:'start',assignmentId,...retakeFrom?{retakeFrom}:{}},body=>{
      if(!matchesClassroomStart(body.attempt,expected))throw new Error('Mã xác nhận mở bài không khớp với bài giao. Bản nháp vẫn được giữ.');
      setReview(null);setResult(null);setDuplicateReceipt(null);
      const current:Attempt=body.attempt;serverClock.sync(current.serverNow);setRemaining(secondsRemaining(current));setAttempt(current);
      if(attempt?.id===current.id)return; // retain unsaved in-memory answers or blocked draft
      setDraftFailed(false);setProtectedDraft(false);setPendingSubmission(false);
      const actor=data!.actorId,key=draftKey(actor,current.id);
      const active={actor,key,assignmentId,raw:null as string|null,blocked:false,pending:false,unsaved:false};
      draft.current=active;
      try{
        active.raw=localStorage.getItem(key);
        const saved=inspectClassroomDraft(active.raw,current.version,current.questions);
        if(saved.kind==='protected'){active.blocked=true;setProtectedDraft(true);replaceAnswers({});return;}
        replaceAnswers(saved.kind==='resume'?saved.answers:{});
        active.pending=saved.kind==='resume'&&saved.pending;
        setPendingSubmission(active.pending);
      }catch{active.blocked=true;setProtectedDraft(true);replaceAnswers({});setDraftFailed(true);}
    });
  }
  function submit(){
    const current=draft.current;
    if(!attempt||!data||!current||current.blocked||busyRef.current||refreshPending.current||identityChanged)return;
    // A previously sent sheet may already have an official grade. Even after
    // expiry/cancellation, retry ONLY that frozen pending sheet. The server
    // returns an existing receipt before checking eligibility for a new grade.
    if(!current.pending&&(secondsRemaining(attempt)===0||attempt.submitted||activeCancelled||activeExpired||activeRevoked))return;
    // Persist the pending state before requesting a grade. An unconfirmed
    // response may already have committed; retry the same immutable answers.
    const sheet=latestAnswers.current;
    if(!current.pending&&classroomSheetTooLarge(sheet))return;
    if(!writeDraft(sheet,true,true))return;
    current.pending=true;setPendingSubmission(true);
    void action({action:'submit',attemptId:attempt.id,answers:sheet},async body=>{
      if(!matchesClassroomSubmission(body,{actorId:current.actor,assignmentId:current.assignmentId,version:attempt.version,attemptId:attempt.id}))throw new Error('Mã xác nhận nộp bài không khớp với lượt thi. Bản nháp vẫn được giữ; hãy thử lại.');
      setResult(body.result);setAttempt(null);roomLocation(null);
      if(body.alreadySubmitted===false){
        try{if(!removeClassroomDraft(localStorage,current.key,current.raw))setNotice('Đã nộp bài; bản nháp khác đã được giữ lại.');}catch{}
      }else{
        setDuplicateReceipt({actorId:current.actor,attemptId:attempt.id,version:attempt.version,answers:{...sheet}});
      }
      draft.current=null;
      await refresh();
    },body=>{
      // These explicit server decisions occur only when no grade was stored.
      // A later approved extension may allow answering again. Unknown failures
      // remain frozen so retry never modifies an already accepted submission.
      if(['ASSIGNMENT_EXPIRED','ASSIGNMENT_CANCELLED','ASSIGNMENT_REVOKED','INVALID_ASSIGNMENT_ANSWERS'].includes(body.code)){
        current.pending=false;setPendingSubmission(false);writeDraft(sheet,false);
      }
    });
  }
  function openHistory(assignmentId:string,studentId:string,before?:number){
    if(!data)return;
    const actorId=data.actorId;
    void action({action:'history',assignmentId,studentId,...before===undefined?{}:{before}},body=>{
      if(body.actorId!==actorId||body.assignmentId!==assignmentId||body.studentId!==studentId||!Array.isArray(body.rows)||body.rows.length>20||
        !body.rows.every((r:HistoryRow)=>r&&typeof r.id==='string'&&Number.isInteger(r.attempt_no)&&r.attempt_no>=1&&typeof r.started_at==='string'&&
          (r.submitted_at===null||typeof r.submitted_at==='string')&&((r.score===null&&r.total_score===null)||(Number.isFinite(r.score)&&Number.isFinite(r.total_score))))||
        !(body.nextBefore===null||Number.isInteger(body.nextBefore)&&body.nextBefore>=1))throw new Error('Lịch sử nhận được không khớp.');
      setHistory({actorId,assignmentId,studentId,rows:body.rows,nextBefore:body.nextBefore});
    });
  }
  function renderHistory(assignmentId:string,studentId:string){
    if(!data||!history||history.actorId!==data.actorId||history.assignmentId!==assignmentId||history.studentId!==studentId)return null;
    return <div className="rounded-lg border p-2 space-y-2">
      <div className="flex justify-between"><h4 className="font-semibold">Lịch sử lượt làm</h4><button type="button" className="underline" onClick={()=>setHistory(null)}>Đóng lịch sử</button></div>
      {!history.rows.length&&<p>Chưa có lượt làm.</p>}
      <ul className="divide-y text-sm">{history.rows.map(row=><li key={row.id} className="py-2"><span className="font-semibold">Lượt {row.attempt_no}</span> · {display(row.started_at)} · {row.submitted_at?(row.score===null?'Đã nộp (điểm ẩn)':row.score+'/'+row.total_score+' điểm'):'Chưa nộp'}</li>)}</ul>
      <div className="flex gap-2"><button type="button" disabled={busy} className="rounded border px-2 py-1" onClick={()=>openHistory(assignmentId,studentId)}>Mới nhất</button>{history.nextBefore!==null&&<button type="button" disabled={busy} className="rounded border px-2 py-1" onClick={()=>openHistory(assignmentId,studentId,history.nextBefore!)}>Các lượt trước</button>}</div>
    </div>;
  }
  function exportDraft(attemptId:string,version:string,savedAnswers:Answers){
    if(refreshPending.current||!data||confirmedActor.current!==data.actorId)return;
    downloadText(JSON.stringify({attemptId,version,answers:savedAnswers},null,2),'application/json','zenox-draft-'+attemptId+'.json');
  }
  function downloadText(content:string,type:string,name:string){
    const url=URL.createObjectURL(new Blob([content],{type}));
    const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function openReview(assignment:Assignment){
    if(!data)return;
    const actorId=data.actorId;
    void action({action:'review',assignmentId:assignment.id},body=>{
      if(!matchesClassroomReview(body.review,{actorId,assignmentId:assignment.id,version:assignment.version}))throw new Error('Đáp án nhận được không khớp với bài giao. Hãy thử lại.');
      setReview({actorId,paper:body.review});
    });
  }
  // Lifecycle changes are authoritative only after a current bound re-read.
  // Never synthesize row status from a timestamp in a mutation response.
  async function reloadGradebookAfterMutation(assignmentId:string){
    const actorId=confirmedActor.current;
    if(!actorId)throw new Error('Phiên đăng nhập đã thay đổi. Hãy mở lại sổ điểm.');
    const {response,data:body}=await examRequestJson(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'gradebook',assignmentId,expectedActorId:actorId})});
    if(response.status===401||['ATTEMPT_IDENTITY_CHANGED','AUTH_SESSION_INVALID'].includes(body?.code))invalidateWorkspace();
    if(confirmedActor.current!==actorId||!response.ok||!matchesClassroomGradebook(body,{actorId,assignmentId}))throw new Error('Đã nhận xác nhận thao tác nhưng chưa xác minh được sổ điểm. Hãy mở lại sổ điểm.');
    setGradebook({id:assignmentId,rows:body.rows});
  }
  function openGradebook(assignment:Assignment){
    if(!data)return;
    const actorId=data.actorId;
    void action({action:'gradebook',assignmentId:assignment.id},body=>{
      if(!matchesClassroomGradebook(body,{actorId,assignmentId:assignment.id}))throw new Error('Sổ điểm nhận được không khớp với bài giao. Hãy thử lại.');
      setGradebook({id:assignment.id,rows:body.rows});
    });
  }
  function exportGradebook(assignment:Assignment){
    if(!data)return;
    if(!validAssignmentRevision(assignment.version)){setError('Chưa xác nhận được phiên bản đề đã giao. Hãy tải lại danh sách.');return;}
    const actorId=data.actorId;
    void action({action:'gradebook',assignmentId:assignment.id},body=>{
      if(!matchesClassroomGradebook(body,{actorId,assignmentId:assignment.id}))throw new Error('Sổ điểm nhận được không khớp với bài giao. Hãy thử lại.');
      const rows:GradeRow[]=body.rows;setGradebook({id:assignment.id,rows});
      const csv=classroomGradeCsv({...assignment,version:assignment.version!},rows);
      const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
      const link=document.createElement('a');link.href=url;link.download='Zenox-so-diem-'+assignment.id+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setNotice('Đã tải sổ điểm theo danh sách được giao.');
    });
  }
  function download(){
    if(attempt&&data&&!identityChanged)exportDraft(attempt.id,attempt.version,latestAnswers.current);
  }
  function hasSaved(attemptId:string){
    try{return Boolean(data&&localStorage.getItem(draftKey(data.actorId,attemptId))!==null);}catch{return false;}
  }
  function downloadSaved(attemptId:string){
    if(!data||refreshPending.current||confirmedActor.current!==data.actorId||identityChanged&&attempt?.id===attemptId)return;
    try{
      const key=draft.current&&attempt?.id===attemptId?draft.current.key:draftKey(data.actorId,attemptId);
      const raw=localStorage.getItem(key);
      if(raw===null){setError('Chưa tìm thấy bản nháp đã lưu cho lượt thi này trên thiết bị.');return;}
      const saved=parseClassroomDraft(raw);
      if(saved)exportDraft(attemptId,saved.version,saved.answers);
      else downloadText(raw,'text/plain;charset=utf-8','zenox-draft-'+attemptId+'-goc.txt');
    }catch{setError('Không đọc được bản nháp trên thiết bị.');}
  }
  if(attempt&&roomId){
    if(!data||identityChanged||data.role!=='student')return <div className="zx-class-room">
      <main className="zx-room-preflight"><h1 className="text-xl font-bold">Chưa xác nhận được tài khoản của lượt thi</h1>
      <p role="alert">{error||'Hãy đăng nhập đúng tài khoản để tiếp tục. Bản nháp vẫn được giữ trên thiết bị.'}</p>
      <button disabled={busy} className={button} onClick={refreshFromUi}>Tải lại dữ liệu</button>
      <button disabled={busy} className="rounded-xl border px-4 py-2" onClick={leaveRoom}>Về danh sách</button></main></div>;
    return <ClassroomExamRoom key={attempt.id} viewKey={'zenox:classroom-view:'+data.actorId+':'+attempt.id} onAnswer={changed} onTrueFalse={changedTrueFalse} readOnly={protectedDraft||identityChanged||pendingSubmission||busy||remaining===0||activeCancelled||activeExpired||activeRevoked} title={roomAssignment?.title||'Bài giao Classroom'} classTitle={roomAssignment?.class_name||'Lớp học'}
      remaining={remaining} questions={attempt.questions} answers={answers} busy={busy} onLeave={leaveRoom}
      notices={<>
        {error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-rose-900">{error}</p>}
        {notice&&<p role="status" className="rounded-xl bg-emerald-50 p-3">{notice}</p>}
                  <p className="text-xs text-slate-600">Hạn nộp: {display(attempt.deadline)}</p>
          {activeCancelled&&<p role="status" className="text-sm text-rose-800">Bài giao đã hủy. Bạn vẫn có thể tải bản nháp.</p>}
          {activeRevoked&&<p role="status" className="text-sm text-rose-800">Bài giao của bạn đã được thu hồi. Bạn vẫn có thể tải bản nháp.</p>}
          {activeExpired&&<p role="status" className="text-sm text-rose-800">Lượt thi đã hết hạn. Bạn vẫn có thể tải bản nháp.</p>}
          {protectedDraft&&<p role="alert" className="text-sm text-amber-900">Bản nháp đã lưu bị lỗi, khác phiên bản hoặc đã thay đổi ở thẻ khác. Không ghi đè hoặc nộp bài từ thẻ này; hãy tải bản nháp.</p>}
          {identityChanged&&<p role="alert" className="text-sm text-rose-800">Phiên đăng nhập đã thay đổi. Hãy dùng lại đúng tài khoản để tiếp tục.</p>}
          {pendingSubmission&&<p role="status" className="text-sm text-amber-900">Chưa xác nhận kết quả nộp bài; câu trả lời được giữ nguyên để thử lại, kể cả khi đã hết giờ. Máy chủ sẽ xác nhận kết quả chính thức nếu bài đã được lưu.</p>}
          {draftFailed&&<p role="alert" className="text-sm text-amber-800">Không lưu được bản nháp trên thiết bị. Hãy tải bản nháp.</p>}
          {!pendingSubmission&&classroomSheetTooLarge(answers)&&<p role="alert" className="text-sm text-amber-900">Bài giao có câu trả lời vượt giới hạn {CLASSROOM_MAX_ANSWER_TEXT.toLocaleString('vi-VN')} ký tự hoặc số lượng đáp án. Nội dung vẫn được giữ; hãy rút gọn hoặc bỏ chọn trước khi nộp.</p>}

      </>} submitAction={<button disabled={busy||protectedDraft||identityChanged||(!pendingSubmission&&(remaining===0||attempt.submitted||activeCancelled||activeExpired||activeRevoked||classroomSheetTooLarge(answers)))} className={button} onClick={submit}>{pendingSubmission?'Thử nộp lại bài giao':'Nộp bài giao'}</button>} actions={<>
{activeAssignment?.status==='in_progress'&&activeAssignment.attempt_deadline!==attempt.deadline&&<button disabled={busy} className="rounded-xl border px-4 py-2 text-sm" onClick={()=>begin(activeAssignment.id)}>Đồng bộ thời gian lượt thi</button>}
            {(!protectedDraft||Object.keys(answers).length>0)&&<button disabled={busy} className="rounded-xl border px-4 py-2 text-sm" onClick={download}>Tải bản nháp</button>}
            {protectedDraft&&<button className="rounded-xl border px-4 py-2 text-sm" onClick={()=>downloadSaved(attempt.id)}>Tải bản nháp gốc đã lưu</button>}

          </>}/>;
  }
  if(roomId&&!attempt){
    return <div className="zx-class-room">
      <main className="zx-room-preflight">
        <button type="button" className="zx-room-back" disabled={busy} onClick={leaveRoom}>← Về danh sách</button>
        {roomAssignment&&data?.role==='student'&&roomEligible?<>
          <div className="zx-room-preflight-title"><BookOpen size={28} aria-hidden="true"/><p className="text-sm font-semibold text-indigo-700">{roomAssignment.class_name} · {classroomAssignmentKindLabel(roomAssignment.attempt_limit)}</p><h1>{roomAssignment.title}</h1></div>
          <dl className="zx-room-preflight-stats"><div><dt>Thời lượng</dt><dd>{roomAssignment.duration_minutes} phút</dd></div><div><dt>Số lượt đã dùng</dt><dd>{roomAssignment.attempt_no??0}/{roomAssignment.attempt_limit===null?'Không giới hạn':roomAssignment.attempt_limit??1}</dd></div><div><dt>Hạn nộp</dt><dd>{display(roomAssignment.closes_at)}</dd></div></dl>
          <div className="rounded-xl bg-blue-50 p-4 text-sm text-slate-800 space-y-2"><strong>Trước khi làm bài</strong><ul className="list-disc pl-5 space-y-1">{roomAssignment.attempt_limit===null&&<li>Đây là bài ôn tập: bạn có thể làm lại không giới hạn trong thời gian bài mở, mỗi lượt được lưu riêng.</li>}<li>Thời gian chạy từ khi máy chủ xác nhận bắt đầu lượt. Lượt đang làm tiếp tục dùng hạn cũ.</li><li>Bài giao Classroom không bật giám sát chuyển tab. Bản nháp được giữ trên thiết bị nếu trình duyệt cho phép.</li><li>ZenoxExam ghi IP lúc bắt đầu và nộp bài. Hãy chờ xác nhận nộp bài trước khi đóng trang.</li></ul></div>
          {error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-rose-900">{error}</p>}
          <button className={button+' w-full'} disabled={busy} onClick={()=>begin(roomAssignment.id,roomAssignment.status==='in_progress'||roomAssignment.status==='available'?undefined:roomAssignment.attempt_id??undefined)}>{roomAssignment.status==='in_progress'?'Tiếp tục làm bài':roomAssignment.status==='submitted'?'Làm lại bài giao':'Bắt đầu làm bài'}</button>
          {roomAssignment.attempt_id&&<button type="button" className="rounded-xl border px-4 py-2" disabled={busy} onClick={()=>downloadSaved(roomAssignment.attempt_id!)}>Tải bản nháp đã lưu</button>}
        </>:<><p role="status">{refreshing?'Đang xác nhận quyền làm bài…':error||'Bài giao không còn khả dụng. Hãy quay lại danh sách.'}</p>{!refreshing&&<button disabled={busy} className={button} onClick={refreshFromUi}>Thử lại</button>}</>}
      </main>
    </div>;
  }
  const dashboard=data?classroomDashboard(selected,data):null;
  const sourceExam=data?.exams.find(e=>e.id===examId);
  const durationValid=validClassroomDuration(durationOverride===''?sourceExam?.durationMinutes:Number(durationOverride));
  const rosterCount=data?.members.filter(m=>m.class_id===selected).length??0;
  const scheduleValid=Boolean(opens&&closes&&Date.parse(closes)>Date.parse(opens));
  const assignmentCanSubmit=Boolean(sourceExam?.eligibility?.ok&&validAssignmentRevision(sourceExam.editRevision)&&rosterCount&&durationValid&&scheduleValid);
  const assignmentStatus=(a:Assignment)=>a.cancelled_at?'cancelled':Date.parse(a.opens_at)>serverClock.now()?'upcoming':Date.parse(a.closes_at)<=serverClock.now()?'closed':'open';
  const ownedAssignments=data?classroomAssignments(selected,data.owned):[];
  const visibleAssignments=ownedAssignments.filter(a=>(teacherKind==='all'||classroomAssignmentKind(a.attempt_limit)===teacherKind)&&(assignmentFilter==='all'||assignmentStatus(a)===assignmentFilter)&&matchesClassroomText(assignmentQuery,a.title));
  const members=data?.members.filter(m=>m.class_id===selected)??[];
  const filteredMembers=members.filter(m=>matchesClassroomText(memberQuery,m.full_name,m.phone));
  const classAssigned=ownedAssignments.reduce((total,a)=>total+(a.assigned_count??0),0);
  const classSubmitted=ownedAssignments.reduce((total,a)=>total+(a.submitted_count??0),0);
  const gradeSummary=gradebook?classroomGradeSummary(gradebook.rows):null;
  const visibleGradeRows=gradebook?classroomVisibleGrades(gradebook.rows,gradeQuery,gradeFilter,gradeSort):[];
  const setWindow=(hours:number)=>{const now=serverClock.now();setOpens(toLocalDateTime(new Date(now-60000).toISOString()));setCloses(toLocalDateTime(new Date(now+hours*3600000).toISOString()));};
  const studentClasses=data?classroomOptions(data.myMemberships,data.assigned):[];
  const scopedStudentAssignments=data?classroomAssignments(studentClasses.some(c=>c.id===studentClass)?studentClass:'',data.assigned):[];
  const studentAssignments=scopedStudentAssignments.filter(a=>studentKind==='all'||classroomAssignmentKind(a.attempt_limit)===studentKind);
  const studentGroups=(['todo','upcoming','done','closed'] as const).map(key=>({key,label:{todo:'Có thể làm',upcoming:'Sắp mở',done:'Đã nộp',closed:'Không còn mở'}[key],items:studentAssignments.filter(a=>studentAssignmentGroup(a)===key)}));
  const jump=(id:string)=>document.getElementById(id)?.scrollIntoView({block:'start',behavior:'smooth'});
    return <div className="zenox-workspace min-w-0 min-h-screen pb-24">
    
    <main className="zx-classroom mx-auto max-w-7xl space-y-5 px-3 sm:px-6 py-5 sm:py-8">
      <header className="zx-page-heading zx-class-welcome flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-900">{data?.role==='teacher'?'Lớp học của tôi':data?.role==='student'?'Không gian học tập':'Classroom'}</h1><p className="mt-1 text-sm text-slate-500">{data?.role==='teacher'?'Quản lý lớp, thành viên và bài tập':data?.role==='student'?'Ôn tập và đề thi của các lớp bạn tham gia':'Không gian lớp học trực tuyến'}</p></div>{data?.role==='student'&&<button type="button" disabled={busy} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold" onClick={refreshFromUi}>Làm mới danh sách</button>}</header>
      {data&&!identityChanged&&<GuideNotice topic={data.role==='teacher'?'classroomTeacher':data.role==='student'?'classroomStudent':'account'}/>}
        {error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 break-words">{error}</div>}
      {notice&&<div role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      {refreshing&&data&&<p role="status" className="text-sm text-slate-600">Đang xác nhận lại dữ liệu lớp…</p>}
      {!data?refreshing?<section className={panel+' zx-class-loading'} role="status"><p className="text-sm font-semibold text-slate-600">Đang tải lớp học…</p><div aria-hidden="true" className="zx-load-grid"><div/><div/><div/><div/></div><div aria-hidden="true" className="zx-load-block"/></section>:<section className={panel}>{attempt&&<p role="status">Bản nháp đang được giữ trên thiết bị. Đăng nhập lại đúng tài khoản để tiếp tục hoặc tải bản nháp.</p>}<button disabled={busy} className={button} onClick={()=>refresh().catch(e=>setError(e.message))}>Tải lại dữ liệu</button></section>:<>
        {identityChanged&&<section className={panel}><p role="alert">Phiên đăng nhập đã thay đổi. Bản nháp cũ vẫn được giữ; hãy đăng nhập đúng tài khoản và tải lại dữ liệu để tiếp tục.</p></section>}
        {result&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 font-bold">{result.score===null?'Đã nộp bài. Điểm chưa được công bố.':'Đã nộp bài: '+result.score+'/'+result.totalScore+' điểm'}</p>}
        {duplicateReceipt&&duplicateReceipt.actorId===data.actorId&&<section role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 space-y-2">
          <p>Lượt thi đã có kết quả trước đó. Kết quả chính thức được giữ nguyên; câu trả lời hiện tại chưa được xác nhận là bài đã chấm.</p>
          <div className="flex flex-wrap gap-2">
            <button disabled={busy} className="rounded-lg border px-3 py-2 font-semibold" onClick={()=>exportDraft(duplicateReceipt.attemptId,duplicateReceipt.version,duplicateReceipt.answers)}>Tải câu trả lời hiện tại</button>
            {hasSaved(duplicateReceipt.attemptId)&&<button disabled={busy} className="rounded-lg border px-3 py-2 font-semibold" onClick={()=>downloadSaved(duplicateReceipt.attemptId)}>Tải bản nháp đã giữ</button>}
          </div>
        </section>}
        {review&&review.actorId===data.actorId&&<section ref={reviewSection} className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-lg">Đáp án bài giao đã nộp</h2>
            <button className="rounded-lg border px-3 py-2 text-sm" onClick={()=>setReview(null)}>Đóng đáp án</button>
          </div>
          <p className="font-semibold break-words">{review.paper.title}</p>
          <p className="text-sm text-slate-600">Điểm đã ghi nhận: {review.paper.score}/{review.paper.totalScore} · Nộp lúc {display(review.paper.submittedAt)}</p>
          {review.paper.questions.map((q,i)=>{
            const answer=review.paper.answers[q.id];
            const credit=evaluateQuestion(q,answer);
            return <div key={q.id} className="space-y-1">
              <p className="text-xs font-semibold text-slate-700">Điểm câu: {formatQuestionPoints(credit.earnedScore)} / {formatQuestionPoints(credit.maxScore)} · {credit.status==='correct'?'Đúng':credit.status==='unanswered'?'Chưa làm':credit.earnedScore>0?'Đúng một phần':'Sai'}</p>
              <QuestionCard question={q} displayNumber={i+1}
                selectedOption={(!q.type||q.type==='multiple_choice')&&typeof answer==='string'?answer.trim().toUpperCase():answer}
                readOnly showAnswer/>
            </div>;
          })}
        </section>}
        {data.role===null?<section className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 shadow-sm space-y-5">
          <div><p className="text-sm font-semibold text-indigo-600">Thiết lập tài khoản</p><h2 className="mt-1 text-2xl font-bold text-slate-900">Bạn tham gia với vai trò nào?</h2><p className="mt-2 text-sm text-slate-600">Vai trò được lưu cố định theo tài khoản. Hãy chọn đúng trước khi tiếp tục.</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {([{role:'teacher',title:'Giáo viên',description:'Tạo lớp, duyệt thành viên, giao bài và quản lý kết quả.'},{role:'student',title:'Học sinh',description:'Tham gia lớp bằng mã, nhận bài và theo dõi kết quả học tập.'}] as const).map(item=><button type="button" aria-label={item.title} aria-pressed={roleChoice===item.role} disabled={busy} key={item.role} onClick={()=>setRoleChoice(item.role)} className={'min-h-[120px] rounded-2xl border-2 p-5 text-left transition '+(roleChoice===item.role?'border-indigo-600 bg-indigo-50':'border-slate-200 hover:border-indigo-300')}><span className="block text-lg font-bold">{item.title}</span><span className="mt-2 block text-sm text-slate-600">{item.description}</span></button>)}
          </div>
          <button disabled={busy||!roleChoice} className={button+' w-full sm:w-auto'} onClick={()=>{if(roleChoice)void action({action:'set_role',role:roleChoice},async()=>{await refresh();window.dispatchEvent(new Event('zenox:classroom-role-changed'));setRoleChoice(null);setNotice('Đã xác nhận vai trò Classroom.');});}}>Xác nhận vai trò</button>
        </section>:null}
        {data.role==='student'&&<>
        <section className={panel+' scroll-mt-24'} id="classroom-assigned">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-xl">Bài được giao cho tôi</h2><p className="text-sm text-slate-500">Ôn tập lại bao nhiêu lần tùy thích khi bài còn mở. Đề thi có số lượt do giáo viên quy định.</p><p className="text-xs text-slate-500">ZenoxExam ghi IP khi bắt đầu và nộp bài để kiểm tra lạm dụng. Chỉ quản trị viên và chủ hệ thống xem được trong 30 ngày.</p><button type="button" className="mt-2 text-sm font-semibold text-indigo-700 underline underline-offset-2" onClick={()=>jump('classroom-join')}>Tham gia lớp</button></div><div className="zx-student-summary"><div><span>Có thể làm</span><strong>{studentGroups[0].items.length}</strong></div><div><span>Đã từng nộp</span><strong>{studentAssignments.filter(a=>a.submitted_at).length}</strong></div></div></div>
          {studentClasses.length>0&&<label className="zx-student-class-filter block text-sm font-semibold">Lọc theo lớp<select aria-label="Lọc bài theo lớp" className={field} value={studentClasses.some(c=>c.id===studentClass)?studentClass:''} onChange={e=>setStudentClass(e.target.value)}><option value="">Tất cả lớp</option>{studentClasses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          {!studentAssignments.length&&<div className="zx-learning-empty"><BookOpen size={28} aria-hidden="true"/><div><p className="font-semibold">Chưa có bài được giao.</p><p className="text-sm text-slate-500">{studentClasses.length?'Bài mới của giáo viên sẽ xuất hiện tại đây.':'Tham gia lớp học để nhận bài từ giáo viên.'}</p></div>{!studentClasses.length&&<button type="button" className={button} onClick={()=>jump('classroom-join')}>Nhập mã lớp</button>}</div>}
          <div className="zx-student-filters" role="group" aria-label="Loại bài học">{([{key:'all',label:'Tất cả bài'},{key:'practice',label:'Ôn tập'},{key:'exam',label:'Đề thi'}] as const).map(item=><button key={item.key} type="button" aria-pressed={studentKind===item.key} onClick={()=>{setStudentKind(item.key);setStudentFilter('all');}}>{item.label} <span>{scopedStudentAssignments.filter(a=>item.key==='all'||classroomAssignmentKind(a.attempt_limit)===item.key).length}</span></button>)}</div>
          <div className="zx-student-filters" aria-label="Trạng thái bài giao">{([{key:'all',label:'Tất cả',count:studentAssignments.length},...studentGroups.map(g=>({key:g.key,label:g.label,count:g.items.length}))] as const).map(g=><button key={g.key} type="button" aria-pressed={studentFilter===g.key} onClick={()=>setStudentFilter(g.key as StudentAssignmentGroup|'all')}>{g.label} <span>{g.count}</span></button>)}</div>
          {studentAssignments.length>0&&!studentGroups.some(g=>(studentFilter==='all'||studentFilter===g.key)&&g.items.length>0)&&<p className="text-sm text-slate-500">Không có bài giao ở trạng thái này.</p>}
          {studentGroups.filter(g=>(studentFilter==='all'||studentFilter===g.key)&&g.items.length>0).map(g=><section key={g.key} className="zx-student-group"><h3 className="text-base font-bold">{g.label} <span className="text-xs font-medium text-slate-500">· {g.items.length} bài</span></h3><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {g.items.map(a=><article className="zx-student-card min-w-0 rounded-xl border p-4 space-y-3" data-assignment-group={g.key} data-assignment-kind={classroomAssignmentKind(a.attempt_limit)} key={a.id}>
              <div className="zx-lesson-cover"><span className="zx-lesson-icon"><BookOpen size={22}/></span><p className="text-xs font-semibold break-words">{a.class_name}</p><span className="zx-assignment-status">{a.status==='in_progress'?'Đang làm':a.status==='available'?'Đang mở':a.can_retake&&a.attempt_limit===null?'Có thể ôn lại':g.label}</span></div>
              <p className="text-xs font-semibold text-indigo-700">{classroomAssignmentKindLabel(a.attempt_limit)}</p><h3 className="font-bold break-words">{a.title}</h3>
              <dl className="zx-student-details"><div><dt>Thời lượng</dt><dd>{a.duration_minutes} phút</dd></div><div><dt>Lượt làm</dt><dd>{a.attempt_no??0}/{a.attempt_limit===null?'Không giới hạn':a.attempt_limit??1}</dd></div></dl>
              <p className="text-xs text-slate-600">Mở: {display(a.opens_at)} · Hạn: {display(a.closes_at)}</p>
              {a.cancelled_at&&<p className="text-sm font-semibold text-rose-700">Bài giao đã hủy</p>}
              {a.revoked_at&&<p className="text-sm font-semibold text-rose-700">Đã thu hồi bài giao của bạn</p>}
              {a.status==='not_open'&&<p className="text-sm font-semibold text-slate-600">Chưa đến giờ mở bài</p>}
              {a.status==='closed'&&<p className="text-sm font-semibold text-rose-700">Đã hết hạn giao đề</p>}
              {a.makeup_closes_at&&<p className="text-xs font-semibold text-indigo-700">Cửa sổ làm bù đến {display(a.makeup_closes_at)}</p>}
              {!!a.extended_minutes&&<p className="text-xs font-semibold text-indigo-700">Đã gia hạn {a.extended_minutes} phút cho lượt này</p>}
              {a.status==='expired'&&<div className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800"><p className="font-semibold">Lượt thi đã hết hạn</p><p>{a.can_retake?'Bạn có thể bắt đầu lượt mới; bản nháp cũ vẫn được giữ.':'Không còn lượt hợp lệ để làm lại. Hãy liên hệ giáo viên nếu cần gia hạn.'}</p></div>}
              {a.status==='in_progress'&&a.attempt_deadline&&<p className="text-xs text-indigo-700">Hạn lượt đang làm: {display(a.attempt_deadline)}</p>}
              {a.submitted_at?<div className="space-y-2"><p className="text-sm text-emerald-700 font-semibold">{a.score===null?'Đã nộp. Điểm chưa được công bố.':'Đã nộp: '+a.score+'/'+a.total_score+' điểm'}</p>
                {a.attempt_id&&hasSaved(a.attempt_id)&&<button disabled={busy} className="rounded-lg border px-3 py-2 text-sm" onClick={()=>downloadSaved(a.attempt_id!)}>Tải bản nháp còn lại của bài đã nộp</button>}
                {a.can_retake&&a.attempt_id&&<button disabled={busy||identityChanged} className={button} onClick={()=>openRoom(a.id)}>{a.attempt_limit===null?'Ôn tập lại':'Làm lại bài giao'}</button>}
                {a.can_review&&<button disabled={busy} className="rounded-lg border px-3 py-2 text-sm font-semibold" onClick={()=>openReview(a)}>Xem đáp án bài giao</button>}</div>:
               <div className="flex flex-wrap gap-2">
                 {a.status==='expired'&&a.can_retake&&a.attempt_id?<button disabled={busy||identityChanged} className={button+' zx-assignment-primary'} onClick={()=>openRoom(a.id)}>Bắt đầu lượt mới</button>:<button disabled={busy||identityChanged||!['available','in_progress'].includes(a.status||'')} className={button+' zx-assignment-primary'} onClick={()=>openRoom(a.id)}>{a.attempt_id?'Tiếp tục làm bài':a.attempt_limit===null?'Bắt đầu ôn tập':'Bắt đầu bài giao'}</button>}
                 {a.attempt_id&&<button disabled={busy} className="rounded-xl border px-3 py-2 text-sm" onClick={()=>downloadSaved(a.attempt_id!)}>Tải bản nháp đã lưu</button>}
               </div>}
              {a.attempt_id&&<button type="button" disabled={busy} className="rounded-lg border px-3 py-2 text-sm" onClick={()=>openHistory(a.id,data.actorId)}>Xem lịch sử lượt làm</button>}
              {renderHistory(a.id,data.actorId)}
            </article>)}
          </div></section>)}
        </section>
        <section className={panel+' scroll-mt-24'} id="classroom-join">
          <h2 className="font-bold text-lg">Tham gia lớp</h2><p className="text-sm text-slate-600">Khi bạn gửi yêu cầu, giáo viên thấy tên của bạn; sau khi duyệt, giáo viên quản lý lớp có thể thấy số điện thoại đăng ký.</p>
          <form className="flex flex-col sm:flex-row gap-2" onSubmit={e=>{e.preventDefault();void action({action:'request_join',joinCode:joinCode.trim()},async()=>{await refresh();setJoinCode('');setNotice('Đã kiểm tra yêu cầu. Nếu lớp nhận yêu cầu, hãy chờ giáo viên duyệt.');});}}>
            <input disabled={busy} className={field} aria-label="Mã tham gia lớp" placeholder="Mã do giáo viên chia sẻ" value={joinCode} onChange={e=>setJoinCode(e.target.value)} required maxLength={36}/>
            <button disabled={busy} className={button}>Gửi yêu cầu tham gia</button>
          </form>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Lớp tôi đang tham gia</h3>
            {!data.myMemberships.length&&<p className="text-xs text-slate-500">Bạn chưa tham gia lớp nào.</p>}
            <ul className="divide-y text-sm">{data.myMemberships.map(m=><li key={m.class_id} className="flex flex-wrap gap-2 items-center justify-between py-2">
              <div className="min-w-0 break-words"><button type="button" className="font-semibold text-indigo-700 text-left" onClick={()=>{setStudentClass(m.class_id);setStudentKind('all');setStudentFilter('all');jump('classroom-assigned');}}>{m.class_name}</button><p className="text-xs text-slate-500">Giáo viên: {m.teacher_name} · {m.member_count} học sinh</p></div>
              <button disabled={busy} className="rounded-lg border px-2 py-1 text-rose-700" onClick={()=>{if(window.confirm('Rời lớp '+m.class_name+'? Bạn không nhận bài giao mới từ lớp này. Bài đã giao, bản nháp và điểm cũ vẫn được giữ.'))void action({action:'leave_class',classId:m.class_id,expectedApprovalId:m.approval_id},async()=>{await refresh();setNotice('Đã rời lớp; các bài được giao trước đó vẫn giữ nguyên.');});}}>Rời lớp</button>
            </li>)}</ul>
          </div>
          <ul className="divide-y text-sm">{data.myRequests.map(request=><li key={request.id} className="flex flex-wrap gap-2 items-center justify-between py-2"><span className="min-w-0 break-words">{request.class_name} · {{pending:'Chờ duyệt',approved:'Đã duyệt yêu cầu',rejected:'Đã từ chối',withdrawn:'Đã rút yêu cầu'}[request.status]}</span>
            {request.status==='pending'&&<button disabled={busy} className="rounded-lg border px-2 py-1" onClick={()=>void action({action:'withdraw_join',requestId:request.id},async()=>{await refresh();setNotice('Đã rút yêu cầu tham gia.');})}>Rút yêu cầu</button>}</li>)}</ul>
        </section>
        </>}
        {data.role==='teacher'&&<div className="zx-class-manager zx-class-desk" data-manager-section={managerSection}>
          <header className="zx-manager-header">
            <div className="zx-manager-heading"><div className="zx-manager-class-icon"><School size={26}/></div><div className="min-w-0"><h2>{dashboard?.name||'Quản lý lớp học'}</h2><p>{dashboard?`${dashboard.members} học sinh · ${dashboard.assignments} bài đã giao`:'Tạo lớp đầu tiên để bắt đầu'}</p></div></div>
            <div className="zx-manager-header-actions">{data.classes.length>0&&<label className="zx-manager-switch"><span>Lớp đang chọn</span><select disabled={busy} aria-label="Lớp đang chọn" className={field} value={selected} onChange={e=>chooseManagedClass(e.target.value)}>{data.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
            <button disabled={busy} className="zx-manager-refresh rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold" onClick={refreshFromUi}>Làm mới danh sách</button></div>
          </header>
          <aside className="zx-manager-directory zx-manager-sidebar" aria-label="Điều hướng quản lý lớp">
            <nav aria-label="Menu lớp học" className="zx-manager-menu">
              {([{id:'overview',label:'Tổng quan',icon:LayoutDashboard},{id:'members',label:'Danh sách học sinh',icon:UsersRound},{id:'assign',label:'Giao bài tập, đề thi',icon:BookOpen},{id:'results',label:'Bài giao và sổ điểm',icon:ClipboardList}] as const).map(item=><button key={item.id} type="button" aria-label={item.label} aria-pressed={managerSection===item.id} disabled={!dashboard&&item.id!=='members'} onClick={()=>navigateManager(item.id)}><item.icon size={19} aria-hidden="true"/><span>{item.label}</span>{item.id==='members'&&!!dashboard?.pending&&<span className="zx-manager-pending">{dashboard.pending}</span>}</button>)}
            </nav>
            <details id="classroom-classes" className="zx-manager-create" open={!dashboard||!!classPending||classStorageBlocked||undefined}><summary><Plus size={17}/>Tạo lớp mới<ChevronDown size={16}/></summary><div className="zx-manager-create-body"><form className="flex flex-col gap-2" onSubmit={e=>{e.preventDefault();createClass();}}>
            <input disabled={busy||Boolean(classPending)||classStorageBlocked} className={field} aria-label="Tên lớp" placeholder="Tên lớp (ví dụ 11A1)" value={name} onChange={e=>setName(e.target.value)} required maxLength={120}/>
            <button disabled={busy||classStorageBlocked} className={button}>{classPending?'Kiểm tra lại yêu cầu tạo lớp':'Tạo lớp'}</button>
          </form>
          {(classPending||classStorageBlocked)&&<div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 space-y-2">
            <p>{classStorageBlocked?'Không đọc được yêu cầu tạo lớp đã lưu. Chưa tạo lớp mới để tránh trùng dữ liệu.':'Yêu cầu tạo lớp đang chờ xác nhận. Thử lại cùng yêu cầu để không tạo lớp trùng.'}</p>
            <button type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={discardClassCreationIntent}>Bỏ yêu cầu tạo lớp chờ</button>
          </div>}</div></details>
          </aside>
          <div className="zx-manager-main">
          {dashboard&&managerSection==='overview'&&<section className={panel+' zx-manager-overview'} id="classroom-dashboard"><h2 className="font-bold text-lg">Tổng quan lớp</h2><dl className="zx-class-statline grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[[data.classes.length,'Lớp quản lý'],[dashboard?.members??0,'Thành viên lớp'],[dashboard?.pending??0,'Chờ duyệt'],[dashboard?.assignments??0,'Đề đã giao']].map(([value,label])=><div key={label} className="zx-class-metric rounded-lg border border-slate-200 bg-slate-50 p-3"><dt className="text-xs font-medium text-slate-600">{label}</dt><dd className="text-2xl font-bold tabular-nums text-slate-900">{value}</dd></div>)}
          </dl>
          {dashboard&&<div className="zx-class-completion"><div><strong>{classSubmitted}/{classAssigned}</strong> lượt giao đã nộp</div><div role="progressbar" aria-label="Tỉ lệ nộp toàn lớp" aria-valuemin={0} aria-valuemax={100} aria-valuenow={classAssigned?Math.min(100,Math.round(100*classSubmitted/classAssigned)):0}><span style={{width:(classAssigned?Math.min(100,100*classSubmitted/classAssigned):0)+'%'}}/></div></div>}<div className="zx-manager-shortcuts"><button type="button" onClick={()=>navigateManager('members')}>Quản lý học sinh <ArrowRight size={16}/></button><button type="button" onClick={()=>navigateManager('assign')}>Giao đề mới <ArrowRight size={16}/></button></div></section>}
          <div className="zx-class-management zx-manager-content">
          {(managerSection==='members'||!dashboard)&&<section className={panel+' zx-class-own scroll-mt-24'} id="classroom-own">
          <h2 className="flex items-center gap-2 font-bold text-lg"><School size={20}/>Thành viên và lời mời</h2>{!dashboard&&<div className="zx-manager-empty"><div className="zx-manager-empty-icon"><School size={30}/></div><p className="font-semibold">Bạn chưa có lớp học</p><p className="text-sm text-slate-500">Nhập tên lớp trong mục Tạo lớp mới để bắt đầu tổ chức lớp.</p></div>}
{data.classes.length>0&&<>
            
            {data.classes.find(c=>c.id===selected)&&(()=>{
              const current=data.classes.find(c=>c.id===selected)!.join_code;
              return <div className="zx-class-invite space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-indigo-800"><KeyRound size={17}/> Mời học sinh</div><label className="block text-sm font-semibold">Mã tham gia lớp<input className={field} aria-label="Mã lớp để chia sẻ" readOnly value={current??''} placeholder="Đã đóng nhận yêu cầu"/></label>
                <p className="text-xs text-slate-600">Đổi hoặc đóng mã chỉ chặn yêu cầu mới bằng mã cũ; học sinh, yêu cầu đang chờ và bài giao hiện có không đổi.</p>
                <div className="flex flex-wrap gap-2">
                  {current&&<button type="button" disabled={busy} className="rounded-lg border px-3 py-2 text-sm font-semibold text-indigo-700" onClick={()=>navigator.clipboard.writeText(current).then(()=>setNotice('Đã sao chép mã lớp.')).catch(()=>setError('Không thể sao chép tự động. Hãy sao chép mã trong ô phía trên.'))}>Sao chép mã lớp</button>}
                  <button disabled={busy} className="rounded-lg border px-3 py-2 text-sm font-semibold" onClick={()=>{if(!current||window.confirm('Đổi mã tham gia? Mã cũ sẽ không còn nhận yêu cầu mới.'))void action({action:'rotate_join_code',classId:selected,expectedCode:current},async()=>{await refresh();setNotice('Đã tạo mã tham gia mới.');});}}>{current?'Đổi mã tham gia':'Mở nhận yêu cầu'}</button>
                  {current&&<button disabled={busy} className="rounded-lg border px-3 py-2 text-sm font-semibold text-rose-700" onClick={()=>{if(window.confirm('Đóng nhận yêu cầu mới? Các yêu cầu đã gửi vẫn giữ nguyên.'))void action({action:'disable_join_code',classId:selected,expectedCode:current},async()=>{await refresh();setNotice('Đã đóng nhận yêu cầu mới.');});}}>Đóng nhận yêu cầu</button>}
                </div>
              </div>;
            })()}

            <h3 className="zx-class-subhead flex items-center gap-2 font-semibold text-sm"><UserRoundCheck size={17}/>Yêu cầu chờ duyệt</h3>
            {data.joinRequests.filter(r=>r.class_id===selected).length===0&&<p className="text-xs text-slate-500">Chưa có yêu cầu.</p>}
            <ul className="divide-y text-sm">{data.joinRequests.filter(r=>r.class_id===selected).map(request=><li key={request.id} className="flex flex-wrap gap-2 items-center justify-between py-2"><span className="min-w-0 break-words">{request.full_name}</span>
              <div className="flex flex-wrap gap-2"><button disabled={busy} className={button} onClick={()=>void action({action:'approve_join',requestId:request.id},async()=>{await refresh();setNotice('Đã duyệt học sinh vào lớp.');})}>Duyệt tham gia</button>
              <button disabled={busy} className="rounded-lg border px-2 py-1 text-rose-700" onClick={()=>void action({action:'reject_join',requestId:request.id},async()=>{await refresh();setNotice('Đã từ chối yêu cầu.');})}>Từ chối</button></div></li>)}</ul>
            <h3 className="zx-class-subhead flex items-center gap-2 font-semibold text-sm" id="classroom-members"><UsersRound size={18}/>Thành viên ({members.length})</h3>
            {members.length>0&&<input type="search" className={field} aria-label="Tìm học sinh trong lớp" placeholder="Tìm tên hoặc số điện thoại" value={memberQuery} onChange={e=>setMemberQuery(e.target.value)}/>}
            {memberQuery&&members.length>0&&<p className="text-xs text-slate-500">{filteredMembers.length}/{members.length} học sinh</p>}
            {members.length>0&&!filteredMembers.length&&<p className="text-sm text-slate-500">Không tìm thấy học sinh.</p>}
            {!data.members.some(m=>m.class_id===selected)&&<div className="zx-manager-empty"><div className="zx-manager-empty-icon"><UsersRound size={30}/></div><p className="font-semibold">Chưa có học sinh trong lớp.</p><p className="text-sm text-slate-500">Chia sẻ mã lớp để học sinh gửi yêu cầu tham gia.</p><button type="button" className={button} onClick={()=>document.querySelector<HTMLInputElement>('input[aria-label="Mã lớp để chia sẻ"]')?.focus()}>Mời học sinh</button></div>}
            <ul className="divide-y text-sm">
              {filteredMembers.map(m=><li key={m.user_id} className="flex flex-wrap gap-2 items-center justify-between py-2"><div className="min-w-0 break-words"><strong className="block">{m.full_name}</strong><span className="text-xs text-slate-500">{m.phone}</span></div><button disabled={busy} className="rounded-lg border text-rose-700 px-2 py-1" onClick={()=>{if(m.approval_id===undefined){setError('Chưa xác nhận tư cách thành viên. Hãy làm mới danh sách.');return;}if(window.confirm('Bỏ '+m.full_name+' khỏi lớp? Bài đã giao, bản nháp và điểm cũ vẫn được giữ.'))void action({action:'remove_member',classId:selected,studentId:m.user_id,expectedApprovalId:m.approval_id},async()=>{await refresh();setNotice('Đã bỏ khỏi lớp; bài đã giao trước đó vẫn được giữ.');});}}>Bỏ khỏi lớp</button></li>)}
            </ul>
          </>}
        </section>}
        {dashboard&&managerSection==='assign'&&<section className={panel+' zx-class-library scroll-mt-24'} id="classroom-library">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-bold text-lg"><BookOpen size={20} className="text-indigo-600"/>Giao đề cho lớp</h2><Link className="zx-guide-link rounded-lg border px-3 py-2" href={'/teacher/create?fromClass='+encodeURIComponent(selected)}>+ Tạo đề cho lớp này</Link></div>
          <p className="font-semibold text-indigo-700 break-words">{dashboard.name}</p>
          <p className="text-sm text-slate-600">Giao cho <strong>{rosterCount} học sinh</strong> · đề và danh sách được cố định khi giao.</p>
          <details className="zx-class-help"><summary>Quy định giao bài</summary><p>Giờ mở, hạn nộp và thời lượng được đặt riêng; phiên bản câu hỏi, đáp án và chế độ xem kết quả được cố định. Hỗ trợ đảo câu và phương án. Đề có giám sát hoặc âm thanh chưa được hỗ trợ. Khi đề hoặc danh sách thay đổi, cần xác nhận lại.</p></details>
          {(assignPending||assignStorageBlocked)&&<div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-sm text-amber-950">
            <p className="font-semibold">{assignStorageBlocked?'Không xác minh được yêu cầu giao đề đã lưu.':'Chưa xác nhận yêu cầu giao đề.'}</p>
            {assignPending&&<p className="break-words">{data.classes.find(c=>c.id===assignPending.classId)?.name??assignPending.classId} · {data.exams.find(e=>e.id===assignPending.examId)?.title??assignPending.examId} · {display(assignPending.opensAt)} – {display(assignPending.closesAt)}</p>}
            <p>Kiểm tra lại cùng yêu cầu để tránh giao bài trùng, không tạo bài giao mới.</p>
            <div className="flex flex-wrap gap-2">
              <button disabled={busy||assignStorageBlocked} className={button} onClick={assignPaper}>Kiểm tra lại giao đề</button>
              <button disabled={busy} className="rounded-lg border px-3 py-2 font-semibold" onClick={discardAssignmentIntent}>Bỏ yêu cầu chờ</button>
            </div>
          </div>}
          <form className="zx-assign-form zx-assign-flow" onSubmit={e=>{e.preventDefault();assignPaper();}}>
          <section className="zx-assign-step"><h3>1. Chọn loại bài và đề</h3><div role="group" aria-label="Loại bài giao" className="grid gap-2 sm:grid-cols-2">{([{kind:'practice',name:'Ôn tập',description:'Cả lớp tự luyện, làm lại không giới hạn.',icon:BookOpen},{kind:'exam',name:'Đề thi',description:'Có thời gian và số lượt làm theo quy định.',icon:ClipboardList}] as const).map(item=><button key={item.kind} type="button" aria-pressed={practice===(item.kind==='practice')} disabled={busy||!!assignPending||assignStorageBlocked} className={'rounded-xl border p-3 text-left space-y-1 '+(practice===(item.kind==='practice')?'border-indigo-600 ring-2 ring-indigo-500':'border-slate-200')} onClick={()=>{if(practice!==(item.kind==='practice')){setLimit(item.kind==='practice'?'unlimited':'1');setWindow(item.kind==='practice'?720:1);}}}><span className="flex items-center gap-2 font-semibold"><item.icon size={20}/>{item.name}</span><span className="block text-xs text-slate-500">{item.description}</span></button>)}</div><p className="text-xs text-slate-600">Tìm đề trong kho hoặc tạo đề mới ở phía trên.</p>
            <label className="block text-sm font-semibold">Tìm trong kho đề<input type="search" className={field} placeholder="Nhập tên đề..." value={examSearch} onChange={e=>setExamSearch(e.target.value)} disabled={busy||!!assignPending||assignStorageBlocked}/></label>
            <label className="block text-sm font-semibold">Đề của tôi<select aria-label="Đề của tôi" disabled={busy||!!assignPending||assignStorageBlocked} className={field} value={examId} onChange={e=>{setExamId(e.target.value);setDurationOverride('');}} required><option value="">Chọn đề</option>{data.exams.filter(e=>e.id===examId||matchesClassroomText(examSearch,e.title)).map(e=><option key={e.id} value={e.id}>{e.title}{e.eligibility?.ok===false?' (chưa hỗ trợ)':''}</option>)}</select></label>
            {!sourceExam&&<p className="text-sm text-slate-600">Chưa chọn đề. <Link className="font-semibold text-indigo-700 underline" href="/teacher/exams">Mở kho đề</Link></p>}
            {sourceExam&&<div className="rounded-lg border bg-white p-3 space-y-2 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong className="break-words">{sourceExam.title}</strong><Link href={'/teacher/edit/'+encodeURIComponent(sourceExam.id)} className="text-indigo-700 font-semibold">Kiểm tra đề</Link></div><p className="text-slate-600">{sourceExam.totalQuestions} câu · {sourceExam.durationMinutes} phút ở đề nguồn</p>
              {sourceExam.eligibility?.ok?(<p className="font-semibold text-emerald-700">Có thể giao{sourceExam.eligibility.shuffleQuestions?' · Đảo câu':''}{sourceExam.eligibility.shuffleOptions?' · Đảo phương án':''}</p>):sourceExam.eligibility?.ok===false?<p role="alert" className="text-rose-700">{classroomAssignmentErrors[sourceExam.eligibility.code]}</p>:<p role="alert">Chưa xác nhận được cấu hình đề. Làm mới danh sách.</p>}
              {!validAssignmentRevision(sourceExam.editRevision)&&<p role="alert" className="text-rose-700">Chưa xác nhận được phiên bản đề này. Hãy kiểm tra đề nguồn trước khi giao.</p>}</div>}
            </section><section className="zx-assign-step"><h3>2. {practice?'Thời gian ôn tập':'Lịch thi và số lượt làm'}</h3>
            {!rosterCount&&<div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Lớp chưa có học sinh đang hoạt động. <button type="button" onClick={()=>navigateManager('members')} className="font-semibold underline">Mời hoặc duyệt học sinh</button>.</div>}
            <label className="block text-sm font-semibold">Thời lượng mỗi lượt (phút)<input type="number" min={1} max={300} step={1} aria-label="Thời lượng mỗi lượt" className={field} disabled={busy||!!assignPending||assignStorageBlocked} value={durationOverride} onChange={e=>setDurationOverride(e.target.value)} placeholder={validClassroomDuration(sourceExam?.durationMinutes)?String(sourceExam?.durationMinutes):'Nhập 1–300 phút'} /></label>
            {!durationValid&&sourceExam&&<p role="alert" className="text-sm text-amber-800">Thời lượng đề nguồn không nằm trong giới hạn 1–300 phút. Nhập thời lượng riêng của bài giao.</p>}
            <div className="flex flex-wrap gap-2" aria-label="Chọn nhanh thời gian giao"><span className="text-xs self-center text-slate-600">Mở ngay:</span>{(practice?[[168,'7 ngày'],[720,'30 ngày'],[2160,'90 ngày']]:[[1,'1 giờ'],[24,'1 ngày'],[168,'7 ngày']]).map(([hours,label])=><button key={hours} type="button" disabled={busy||!!assignPending||assignStorageBlocked} className="rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold" onClick={()=>setWindow(Number(hours))}>{label}</button>)}</div>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="min-w-0 text-sm font-semibold">Mở bài (giờ địa phương)<input type="datetime-local" aria-label="Mở bài" disabled={busy||!!assignPending||assignStorageBlocked} className={field} value={opens} onChange={e=>setOpens(e.target.value)} required/></label>
              <label className="min-w-0 text-sm font-semibold">Hạn nộp (giờ địa phương)<input type="datetime-local" aria-label="Hạn nộp" disabled={busy||!!assignPending||assignStorageBlocked} className={field} value={closes} onChange={e=>setCloses(e.target.value)} required/></label>
            </div>
            {practice?<div className="rounded-xl border p-3 text-sm"><strong>Không giới hạn lượt làm cho mỗi học sinh</strong><p className="text-slate-500">Mỗi lượt nộp lưu riêng. Học sinh có thể ôn lại khi bài còn mở.</p></div>:<label className="block text-sm font-semibold">Số lượt làm cho mỗi học sinh<select aria-label="Số lượt làm" className={field} value={limit} disabled={busy||!!assignPending||assignStorageBlocked} onChange={e=>setLimit(e.target.value)}>{[1,2,3,5,10,20,50,100].map(n=><option key={n} value={String(n)}>{n} lượt</option>)}</select></label>}
            </section><section className="zx-assign-step zx-assign-confirm"><h3>3. Kiểm tra trước khi giao</h3><dl className="zx-assign-overview"><div><dt>Lớp nhận bài</dt><dd>{dashboard.name}</dd></div><div><dt>Loại bài</dt><dd>{practice?'Ôn tập':'Đề thi'}</dd></div><div><dt>Đề đã chọn</dt><dd>{sourceExam?.title||'Chưa chọn'}</dd></div><div><dt>Học sinh</dt><dd>{rosterCount}</dd></div><div><dt>Số lượt</dt><dd>{limit==='unlimited'?'Không giới hạn':limit}</dd></div></dl><p className="text-sm text-slate-600">Giao cho {rosterCount} học sinh đang tham gia · {limit==='unlimited'?'Không giới hạn lượt':limit+' lượt/người'}. {practice?'Có thể làm lại sau khi nộp hoặc hết thời gian mỗi lượt, khi bài còn mở.':'Lượt hết giờ được tính vào giới hạn; nếu còn lượt, học sinh được bắt đầu lại.'}</p><button disabled={busy||!assignmentCanSubmit||!!assignPending||assignStorageBlocked} className={button+' w-full'}>{practice?'Giao bài ôn tập':'Giao đề'}</button></section>
          </form>
          <button type="button" className="zx-manager-results-link" onClick={()=>navigateManager('results')}>Xem bài đã giao <ArrowRight size={16}/></button>
          </section>}
          {dashboard&&managerSection==='results'&&<section className={panel+' zx-class-results scroll-mt-24'} id="classroom-assignment-list"><h2 className="flex items-center gap-2 font-bold text-lg"><ClipboardList size={20}/>Bài đã giao và sổ điểm</h2>
          {dashboard.assignments===0&&<p className="text-sm text-slate-500">Lớp này chưa có đề được giao.</p>}
          <div className="zx-student-filters" role="group" aria-label="Loại bài đã giao">{([{key:'all',label:'Tất cả bài'},{key:'practice',label:'Ôn tập'},{key:'exam',label:'Đề thi'}] as const).map(item=><button type="button" key={item.key} aria-pressed={teacherKind===item.key} onClick={()=>{setTeacherKind(item.key);setGradebook(null);setHistory(null);}}>{item.label} <span>{ownedAssignments.filter(a=>item.key==='all'||classroomAssignmentKind(a.attempt_limit)===item.key).length}</span></button>)}</div><div className="zx-class-list-toolbar"><input type="search" className={field} value={assignmentQuery} onChange={e=>setAssignmentQuery(e.target.value)} aria-label="Tìm bài giao" placeholder="Tìm bài giao"/><select aria-label="Lọc bài giao" className="rounded-lg border px-2 py-2 text-sm" value={assignmentFilter} onChange={e=>setAssignmentFilter(e.target.value as typeof assignmentFilter)}><option value="all">Tất cả</option><option value="open">Đang mở</option><option value="upcoming">Sắp mở</option><option value="closed">Đã đóng</option><option value="cancelled">Đã hủy</option></select></div>
          <p className="text-xs text-slate-600">{visibleAssignments.length}/{ownedAssignments.length} bài giao</p>{ownedAssignments.length>0&&!visibleAssignments.length&&<p className="text-sm text-slate-500">Không có bài giao phù hợp bộ lọc.</p>}
          <ul className="zx-class-assignment-list text-sm">{visibleAssignments.map(a=><li key={a.id} className="zx-class-assignment-card" data-assignment-kind={classroomAssignmentKind(a.attempt_limit)}><div className="flex flex-wrap justify-between gap-2"><div><span className="text-xs font-semibold text-indigo-700">{classroomAssignmentKindLabel(a.attempt_limit)}</span><p className="font-bold break-words">{a.title}</p></div><span className="rounded-md bg-slate-100 text-slate-700 px-2 py-1 text-xs font-semibold">{{open:'Đang mở',upcoming:'Sắp mở',closed:'Đã đóng',cancelled:'Đã hủy'}[assignmentStatus(a)]}</span></div><p className="text-slate-600">{a.submitted_count}/{a.assigned_count} đã nộp{Boolean(a.revoked_count)&&' · '+a.revoked_count+' đã thu hồi'} · Hạn {display(a.closes_at)} · {a.attempt_limit===null?'Không giới hạn lượt':(a.attempt_limit??1)+' lượt/người'}</p>
            <div className="mt-2 h-2 w-full rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-label="Tỉ lệ học sinh đã nộp" aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.assigned_count?Math.min(100,Math.round(100*(a.submitted_count??0)/a.assigned_count)):0}><div className="zx-teal-progress h-full rounded-full" style={{width:(a.assigned_count?Math.min(100,Math.round(100*(a.submitted_count??0)/a.assigned_count)):0)+'%'}}/></div>
            {a.cancelled_at&&<p className="text-rose-700 font-semibold">Đã hủy · {display(a.cancelled_at)}</p>}
            <div className="flex flex-wrap gap-2 mt-2">
              <button disabled={busy} className="rounded-lg border px-3 py-2" onClick={()=>openGradebook(a)}>{a.attempt_limit===null?'Theo dõi ôn tập':'Xem sổ điểm'}</button>
              {!a.cancelled_at&&<button disabled={busy} className="rounded-lg border px-3 py-2 text-rose-700" onClick={()=>{
                if(window.confirm('Hủy bài giao này? Học sinh không thể bắt đầu hoặc nộp lượt chưa hoàn thành. Bài đã nộp vẫn giữ nguyên. Không thể hoàn tác.'))
                  void action({action:'cancel_assignment',assignmentId:a.id},async()=>{setGradebook(null);await refresh();setNotice('Đã hủy bài giao; bài đã nộp vẫn được giữ.');});
              }}>Hủy bài giao</button>}
            </div>
            {gradebook?.id===a.id&&<div className="mt-2 rounded-xl border p-3 space-y-2"><div className="flex justify-between items-center"><h3 className="font-semibold">{a.attempt_limit===null?'Tiến độ ôn tập · lượt gần nhất':'Sổ điểm bài giao'}</h3><div className="flex flex-wrap gap-2"><button disabled={busy} className="rounded-lg border px-3 py-1.5 text-sm" onClick={()=>exportGradebook(a)}>Xuất sổ điểm (CSV)</button><button className="underline" onClick={()=>setGradebook(null)}>Đóng</button></div></div>
              {!gradebook.rows.length&&<p>Chưa có học sinh được giao.</p>}
              {gradeSummary&&gradebook.rows.length>0&&<><div className="zx-grade-summary"><div><span>Đã nộp</span><strong>{gradeSummary.submitted}/{gradeSummary.total}</strong></div><div><span>Điểm TB / 10</span><strong>{gradeSummary.average===null?'—':gradeSummary.average.toLocaleString('vi-VN',{maximumFractionDigits:2})}</strong><small>{gradeSummary.graded} bài có điểm</small></div></div><div className="zx-grade-filters"><input className={field} type="search" aria-label="Tìm học sinh trong sổ điểm" placeholder="Tìm tên học sinh" value={gradeQuery} onChange={e=>setGradeQuery(e.target.value)}/><select className={field} aria-label="Lọc trạng thái sổ điểm" value={gradeFilter} onChange={e=>setGradeFilter(e.target.value as ClassroomGradeFilter)}><option value="all">Tất cả</option><option value="submitted">Đã nộp</option><option value="pending">Chưa nộp</option></select><select className={field} aria-label="Sắp xếp sổ điểm" value={gradeSort} onChange={e=>setGradeSort(e.target.value as ClassroomGradeSort)}><option value="name">Tên A–Z</option><option value="score">Điểm cao trước</option></select></div><p className="text-xs text-slate-500">{visibleGradeRows.length}/{gradebook.rows.length} học sinh · CSV xuất toàn bộ.</p>{!visibleGradeRows.length&&<p className="text-sm text-slate-500">Không có kết quả phù hợp.</p>}</>}
              {gradebook.rows.some(row=>row.can_extend)&&!a.cancelled_at&&<label className="block text-sm">Số phút gia hạn (mỗi lượt một lần)<select aria-label="Số phút gia hạn" className={field} value={extensionMinutes} onChange={e=>setExtensionMinutes(Number(e.target.value))}>{[5,10,15,30,60,120].map(m=><option key={m} value={m}>{m} phút</option>)}</select></label>}
              {gradebook.rows.some(row=>row.can_makeup)&&!a.cancelled_at&&<label className="block text-sm">Thời lượng cửa sổ làm bù<select className={field} aria-label="Số phút mở làm bù" value={makeupMinutes} onChange={e=>setMakeupMinutes(Number(e.target.value))}>{[5,10,15,30,60,120].map(m=><option key={m} value={m}>{m} phút</option>)}</select></label>}
              <ul className="divide-y">{visibleGradeRows.map(row=><li className="py-2 space-y-1" key={row.user_id}>
                <div className="flex flex-wrap justify-between gap-2"><span className="break-words min-w-0">{row.full_name}</span><span>{row.submitted_at?row.score+'/'+row.total_score+' điểm':gradeStatusLabel[row.status]||'Chưa xác định'}</span></div>
                {row.attempt_id&&<button type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={()=>openHistory(a.id,row.user_id)}>Lịch sử {row.attempt_no??1} lượt</button>}
                 {renderHistory(a.id,row.user_id)}
                 {row.revoked_at&&<p className="text-xs text-rose-700">Thu hồi lúc {display(row.revoked_at)}</p>}
                {row.can_revoke&&!a.cancelled_at&&<button disabled={busy} className="rounded-lg border px-3 py-2 font-semibold text-rose-700" onClick={()=>{
                  if(window.confirm('Thu hồi riêng bài giao của '+row.full_name+'? Không thể bắt đầu hoặc nộp lượt chưa hoàn thành. Bản nháp và các bài đã nộp khác vẫn được giữ. Không thể hoàn tác.'))
                    void action({action:'revoke_student',assignmentId:a.id,studentId:row.user_id},async()=>{
                      await reloadGradebookAfterMutation(a.id);
                      await refresh();setNotice('Đã thu hồi riêng bài giao; không xóa lượt hoặc bản nháp.');
                    });
                }}>Thu hồi bài giao</button>}
                {row.makeup_closes_at&&<p className="text-xs text-indigo-700">Cửa sổ làm bù đến {display(row.makeup_closes_at)}</p>}
                {row.deadline&&<p className="text-xs text-slate-600">Hạn lượt: {display(row.deadline)}{row.extended_minutes?' · Đã gia hạn '+row.extended_minutes+' phút':''}</p>}
                {row.can_makeup&&!a.cancelled_at&&<button disabled={busy} className="rounded-lg border px-3 py-2 font-semibold text-indigo-700" onClick={()=>{
                  if(window.confirm('Mở cửa sổ làm bù '+makeupMinutes+' phút cho '+row.full_name+' từ giờ máy chủ? Chỉ một lượt, vẫn giới hạn thời gian theo đề.'))
                    void action({action:'grant_makeup',assignmentId:a.id,studentId:row.user_id,minutes:makeupMinutes},async()=>{
                      await reloadGradebookAfterMutation(a.id);
                      setNotice('Đã mở cửa sổ làm bù cho học sinh.');
                    });
                }}>Mở làm bù</button>}
                {row.can_extend&&!a.cancelled_at&&row.attempt_id&&<button disabled={busy} className="rounded-lg border px-3 py-2 font-semibold text-indigo-700" onClick={()=>{
                  if(window.confirm('Gia hạn '+extensionMinutes+' phút cho '+row.full_name+'? Lượt hết hạn sẽ được mở lại từ giờ máy chủ. Mỗi lượt chỉ được gia hạn một lần.'))
                    void action({action:'extend_attempt',assignmentId:a.id,attemptId:row.attempt_id,minutes:extensionMinutes},async()=>{
                      await reloadGradebookAfterMutation(a.id);
                      setNotice('Đã gia hạn lượt thi. Học sinh có thể làm mới và tiếp tục.');
                    });
                }}>Gia hạn lượt thi</button>}
              </li>)}</ul>
            </div>}
            </li>)}</ul>
        </section>}
        </div></div></div>}
      </>}
    </main>
  </div>;
}
