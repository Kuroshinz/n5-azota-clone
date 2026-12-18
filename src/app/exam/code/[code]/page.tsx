import Link from 'next/link';
import { redirect } from 'next/navigation';
import { prisma, isDatabaseConfigured } from '@/server/prisma';
import { listExams } from '@/storage/examStorage';
import { normalizeExamCode, resolveExamCode } from '@/utils/examCode';

export const dynamic = 'force-dynamic';

export default async function ExamCodePage({params}: {params:{code:string}}) {
  const code = normalizeExamCode(params.code);
  let id: string | null = null;
  let failed = false;
  if (code) {
    try {
      if(!isDatabaseConfigured&&process.env.NODE_ENV==='production')throw new Error('Exam database unavailable');
      const rows = isDatabaseConfigured ? await prisma.exam.findMany({select:{id:true}}) : listExams();
      id = resolveExamCode(rows.map(row => row.id),code);
    } catch { failed = true; }
  }
  if (id) redirect('/exam/' + encodeURIComponent(id));
  return <main className="min-h-screen flex items-center justify-center p-5">
    <section className="bg-white border border-indigo-100 rounded-3xl p-8 max-w-md text-center shadow-sm">
      <h1 className="font-bold text-xl text-indigo-950">{failed ? 'Chưa kết nối được máy chủ' : 'Không tìm thấy mã đề'}</h1>
      <p className="text-sm text-slate-600 mt-3">{failed ? 'Vui lòng thử lại sau.' : 'Kiểm tra mã đề hoặc dùng liên kết giáo viên đã chia sẻ.'}</p>
      <Link href="/login?join=1" className="mt-6 inline-block rounded-xl bg-indigo-600 text-white px-5 py-3 font-semibold">Nhập lại mã đề</Link>
    </section>
  </main>;
}
