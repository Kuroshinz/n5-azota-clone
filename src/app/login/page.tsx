'use client';

import React, { useState, Suspense } from 'react';
import { invitePath } from '@/utils/examInvite';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BookOpen, Lock, Phone, ArrowRight, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { authRedirect } from '@/utils/authRedirect';

function LoginForm() {
  const searchParams = useSearchParams();
  const [join, setJoin] = useState(searchParams.get('join') === '1');
  const [entry, setEntry] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { login, user } = useAuth();
  const router = useRouter();
  const [pending,setPending]=useState('');
  const redirectUrl = pending || authRedirect(searchParams.get('redirect'));
  const code=redirectUrl.match(/^\/exam\/code\/([A-Z2-9]{4}-?[A-Z2-9]{4})\b/i)?.[1];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!identifier.trim()) {
      setError('Vui lòng nhập Số điện thoại hoặc Email');
      return;
    }
    if (!password) {
      setError('Vui lòng nhập mật khẩu');
      return;
    }

    setSubmitting(true);
    const result = await login(identifier.trim(), password);
    setSubmitting(false);

    if (result.success) {
      window.location.href = redirectUrl;
    } else {
      setError(result.error || 'Đăng nhập không thành công');
    }
  };

  return (
    <div className="zenox-workspace min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Brand */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-2.5 mb-2 group">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl zenox-primary group-hover:scale-105 transition">
              <BookOpen className="h-6 w-6" />
            </div>
            <span className="text-2xl font-black tracking-tight text-indigo-950">ZENOX EXAM</span>
          </Link>
          <h1 className="text-xl font-bold text-gray-900 mt-2">{join ? 'Vào phòng thi' : 'Đăng nhập tài khoản'}</h1>
          <p className="text-xs text-gray-500 mt-1">{join ? 'Dùng mã đề hoặc liên kết giáo viên đã gửi.' : 'Tạo đề, làm bài và lưu kết quả học tập.'}</p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-xl shadow-slate-200/50 p-6 sm:p-8">
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-bold">
            {[false, true].map(mode => (
              <button type="button" key={String(mode)} aria-pressed={join === mode} disabled={submitting}
                onClick={() => { setJoin(mode); setError(null); }}
                className={`rounded-lg py-2.5 ${join === mode ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'}`}>
                {mode ? 'Vào thi bằng mã' : 'Đăng nhập'}
              </button>
            ))}
          </div>
          {error && (
            <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500" />
              <div className="flex-1 font-medium">{error}</div>
            </div>
          )}

          {join ? (
            <form className="space-y-4" onSubmit={e => {
              e.preventDefault();
              const path = invitePath(entry);
              if (!path) {
                setError('Nhập mã 8 ký tự hoặc dán lời mời của một đề duy nhất.');
                return;
              }
              if(user){router.push(path);return;}
            setPending(path);
            setError(null);
            setJoin(false);
            router.replace('/login?redirect='+encodeURIComponent(path));
            }}>
              <label className="block text-sm font-semibold" htmlFor="exam-entry">Mã đề hoặc liên kết</label>
              <textarea rows={3} id="exam-entry" autoFocus autoComplete="off" spellCheck={false} value={entry}
                onChange={e => { setEntry(e.target.value); setError(null); }} placeholder="K7XM-RT8P hoặc dán lời mời vào đây"
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault(); e.currentTarget.form?.requestSubmit();
                } }}
                className="w-full rounded-xl border border-slate-200 px-4 py-3 text-base focus:ring-2 focus:ring-indigo-400" />
              {entry.trim() && <div className="flex items-center justify-between gap-2 text-xs">
                <span role="status" className="font-bold text-indigo-700">
                  {invitePath(entry)?.startsWith('/exam/code/') ? 'Mã đề ' + invitePath(entry)?.split('/').pop() : ''}
                </span>
                <button type="button" className="py-2 font-semibold text-gray-600" onClick={() => { setEntry(''); setError(null); document.getElementById('exam-entry')?.focus(); }}>Xóa nội dung</button>
              </div>}
              <button className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white hover:bg-indigo-700">Vào phòng thi</button>
              <p className="text-xs text-gray-500">Bạn cần đăng nhập để làm bài. Mã đề sẽ được giữ lại.</p>
            </form>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {redirectUrl.startsWith('/exam/') && <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
              <strong>{code ? 'Mã đề '+code : 'Đã nhận liên kết đề'}</strong>
              <p>Đăng nhập hoặc đăng ký để tiếp tục vào đề này.</p>
              <button type="button" className="mt-1 font-bold text-blue-700 underline" onClick={()=>{setEntry(code||redirectUrl);setJoin(true);setError(null)}}>Đổi mã đề</button>
            </div>}
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">
                Số điện thoại hoặc Email
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={identifier}
                  autoComplete="username"
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Ví dụ: 0988xxxxxx hoặc email@domain.com"
                  className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 pl-10 text-xs sm:text-sm font-medium text-gray-900 placeholder:text-gray-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  autoFocus
                />
                <Phone className="absolute left-3.5 top-3 h-4 w-4 text-gray-400" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-gray-700">
                  Mật khẩu
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition"
                >
                  Quên mật khẩu?
                </Link>
              </div>
              <div className="relative">
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu..."
                  className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 pl-10 text-xs sm:text-sm font-medium text-gray-900 placeholder:text-gray-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-gray-400" />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl zenox-primary px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-indigo-200 active:scale-98 transition disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang đăng nhập...</span>
                </>
              ) : (
                <>
                  <span>Đăng nhập ngay</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>)}

          <div className="mt-4 text-center"><Link href="/guide#ma-de" target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-indigo-700 underline">Hướng dẫn sử dụng cho người mới ↗</Link></div>
            <div className="mt-6 text-center text-xs text-gray-500">
            Chưa có tài khoản?{' '}
            <Link
              href={redirectUrl !== '/' ? `/register?redirect=${encodeURIComponent(redirectUrl)}` : '/register'}
              className="font-bold text-indigo-600 hover:text-indigo-800 transition"
            >
              Đăng ký tài khoản mới
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-slate-100">
          <div className="flex items-center gap-2 text-indigo-600 font-semibold text-sm">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Đang tải...</span>
          </div>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
