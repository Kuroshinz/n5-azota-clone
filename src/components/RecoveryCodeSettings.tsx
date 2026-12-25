'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, KeyRound } from 'lucide-react';

export function RecoveryCodeSettings({userId}:{userId:string}) {
  const alive=useRef(false);
  const expectedHeaders={'x-zenox-expected-user':userId};
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState('Đang kiểm tra trạng thái mã…');

  useEffect(() => {
    alive.current=true;
    const controller = new AbortController();
    fetch('/api/auth/recovery-code', { signal: controller.signal,cache:'no-store',headers:expectedHeaders })
      .then(async (response) => {
        const data = await response.json();
        if(controller.signal.aborted)return;
        if (!response.ok) {
          setStatus(data.error||'Chưa kiểm tra được trạng thái mã.');
          return;
        }
        setStatus(data.createdAt
          ? 'Đang có mã dự phòng chưa sử dụng.'
          : 'Tài khoản chưa có mã dự phòng khả dụng.');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('Chưa kiểm tra được trạng thái mã.');
      });
    return () => {alive.current=false;controller.abort();};
  }, [userId]);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    setWorking(true);
    setError('');
    try {
      const result = await fetch('/api/auth/recovery-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json',...expectedHeaders },
        body: JSON.stringify({ currentPassword: password }),
      });
      const data = await result.json();
      if(!alive.current)return;
      if (!result.ok || typeof data.code !== 'string') {
        if(result.status===409||result.status===401){setCode('');setPassword('');}
        setError(data.error || 'Chưa tạo được mã dự phòng.');
        return;
      }
      setPassword('');
      setCode(data.code);
      setStatus('Đang có mã dự phòng chưa sử dụng.');
    } catch {
      setError('Không kết nối được máy chủ. Hãy thử lại.');
    } finally {
      setWorking(false);
    }
  }

  async function download() {
    if(working||!code)return;
    setWorking(true);setError('');
    try {
      const result=await fetch('/api/auth/recovery-code',{cache:'no-store',headers:expectedHeaders});
      const data=await result.json();
      if(!alive.current)return;
      if(!result.ok||!data.createdAt){
        if(result.status===409||result.status===401||result.ok)setCode('');
        setError(data.error||'Mã không còn khả dụng. Hãy tạo mã mới.');
        return;
      }
      const contents = new Blob([
      `Zenox Exam — Mã dự phòng dùng một lần\n\n${code}\n\n`,
      'Dùng mã này ở mục Quên mật khẩu. Giữ tệp ở nơi riêng tư.\n',
    ], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(contents);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'zenox-exam-ma-du-phong.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    }catch{if(alive.current)setError('Chưa xác minh được tài khoản. Hãy thử lại.');}
    finally{if(alive.current)setWorking(false);}
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6" aria-labelledby="recovery-title">
      <h2 id="recovery-title" className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <KeyRound className="h-5 w-5 text-emerald-800" aria-hidden="true" /> Mã dự phòng
      </h2>
      <p className="mt-2 text-sm text-slate-600">Tải mã và giữ ở nơi riêng tư để đặt lại mật khẩu. Mã chỉ dùng được một lần. Tạo mã mới sẽ hủy mã cũ.</p>
      <p role="status" className="mt-2 text-sm font-semibold text-emerald-900">{status}</p>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={generate}>
        <label className="grid flex-1 gap-1 text-sm font-semibold text-slate-800">
          Mật khẩu hiện tại
          <input type="password" autoComplete="current-password" required maxLength={512} value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 font-normal" />
        </label>
        <button type="submit" disabled={working} className="zenox-primary rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60">
          {working ? 'Đang xác minh…' : 'Tạo mã dự phòng'}
        </button>
      </form>
      {error && <p className="mt-3 text-sm text-rose-800" role="alert">{error}</p>}
      {code && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <code className="block break-all text-sm font-semibold text-emerald-950">{code}</code>
          <button type="button" onClick={download} disabled={working} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-emerald-900">
            <Download className="h-4 w-4" aria-hidden="true" /> Tải tệp .txt
          </button>
          <button type="button" onClick={() => setCode('')} className="ml-3 mt-3 text-sm font-semibold text-emerald-900 underline">
            Ẩn mã
          </button>
        </div>
      )}
    </section>
  );
}
