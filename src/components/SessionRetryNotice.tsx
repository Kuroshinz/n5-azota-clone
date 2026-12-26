'use client';

export function SessionRetryNotice({onRetry,description='Hãy kiểm tra kết nối và thử lại. Chưa tải dữ liệu để tránh nhầm tài khoản.'}:{onRetry:()=>void;description?:string}){
  return <main className="mx-auto mt-10 max-w-md px-4">
    <div className="space-y-3 rounded-2xl border border-amber-200 bg-white p-5 text-center shadow-sm">
      <h1 className="text-lg font-bold text-slate-900">Chưa xác nhận được phiên đăng nhập</h1>
      <p role="alert" className="text-sm text-slate-600">{description}</p>
      <button type="button" className="zenox-primary rounded-xl px-4 py-2 text-sm font-semibold" onClick={onRetry}>Thử lại kết nối</button>
    </div>
  </main>;
}
