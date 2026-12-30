'use client';
import {GuideNotice} from '@/components/GuideNotice';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight,BookOpen,CalendarDays,ClipboardCheck,GraduationCap,Plus,RefreshCw,UsersRound,Activity} from 'lucide-react';
import {useAuth} from '@/context/AuthContext';
import {Navbar} from '@/components/Navbar';

type Item={id:string;title:string;isPublic:boolean;duration:number;submissions:number;startTime:string|null;endTime:string|null;period:'open'|'upcoming'|'ended'};
type ClassSummary={id:string;name:string;students:number;assignments:number;pending:number};
type Data={actorId:string;fullName:string;serverNow:number;metrics:{weekly:number;avg_score:number|null;active:number;due_count:number;submitted_count:number;pending:number;examCount:number;openCount:number;allSubmissions:number};scheduled:Item[];recent:Item[];classes:ClassSummary[]};
const panel='zx-panel min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5';
const date=(v:string)=>new Date(v).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const eventDay=(v:string)=>new Date(v).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit'});
const eventHour=(v:string)=>new Date(v).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'});
const badge=(item:Item)=>!item.isPublic?'Riêng tư':item.period==='open'?'Đang mở':item.period==='upcoming'?'Sắp mở':'Đã kết thúc';
export default function TeacherDashboard(){
  const {user,loading,sessionUnavailable}=useAuth();
  const [revision,setRevision]=useState(0);
  const [data,setData]=useState<Data|null>(null),[error,setError]=useState('');
  useEffect(()=>{
    setData(null);setError('');
    if(!user)return;
    const controller=new AbortController();
    fetch('/api/teacher/dashboard',{cache:'no-store',headers:{'x-zenox-expected-user':user.id},signal:controller.signal}).then(async response=>{
      const value=await response.json();
      if(!response.ok||!value.success||value.actorId!==user.id||!value.metrics||!Array.isArray(value.classes)||!Array.isArray(value.recent)||!Array.isArray(value.scheduled))throw new Error(value.error||'Không xác nhận được tổng quan.');
      if(!controller.signal.aborted)setData(value);
    }).catch(e=>{if(!controller.signal.aborted)setError(e.message||'Không tải được tổng quan.');});
    return ()=>controller.abort();
  },[user?.id,revision]);
  const current=data?.actorId===user?.id?data:null;
  const metrics=current?.metrics;
  return <div className="min-h-screen bg-slate-50 pb-20"><Navbar/><main className="zx-dashboard mx-auto max-w-7xl px-3 sm:px-6 py-5 sm:py-8 space-y-5">
    <header className="zx-page-heading zx-welcome-hero zx-teacher-welcome flex flex-wrap items-start justify-between gap-4"><div><h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900">{current?'Chào, '+current.fullName:'Tổng quan giảng dạy'}</h1><p className="mt-1 text-sm text-slate-500">{current?new Date(current.serverNow).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',weekday:'long',day:'numeric',month:'long'})+' · Tổng quan giảng dạy':'Quản lý đề, lớp và kết quả học tập'}</p></div>
      <div className="flex flex-wrap gap-2"><Link href="/classroom" className="rounded-xl border bg-white px-3 py-2.5 text-sm font-semibold text-slate-700">Giao đề cho lớp</Link><Link href="/teacher/create" className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-semibold text-white"><Plus size={18}/>Tạo đề mới</Link><button title="Làm mới" aria-label="Làm mới tổng quan" className="rounded-xl border bg-white px-3 py-2" onClick={()=>setRevision(x=>x+1)}><RefreshCw size={18}/></button></div>
    </header>
    <GuideNotice topic="teacher"/>
    {loading||user&&!current&&!error?<p className={panel} role="status">Đang tải tổng quan…</p>:!user?<p className={panel}>{sessionUnavailable?'Chưa xác nhận được phiên đăng nhập.':'Bạn cần đăng nhập để xem tổng quan.'} <Link href="/login" className="font-semibold text-indigo-600 underline">Đăng nhập</Link></p>:error?<p className={panel+' text-rose-700'} role="alert">{error} <button className="font-semibold underline" onClick={()=>setRevision(x=>x+1)}>Thử lại</button></p>:current&&metrics&&<>
      <section className={panel+" zx-classes-panel"}><div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-bold"><UsersRound size={18} className="text-indigo-600"/>Lớp của tôi</h2><Link href="/classroom" className="text-xs font-semibold text-indigo-600">Vào Classroom <ArrowUpRight size={13} className="inline"/></Link></div>
        {!current.classes.length?<p className="mt-4 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">Chưa có lớp đang quản lý. <Link href="/classroom" className="font-semibold text-indigo-700">Tạo lớp</Link></p>:<div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{current.classes.map((c,index)=><Link href={"/classroom?class="+encodeURIComponent(c.id)} key={c.id} data-tone={index%3} className="zx-class-shortcut rounded-xl border p-4 hover:border-indigo-400"><span className="zx-class-avatar"><UsersRound size={19}/></span><p className="font-bold break-words">{c.name}</p><p className="mt-1 text-xs text-slate-500">{c.students} học sinh · {c.assignments} bài giao</p>{c.pending>0&&<p className="mt-2 text-xs font-semibold text-amber-800">{c.pending} chờ duyệt</p>}</Link>)}</div>}
      </section>
      <div className="zx-dashboard-split grid lg:grid-cols-[1.6fr_1fr] gap-4">
        <section className={panel}><div className="flex justify-between gap-2 items-center"><h2 className="flex items-center gap-2 font-bold text-slate-900"><CalendarDays size={18} className="text-indigo-600"/>Lịch đề thi</h2><Link href="/teacher/exams" className="text-xs font-semibold text-indigo-600">Quản lý đề <ArrowUpRight className="inline" size={13}/></Link></div>
          {!current.scheduled.length?<p className="mt-4 rounded-xl bg-slate-50 p-5 text-sm text-slate-500 text-center">Không có đề công khai đang mở hoặc sắp mở với lịch đã đặt.</p>:<ul className="mt-3 divide-y">{current.scheduled.map(e=>{const event=e.period==='upcoming'?e.startTime:e.endTime||e.startTime;return <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">{event&&Number.isFinite(Date.parse(event))&&<div className="zx-schedule-date"><strong>{eventDay(event)}</strong><span>{eventHour(event)}</span></div>}<div className="min-w-0 flex-1"><p className="font-semibold break-words">{e.title}</p><p className="text-xs text-slate-500">{e.startTime?'Mở '+date(e.startTime):''}{e.endTime?' · Hạn '+date(e.endTime):''}</p></div><Link href={'/teacher/submissions/'+encodeURIComponent(e.id)} className="zx-status-pill shrink-0" data-period={e.isPublic?e.period:'private'}>{badge(e)}</Link></li>})}</ul>}
        </section>
        <section className={panel}><h2 className="font-bold text-slate-900">Việc cần xử lý</h2><div className="mt-3 space-y-3"><Link href="/classroom" className="flex items-center justify-between gap-3 rounded-xl border p-3"><div><p className="font-medium text-sm">Yêu cầu vào lớp</p><p className="text-xs text-slate-500">Duyệt thành viên mới</p></div><strong className="text-indigo-700">{metrics.pending}</strong></Link><div className="zx-live-progress"><div className="flex flex-wrap justify-between items-center gap-2"><p className="text-sm font-semibold">Tỉ lệ nộp bài Classroom đang mở</p><p className="zx-progress-value text-xl">{metrics.due_count?Math.round(100*metrics.submitted_count/metrics.due_count)+'%':'—'}</p></div><div className="zx-progress-track mt-2"><div style={{width:(metrics.due_count?Math.min(100,100*metrics.submitted_count/metrics.due_count):0)+'%'}}/></div><p className="mt-2 text-xs text-slate-500">{metrics.submitted_count}/{metrics.due_count} lượt giao cho học sinh đã nộp</p></div></div></section>
      </div>
      <section className={panel+" zx-recent-panel"}><div className="flex justify-between items-center gap-2"><h2 className="font-bold">Đề gần đây</h2><Link href="/teacher/exams" className="text-xs font-semibold text-indigo-600">Tất cả đề <ArrowUpRight size={13} className="inline"/></Link></div>
      {!current.recent.length?<p className="mt-4 text-sm text-slate-500">Chưa có đề thi.</p>:<ul className="mt-2 divide-y">{current.recent.map(e=><li className="flex flex-wrap items-center justify-between gap-3 py-3" key={e.id}><div className="min-w-0 flex-1"><p className="font-semibold break-words">{e.title}</p><p className="text-xs text-slate-500">{badge(e)} · {e.duration} phút · {e.submissions} bài nộp</p></div><div className="flex gap-2"><Link className="rounded-lg border px-3 py-2 text-xs font-semibold" href={'/teacher/edit/'+encodeURIComponent(e.id)}>Sửa đề</Link><Link className="rounded-lg bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700" href={'/teacher/submissions/'+encodeURIComponent(e.id)}>Bảng điểm</Link></div></li>)}</ul>}</section>
<div className="zx-metric-grid grid grid-cols-2 lg:grid-cols-4 gap-3">
        {([{label:'Đang làm trong lớp',value:metrics.active,sub:'Lượt Classroom còn thời gian',Icon:Activity},{label:'Bài nộp 7 ngày',value:metrics.weekly,sub:'Thi riêng và Classroom',Icon:ClipboardCheck},{label:'Điểm trung bình',value:metrics.avg_score===null?'—':metrics.avg_score.toFixed(2),sub:'Thang 10 · 7 ngày',Icon:GraduationCap},{label:'Tỉ lệ nộp bài',value:metrics.due_count?Math.round(100*metrics.submitted_count/metrics.due_count)+'%':'—',sub:metrics.submitted_count+'/'+metrics.due_count+' lượt giao đã nộp',Icon:BookOpen}]).map(({label,value,sub,Icon})=><div className={panel+" zx-metric"} key={label}><div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold text-slate-600">{label}</p><span className="zx-metric-icon"><Icon size={20}/></span></div><p className="mt-2 font-bold text-3xl tabular-nums text-slate-900">{value}</p><p className="mt-1 text-xs text-slate-500">{sub}</p></div>)}
      </div>
      
    </>}
  </main></div>;
}
