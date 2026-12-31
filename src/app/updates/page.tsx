import Link from 'next/link';
import {Bell,ArrowLeft,CheckCircle2} from 'lucide-react';
import {releaseNotes,releaseDate} from '@/utils/releaseNotes';
export const metadata={title:'Lịch sử cập nhật | ZenoxExam'};

export default function UpdatesPage(){
  return <main className="zx-release-page">
    <Link href="/" className="zx-release-back"><ArrowLeft size={17}/> Về ZenoxExam</Link>
    <header className="zx-release-header">
      <span className="zx-release-icon"><Bell size={25}/></span>
      <div><h1>Lịch sử cập nhật</h1><p>Những thay đổi đã được triển khai trên ZenoxExam, mới nhất ở trên.</p></div>
    </header>
    <div className="zx-release-timeline">
      {releaseNotes.map((release,i)=><article className="zx-release-card" key={release.id}>
        <div className="zx-release-date"><time dateTime={release.date}>{releaseDate(release.date)}</time><span>v{release.id}</span>{i===0&&<span className="zx-release-latest">Mới nhất</span>}</div>
        <h2>{release.title}</h2><p>{release.summary}</p>
        <ul>{release.changes.map(item=><li key={item}><CheckCircle2 size={17} aria-hidden="true"/><span>{item}</span></li>)}</ul>
      </article>)}
    </div>
  </main>;
}
