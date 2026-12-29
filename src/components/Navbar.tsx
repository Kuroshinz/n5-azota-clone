'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { GraduationCap, Home, Settings, LogOut, BookOpen, Plus, History, Shield, ChevronRight, LogIn, UsersRound, LayoutDashboard, Moon, Sun } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import Snowfall from './Snowfall';

function section(path: string) {
  if(path === '/') return 'Trang chủ';
  if(path==='/teacher/dashboard') return 'Tổng quan giáo viên';
  if (path === '/classroom') return 'Classroom';
  if (path === '/admin') return 'Quản trị hệ thống';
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
  const onboarding=!!user&&classroomRole===null&&!['/classroom','/login','/register','/forgot-password','/settings','/admin'].includes(path)&&!path.startsWith('/exam/');
  const rejectedTeacher=!!user&&classroomRole==='student'&&teacherRoute;
  useEffect(()=>{if(onboarding||rejectedTeacher)router.replace('/classroom');},[onboarding,rejectedTeacher,router]);
  const [compact, setCompact] = useState(false);
  const [darkManagement,setDarkManagement]=useState(false);
  const management=teacherRoute||path==='/classroom';
  const [history, setHistory] = useState(false);
  useEffect(() => {
    try { setCompact(localStorage.getItem('zenox:compact') === '1'); setDarkManagement(localStorage.getItem('zenox:management-theme')==='dark'); } catch {}
  }, []);
  useEffect(() => {
    const sync = () => setHistory(path === '/' && location.hash === '#history');
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [path]);

  if (['/login','/register','/forgot-password'].includes(path)) return <div className="zx-auth"><Snowfall/>{children}</div>;
  if (path.endsWith('/print') && (!teacherRoute||teacher)) return <>{children}</>;
  const result = path.includes('/result/');
  if (path.startsWith('/exam/') && !path.endsWith('/leaderboard') && !result)
    return <div className="zx-focus">{children}</div>;

  const items = [
    { href:'/', title:'Trang chủ', icon:Home, active:path === '/' && !history },
    ...(teacher?[{href:'/teacher/dashboard',title:'Tổng quan giáo viên',icon:LayoutDashboard,active:path==='/teacher/dashboard'},
      { href:'/teacher/exams', title:'Quản lý đề', icon:BookOpen, active:path.startsWith('/teacher/') && path !== '/teacher/create' && path !== '/teacher/dashboard' },
      { href:'/teacher/create', title:'Tạo đề mới', icon:Plus, active:path === '/teacher/create' }]:[]),
    ...(user ? [{href:'/classroom',title:'Classroom',icon:UsersRound,active:path==='/classroom'}] : []),
    { href:'/#history', title:'Lịch sử', icon:History, active:history || result },
    ...(user?.role === 'ADMIN' || user?.role === 'OWNER' ? [{ href:'/admin', title:'Quản trị', icon:Shield, active:path === '/admin' }] : []),
    { href:'/settings', title:'Cài đặt', icon:Settings, active:path === '/settings' }
  ];
  function toggle() {
    setCompact(!compact);
    try { localStorage.setItem('zenox:compact', compact ? '0' : '1'); } catch {}
  }
  return (
    <div className={'zd zx-inner' + (compact ? ' small' : '')} data-zx-theme={management&&darkManagement?'dark':undefined}>
      <Snowfall/>
      <nav className="zd-side" aria-label="Điều hướng chính">
        <button className="zd-brand" aria-label="Thu gọn hoặc mở rộng menu" aria-expanded={!compact} onClick={toggle}>
          <GraduationCap size={26}/><span>Zenox Exam</span><span>«</span>
        </button>
        {items.map(({href, title, icon:Icon, active}) =>
          <Link key={href} href={href} title={title} aria-label={title} aria-current={active ? 'page' : undefined}
            onClick={e => {
              if (path !== '/' || (href !== '/' && href !== '/#history') || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              if (href === '/') {
                window.history.pushState(null, '', '/');
                window.scrollTo({top:0});
              } else if (location.hash !== '#history') location.hash = 'history';
              window.dispatchEvent(new Event('hashchange'));
            }}
            className={(active ? 'zd-on ' : '') + (href === '/settings' ? 'zd-foot' : '')}>
            <Icon size={20}/><span>{title}</span>
          </Link>)}
        {management&&<button title={darkManagement?'Giao diện sáng':'Giao diện tối'} aria-label={darkManagement?'Giao diện sáng':'Giao diện tối'} onClick={()=>{setDarkManagement(!darkManagement);try{localStorage.setItem('zenox:management-theme',darkManagement?'light':'dark')}catch{}}}>{darkManagement?<Sun size={20}/>:<Moon size={20}/>}<span>{darkManagement?'Giao diện sáng':'Giao diện tối'}</span></button>}
        {!loading && !(sessionUnavailable&&!user) && (user ? <button title="Đăng xuất" aria-label="Đăng xuất" onClick={async () => {if(await logout()) router.replace('/login')}}><LogOut size={20}/><span>Đăng xuất</span></button>
          : <Link href="/login" title="Đăng nhập" aria-label="Đăng nhập"><LogIn size={20}/><span>Đăng nhập</span></Link>)}
      </nav>
      {onboarding||rejectedTeacher?<div className="p-6" role="status">Đang chuyển tới Classroom…</div>:user&&classroomRole===undefined&&!['/classroom','/admin','/settings'].includes(path)&&!path.startsWith('/exam/')?<div className="p-6" role="status">{classroomRoleUnavailable?<><p>Chưa xác nhận được vai trò tài khoản.</p><button className="zenox-primary rounded-lg px-4 py-2 mt-2" onClick={()=>void refreshClassroomRole()}>Thử lại</button></>:'Đang xác nhận vai trò…'}</div>:children}
    </div>
  );
}

export function Navbar({examTitle,sectionLabel}: {examTitle?:string; sectionLabel?:string; showLinks?:boolean}) {
  const path = usePathname() || '/';
  const {user,loading,sessionUnavailable} = useAuth();
  return <nav aria-label="Vị trí hiện tại" className="zx-bar">
    <Link href="/" aria-label="Zenox Exam"><GraduationCap size={23}/><span>Zenox Exam</span></Link>
    <ChevronRight size={15}/>
    <strong>{sectionLabel || section(path)}</strong>
    {examTitle && <span className="zx-caption">{examTitle}</span>}
    {!loading&&!(sessionUnavailable&&!user)&&<Link className="zx-account" href={user ? '/settings' : '/login'} aria-label={user ? 'Tài khoản' : 'Đăng nhập'}>{user?.fullName?.slice(0,1) || <LogIn size={18}/>}</Link>}
  </nav>;
}
