'use client';
import {ZenoxMark} from '@/components/ZenoxBrand';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Home, Settings, LogOut, BookOpen, Plus, History, Shield, ChevronRight, LogIn, UsersRound, LayoutDashboard, Moon, Sun, ClipboardList, BookOpenCheck, MoreHorizontal } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import Snowfall from './Snowfall';

function section(path: string) {
  if(path === '/') return 'Trang chủ';
  if(path==='/teacher/dashboard') return 'Tổng quan giáo viên';
  if (path === '/classroom') return 'Lớp học';
  if (path === '/admin') return 'Quản trị hệ thống';
  if (path === '/guide') return 'Hướng dẫn sử dụng';
  if (path === '/settings') return 'Cài đặt tài khoản';
  if (path === '/teacher/create') return 'Tạo đề mới';
  if (path.startsWith('/teacher/edit/')) return 'Chỉnh sửa đề';
  if (path.startsWith('/teacher/submissions/')) return 'Bảng điểm';
  if (path.endsWith('/leaderboard')) return 'Xếp hạng';
  return 'Quản lý đề';
}

export function Workspace({children}: {children: React.ReactNode}) {
  const path = usePathname() || '/';
  const router = useRouter();
  const { user, logout, loading,sessionUnavailable,classroomRole,classroomRoleUnavailable,refreshClassroomRole } = useAuth();
  const teacher=classroomRole==='teacher';
  const teacherRoute=path.startsWith('/teacher/');
  const onboarding=!!user&&classroomRole===null&&!['/classroom','/login','/register','/forgot-password','/settings','/admin','/guide'].includes(path)&&!path.startsWith('/exam/');
  const rejectedTeacher=!!user&&classroomRole==='student'&&teacherRoute;
  useEffect(()=>{if(onboarding||rejectedTeacher)router.replace('/classroom');},[onboarding,rejectedTeacher,router]);
  const [compact, setCompact] = useState(false);
  const [darkManagement,setDarkManagement]=useState(false);
  const [hash,setHash]=useState('');
 const [mobileMore,setMobileMore]=useState(false);
 useEffect(()=>setMobileMore(false),[path]);
 useEffect(()=>{if(!mobileMore)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setMobileMore(false)}; window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[mobileMore]);
  const history=path==='/'&&hash==='#history';
  const student=classroomRole==='student';
  const classJoin=path==='/classroom'&&hash==='#classroom-join';
  useEffect(() => {
    try { setCompact(localStorage.getItem('zenox:compact') === '1'); setDarkManagement(localStorage.getItem('zenox:management-theme')==='dark'); } catch {}
  }, []);
  useEffect(() => {
    const sync = () => setHash(location.hash);
    sync();
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate',sync);
    return () => {window.removeEventListener('hashchange', sync);window.removeEventListener('popstate',sync);};
  }, [path]);

  if (path==='/guide'&&!user) return <div className="min-h-screen bg-slate-50">{children}</div>;
  if (['/login','/register','/forgot-password'].includes(path)) return <div className="zx-auth"><Snowfall/>{children}</div>;
  if (path.endsWith('/print') && (!teacherRoute||teacher)) return <>{children}</>;
  const result = path.includes('/result/');
  if (path.startsWith('/exam/') && !path.endsWith('/leaderboard') && !result)
    return <div className="zx-focus">{children}</div>;

  const items = [
    { href:'/', title:'Trang chủ', label:'Trang chủ', icon:Home, active:path === '/' && !history },
    ...(teacher?[{href:'/teacher/dashboard',title:'Tổng quan giáo viên',label:'Tổng quan',icon:LayoutDashboard,active:path==='/teacher/dashboard'},
      { href:'/teacher/exams', title:'Kho đề', label:'Kho đề', icon:BookOpen, active:path.startsWith('/teacher/') && path !== '/teacher/create' && path !== '/teacher/dashboard' },
      { href:'/classroom',title:'Lớp học',label:'Lớp học',icon:UsersRound,active:path==='/classroom'},
      { href:'/teacher/create', title:'Tạo đề mới', label:'Tạo đề mới', icon:Plus, active:path === '/teacher/create' }]:[]),
    ...(student?[{href:'/classroom',title:'Bài được giao',label:'Bài được giao',icon:ClipboardList,active:path==='/classroom'&&!classJoin},
      {href:'/classroom#classroom-join',title:'Lớp của tôi',label:'Lớp của tôi',icon:UsersRound,active:classJoin}]:[]),
    ...(user&&!teacher&&!student?[{href:'/classroom',title:'Classroom',label:'Classroom',icon:UsersRound,active:path==='/classroom'}]:[]),
    { href:'/#history', title:'Lịch sử', label:'Lịch sử', icon:History, active:history || result },
    ...(user?.role === 'ADMIN' || user?.role === 'OWNER' ? [{ href:'/admin', title:'Quản trị', label:'Quản trị', icon:Shield, active:path === '/admin' }] : []),
    { href:'/guide', title:'Hướng dẫn sử dụng', label:'Hướng dẫn', icon:BookOpenCheck, active:path==='/guide' },
    { href:'/settings', title:'Cài đặt', label:'Cài đặt', icon:Settings, active:path === '/settings' }
  ];
  const mobilePrimary=new Set(teacher?['/','/teacher/exams','/classroom','/teacher/create']:student?['/','/classroom','/classroom#classroom-join','/#history']:['/','/classroom','/#history']);
 function toggle() {
    setCompact(!compact);
    try { localStorage.setItem('zenox:compact', compact ? '0' : '1'); } catch {}
  }
  return (
    <div className={'zd zx-inner' + (compact ? ' small' : '')} data-zx-theme={darkManagement?'dark':undefined}>
      <Snowfall/>
      <nav className="zd-side" data-mobile-more={mobileMore?'open':undefined} aria-label="Điều hướng chính">
        <button className="zd-brand" aria-label="Thu gọn hoặc mở rộng menu" aria-expanded={!compact} onClick={toggle}>
          <ZenoxMark/><span className="zx-brand-text"><strong>Zenox<span>Exam</span></strong><small>{teacher?'Không gian giáo viên':student?'Không gian học sinh':'Tài khoản ZenoxExam'}</small></span><span className="zx-brand-collapse" aria-hidden="true">«</span>
        </button>
        <span className="zd-nav-label" aria-hidden="true">{teacher?'Giảng dạy':student?'Học tập':'Điều hướng'}</span>
        {items.map(({href, title, label, icon:Icon, active}) =>
          <React.Fragment key={href}>{href==='/#history'&&<span className="zd-nav-label" aria-hidden="true">Theo dõi</span>}<Link href={href} title={title} aria-label={title} aria-current={active ? 'page' : undefined} data-mobile-extra={!mobilePrimary.has(href)?'true':undefined}
            onClick={e => {
              if(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            setMobileMore(false);
              if(path==='/classroom'&&student&&(href==='/classroom'||href==='/classroom#classroom-join')){
                e.preventDefault();
                const target=href.endsWith('#classroom-join')?'classroom-join':'classroom-assigned';
                window.history.pushState(null,'',href);
                window.dispatchEvent(new Event('hashchange'));
                document.getElementById(target)?.scrollIntoView({block:'start'});
                return;
              }
              if (path !== '/' || (href !== '/' && href !== '/#history')) return;
              e.preventDefault();
              if (href === '/') {
                window.history.pushState(null, '', '/');
                window.scrollTo({top:0});
              } else if (location.hash !== '#history') location.hash = 'history';
              window.dispatchEvent(new Event('hashchange'));
            }}
            className={(active ? 'zd-on ' : '') + (href === '/settings' ? 'zd-foot' : '')}>
            <Icon size={20} aria-hidden="true"/><span>{label}</span>
          </Link></React.Fragment>)}
        {<button data-mobile-extra="true" title={darkManagement?'Giao diện sáng':'Giao diện tối'} aria-label={darkManagement?'Giao diện sáng':'Giao diện tối'} onClick={()=>{setDarkManagement(!darkManagement);try{localStorage.setItem('zenox:management-theme',darkManagement?'light':'dark')}catch{}}}>{darkManagement?<Sun size={20}/>:<Moon size={20}/>}<span>{darkManagement?'Giao diện sáng':'Giao diện tối'}</span></button>}
        {!loading && !(sessionUnavailable&&!user) && (user ? <button data-mobile-extra="true" title="Đăng xuất" aria-label="Đăng xuất" onClick={async () => {if(await logout()) router.replace('/login')}}><LogOut size={20}/><span>Đăng xuất</span></button>
          : <Link data-mobile-extra="true" href="/login" title="Đăng nhập" aria-label="Đăng nhập"><LogIn size={20}/><span>Đăng nhập</span></Link>)}
        <button type="button" className="zx-mobile-more" aria-label="Menu khác" aria-expanded={mobileMore} onClick={()=>setMobileMore(v=>!v)}><MoreHorizontal size={20}/><span>Thêm</span></button>
 {user&&<div className="zd-profile"><span className="zd-profile-avatar" aria-hidden="true">{user.fullName?.trim().slice(0,1).toUpperCase()||'U'}</span><span className="zd-profile-info"><strong>{user.fullName}</strong><small>{teacher?'Giáo viên':student?'Học sinh':'Tài khoản'}</small></span></div>}
      <p className="zx-dev-credit">Dev by Zenox Development</p>
      </nav>
      {onboarding||rejectedTeacher?<div className="p-6" role="status">Đang chuyển tới Classroom…</div>:user&&classroomRole===undefined&&!['/classroom','/admin','/settings','/guide'].includes(path)&&!path.startsWith('/exam/')?<div className="p-6" role="status">{classroomRoleUnavailable?<><p>Chưa xác nhận được vai trò tài khoản.</p><button className="zenox-primary rounded-lg px-4 py-2 mt-2" onClick={()=>void refreshClassroomRole()}>Thử lại</button></>:'Đang xác nhận vai trò…'}</div>:children}
    </div>
  );
}

export function Navbar({examTitle,sectionLabel}: {examTitle?:string; sectionLabel?:string; showLinks?:boolean}) {
  const path = usePathname() || '/';
  const {user,loading,sessionUnavailable} = useAuth();
  return <nav aria-label="Vị trí hiện tại" className="zx-bar">
    <Link href="/" aria-label="Zenox Exam"><ZenoxMark className="zx-header-mark"/><span>ZenoxExam</span></Link>
    <ChevronRight size={15}/>
    <strong>{sectionLabel || section(path)}</strong>
    {examTitle && <span className="zx-caption">{examTitle}</span>}
    {!loading&&!(sessionUnavailable&&!user)&&<Link className="zx-account" href={user ? '/settings' : '/login'} aria-label={user ? 'Tài khoản' : 'Đăng nhập'}>{user?.fullName?.slice(0,1) || <LogIn size={18}/>}</Link>}
  </nav>;
}
