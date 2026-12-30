'use client';
import Link from 'next/link';
import {useState} from 'react';
import {BookOpen,Copy,ArrowRight} from 'lucide-react';
import {Navbar} from '@/components/Navbar';
import {useAuth} from '@/context/AuthContext';
import {guideTopics,guideExamSample,type GuideTopic} from '@/utils/newUserGuide';

const groups: {title:string;topics:GuideTopic[]}[]=[
  {title:'Bắt đầu',topics:['account','quick']},
  {title:'Dành cho giáo viên',topics:['teacher','author','format','library','classroomTeacher']},
  {title:'Dành cho học sinh',topics:['classroomStudent','attempt']}
];

export default function GuidePage(){
  const {user,classroomRole}=useAuth();
  const [copyStatus,setCopyStatus]=useState('');
  const admin=user?.role==='ADMIN'||user?.role==='OWNER';
  const sections=[groups[0],...(classroomRole==='student'?[groups[2],groups[1]]:[groups[1],groups[2]]),...admin?[{title:'Dành cho quản trị viên',topics:['moderation'] as GuideTopic[]}]:[]];
  return <div className="min-h-screen pb-12"><Navbar sectionLabel="Hướng dẫn sử dụng"/>
    <main className="zx-guide-page mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="zx-page-heading flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="font-bold">Hướng dẫn sử dụng</h1><p className="mt-1 text-sm text-slate-600">Bắt đầu học tập và giảng dạy trên ZenoxExam.</p></div>
        {!user&&<Link className="rounded-xl bg-indigo-600 px-4 py-2.5 font-semibold text-white" href="/login">Đăng nhập <ArrowRight size={15} className="inline"/></Link>}
      </header>
      <div className="zx-guide-layout">
        <nav aria-label="Mục lục hướng dẫn" className="zx-guide-toc">
          {sections.map(group=><div key={group.title}><p>{group.title}</p>{group.topics.map(key=><a key={key} href={'#'+guideTopics[key].id}>{guideTopics[key].title}</a>)}</div>)}
        </nav>
        <div className="min-w-0 space-y-5">
          {sections.map(group=><section key={group.title} className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-bold"><BookOpen size={18} aria-hidden="true"/> {group.title}</h2>
            {group.topics.map(key=>{
              const item=guideTopics[key];
              return <article className="zx-guide-article" id={item.id} key={key}>
                <h3 className="text-base font-bold">{item.title}</h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">{item.steps.map(step=><li key={step}>{step}</li>)}</ol>
                {key==='format'&&<div className="mt-4 rounded-xl border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">Mẫu đề Vật lí để nhập thử</strong><button type="button" onClick={async()=>{
                    try{await navigator.clipboard.writeText(guideExamSample);setCopyStatus('Đã sao chép mẫu đề.')}catch{setCopyStatus('Chưa sao chép được. Hãy chọn và sao chép văn bản bên dưới.')}
                  }} className="zx-guide-link flex items-center gap-1"><Copy size={15} aria-hidden="true"/> Sao chép mẫu</button></div>
                  <p role="status" className="text-xs">{copyStatus}</p>
                  <pre className="zx-guide-sample mt-2">{guideExamSample}</pre>
                </div>}
                {user&&'action' in item&&((item.audience==='teacher'&&classroomRole==='teacher')||(item.audience==='student'&&classroomRole==='student')||(item.audience==='admin'&&admin))&&<Link className="zx-guide-link mt-3 inline-block" href={item.action.href}>{item.action.label} <ArrowRight size={14} className="inline"/></Link>}
              </article>;
            })}
          </section>)}
        </div>
      </div>
    </main>
  </div>;
}
