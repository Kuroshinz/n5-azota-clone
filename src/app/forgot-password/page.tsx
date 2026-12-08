'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { KeyRound } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [done, setDone] = useState(false);

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    setError('');
    const data = new FormData(event.currentTarget);
    if (data.get('newPassword') !== data.get('confirmation')) {
      setError('Hai mật khẩu không trùng nhau.');
      return;
    }
    setWorking(true);
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: data.get('phone'),
          recoveryCode: data.get('recoveryCode'),
          newPassword: data.get('newPassword'),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setError(result.error || 'Chưa đặt lại được mật khẩu.');
        return;
      }
      setDone(true);
    } catch {
      setError('Không kết nối được máy chủ. Hãy thử lại.');
    } finally {
      setWorking(false);
    }
  }

  const inputStyle = 'mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-normal';

  return (
    <main className="zenox-workspace flex min-h-screen items-center justify-center p-4">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 sm:p-9">
        <span className="zenox-brand-icon"><KeyRound className="h-5 w-5" aria-hidden="true" /></span>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">Đặt lại mật khẩu</h1>
        {done ? (
          <p className="mt-3 text-sm text-emerald-800" role="status">Mật khẩu đã được cập nhật. Hãy đăng nhập lại.</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-slate-600">Nhập số điện thoại đã đăng ký và mã dự phòng trong tệp Zenox Exam đã tải từ Cài đặt.</p>
            <form onSubmit={resetPassword} className="mt-6 space-y-4">
              <label className="block text-sm font-semibold">Số điện thoại đã đăng ký
                <input name="phone" type="tel" autoComplete="tel" required maxLength={32} className={inputStyle} />
              </label>
              <label className="block text-sm font-semibold">Mã dự phòng dùng một lần
                <input name="recoveryCode" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={64} className={inputStyle} />
              </label>
              <label className="block text-sm font-semibold">Mật khẩu mới
                <input name="newPassword" type="password" autoComplete="new-password" required minLength={8} className={inputStyle} />
              </label>
              <label className="block text-sm font-semibold">Nhập lại mật khẩu
                <input name="confirmation" type="password" autoComplete="new-password" required minLength={8} className={inputStyle} />
              </label>
              {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
              <button type="submit" disabled={working} className="zenox-primary w-full rounded-xl px-4 py-3 font-semibold disabled:opacity-60">
                {working ? 'Đang xác minh…' : 'Đặt lại mật khẩu'}
              </button>
            </form>
            <p className="mt-4 text-sm text-slate-600">Nếu chưa tạo mã hoặc đã mất tệp, hãy liên hệ quản trị viên.</p>
          </>
        )}
        <Link href="/login" className="mt-5 inline-block text-sm font-semibold text-emerald-800 underline">Quay lại đăng nhập</Link>
      </section>
    </main>
  );
}
