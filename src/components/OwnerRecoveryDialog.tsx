'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, KeyRound, X } from 'lucide-react';

interface OwnerRecoveryDialogProps {
  target: { id: string; fullName: string; phone: string };
  onClose: () => void;
  request: (url:string,init?:RequestInit)=>Promise<Response>;
  confirmDownload:()=>Promise<boolean>;
}

export function OwnerRecoveryDialog({ target, onClose, request, confirmDownload }: OwnerRecoveryDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [issued, setIssued] = useState<{ code: string; expiresAt: string } | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working || issued) return;
    const form = event.currentTarget;
    const currentPassword = new FormData(form).get('currentPassword');
    setWorking(true);
    setError('');
    try {
      const response = await request('/api/admin/recovery-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetId: target.id, currentPassword }),
      });
      const data = await response.json();
      if (!response.ok || typeof data.code !== 'string' || typeof data.expiresAt !== 'string') {
        setError(data.error || 'Chưa cấp được mã.');
        return;
      }
      setIssued({ code: data.code, expiresAt: data.expiresAt });
      form.reset();
    } catch {
      setError('Không kết nối được máy chủ. Hãy thử lại.');
    } finally {
      setWorking(false);
    }
  }

  async function download() {
    if (!issued || downloaded || working) return;
    setWorking(true);
    if(!await confirmDownload()){setWorking(false);return;}
    setWorking(false);
    const file = new Blob([
      `Zenox Exam — Mã dự phòng dùng một lần\n\n${issued.code}\n\n`,
      `Hết hạn: ${new Date(issued.expiresAt).toLocaleString('vi-VN')}\n`,
      'Nhập số điện thoại đã đăng ký và mã này tại mục Quên mật khẩu. Giữ tệp riêng tư.\n',
    ], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'zenox-exam-ma-du-phong.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    setDownloaded(true);
    setIssued({ ...issued, code: '' });
  }

  return (
    <dialog ref={dialog} aria-labelledby="owner-recovery-title"
      onCancel={(event) => { event.preventDefault(); if (!working) onClose(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/60 sm:p-6">
      <div className="flex justify-between gap-4">
        <h2 id="owner-recovery-title" className="flex items-center gap-2 text-lg font-bold">
          <KeyRound className="h-5 w-5 text-emerald-800" aria-hidden="true" /> Cấp mã dự phòng
        </h2>
        <button type="button" onClick={onClose} disabled={working} aria-label="Đóng" className="rounded-lg p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-60">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-3 text-sm font-semibold">{target.fullName} · {target.phone}</p>
      {!issued ? (
        <form onSubmit={issue} className="mt-4 space-y-3">
          <p className="text-sm text-slate-600">Mã mới thay thế mã cũ, hết hạn sau 30 phút và chỉ dùng được một lần. Chỉ giao mã sau khi đã xác minh đúng chủ tài khoản.</p>
          <label className="grid gap-1 text-sm font-semibold">
            Mật khẩu hiện tại của Owner
            <input name="currentPassword" type="password" autoComplete="current-password" required maxLength={512}
              className="rounded-xl border border-slate-300 px-3 py-2 font-normal" />
          </label>
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          <button type="submit" disabled={working} className="zenox-primary rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60">
            {working ? 'Đang xác minh…' : 'Xác nhận cấp mã mới'}
          </button>
        </form>
      ) : (
        <div role="status" className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
          <p>Hết hạn lúc {new Date(issued.expiresAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}.</p>
          {downloaded ? <p>Đã gửi yêu cầu tải tệp. Mã đã được ẩn.</p> : (
            <>
              <code className="block break-all font-semibold">{issued.code}</code>
              <button type="button" onClick={download} disabled={working} className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-2 font-semibold">
                <Download className="h-4 w-4" aria-hidden="true" /> Tải mã .txt
              </button>
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
