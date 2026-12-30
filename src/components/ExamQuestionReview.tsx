'use client';

import { duplicateQuestion } from '../utils/questionHistory';
import { auditQuestions, matchesQuestion } from '../utils/questionAudit';
import { useMemo, useState } from 'react';
import { BookOpen, Copy, Eye, ListChecks, Plus, Scale, Undo2, Redo2 } from 'lucide-react';
import type { Question } from '../types/exam';
import type { reviewExamQuestions } from '../utils/examReview';
import { QuestionCard } from './QuestionCard';
import { QuestionEditorCard } from './QuestionEditorCard';
import { GdptMatrixModal } from './GdptMatrixModal';

interface ExamQuestionReviewProps {
  questions: Question[];
  review: ReturnType<typeof reviewExamQuestions>;
  sourceChanged: boolean;
  onReplaceFromSource: () => void;
  onKeepReview: () => void;
  onChange: (questions: Question[]) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

export function ExamQuestionReview({
  questions,
  review,
  sourceChanged,
  onReplaceFromSource,
  onKeepReview,
  onChange,
  canUndo, canRedo, onUndo, onRedo,
}: ExamQuestionReviewProps) {
  const [keyPage, setKeyPage] = useState(0);
  const pageSize = 24;
  const lastPage = Math.max(0, Math.ceil(questions.length / pageSize) - 1);
  const page = Math.min(keyPage, lastPage);
  const [preview, setPreview] = useState(false);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [warningsOnly, setWarningsOnly] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const warnings = useMemo(() => auditQuestions(questions), [questions]);
  const warningCount = warnings.filter(list => list.length).length;
  const reset = () => {
    setQuery('');
    setType('all');
    setOnlyIssues(false);
    setWarningsOnly(false);
    setEditing(null);
  };
  const [matrixOpen, setMatrixOpen] = useState(false);

  const addQuestion = (index: number) => {
    const nextId = questions.reduce((highest, question) => Math.max(highest, question.id), 0) + 1;
    const question: Question = {
      id: nextId,
      type: 'multiple_choice',
      rawText: '',
      content: '',
      options: [{ key: 'A', content: '' }, { key: 'B', content: '' }],
      score: 1,
    };
    onChange([...questions.slice(0, index), question, ...questions.slice(index)]);
    reset();
    setPreview(false);
  };

  const moveQuestion = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= questions.length) return;
    const updated = [...questions];
    [updated[index], updated[target]] = [updated[target], updated[index]];
    onChange(updated);
  };

  const showOnlyIssues = !preview && onlyIssues && review.invalidCount > 0;
  const visible = questions.map((q, i) => preview || editing === q.id || (
    (!showOnlyIssues || review.issues[i].length > 0) &&
    (!warningsOnly || warnings[i].length > 0) &&
    (type === 'all' || (q.type ?? 'multiple_choice') === type) &&
    matchesQuestion(q, i, query)
  ));
  const count = visible.filter(Boolean).length;
  const toolButton = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50';

  return (
    <section aria-labelledby="exam-review-heading" className="min-w-0 rounded-2xl border border-slate-200 bg-white">
      <header className="space-y-3 border-b border-slate-200 px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="exam-review-heading" className="flex items-center gap-2 font-bold text-slate-900">
            <ListChecks className="h-5 w-5 text-emerald-800" aria-hidden="true" />
            Rà soát câu hỏi
          </h2>
          <p className="text-xs font-medium tabular-nums text-slate-600">
            {questions.length} câu · {review.totalScore.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} điểm
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onUndo && <button type="button" disabled={preview || !canUndo} onClick={() => { reset(); onUndo(); }} className={toolButton}>
            <Undo2 className="h-4 w-4" aria-hidden="true" /> Hoàn tác
          </button>}
          {onRedo && <button type="button" disabled={preview || !canRedo} onClick={() => { reset(); onRedo(); }} className={toolButton}>
            <Redo2 className="h-4 w-4" aria-hidden="true" /> Làm lại
          </button>}
          <button type="button" onClick={() => addQuestion(questions.length)} className={toolButton}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Thêm câu
          </button>
          <button type="button" onClick={() => setMatrixOpen(true)} disabled={questions.length === 0 || sourceChanged} className={toolButton}>
            <Scale className="h-4 w-4" aria-hidden="true" /> Phân bổ điểm
          </button>
          <button type="button" onClick={() => setPreview(!preview)} aria-pressed={preview} disabled={questions.length === 0} className={toolButton}>
            <Eye className="h-4 w-4" aria-hidden="true" /> {preview ? 'Quay lại chỉnh sửa' : 'Xem trước bài thi'}
          </button>
        </div>
        {!preview && questions.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input type="search" aria-label="Tìm câu hỏi" value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Nội dung, phương án hoặc #12"
                className="min-w-0 w-full flex-auto rounded-xl border border-slate-200 px-3 py-2 text-sm sm:w-48" />
              <select aria-label="Dạng câu hỏi" value={type} onChange={event => setType(event.target.value)}
                className="min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-sm">
                <option value="all">Mọi dạng câu</option>
                <option value="multiple_choice">Trắc nghiệm</option>
                <option value="true_false">Đúng / Sai</option>
                <option value="short_answer">Trả lời ngắn</option>
              </select>
              <button type="button" onClick={reset} className={toolButton}>Xóa bộ lọc</button>
            </div>
            <details className="zx-key-panel">
            <summary>Bảng đáp án · {questions.length} câu{review.invalidCount ? ' · ' + review.invalidCount + ' cần sửa' : ''}</summary>
            <div className="zx-key-grid">
              {questions.slice(page * pageSize, (page + 1) * pageSize).map((q, offset) => {
                const i = page * pageSize + offset;
                const invalid = review.issues[i].length > 0;
                return <div className="zx-key-cell" key={q.id} data-invalid={invalid}>
                  <button type="button" className="zx-key-link" onClick={() => {
                    reset(); setQuery('#' + (i+1));
                    requestAnimationFrame(() => document.getElementById('zx-review-row-'+i)?.scrollIntoView({block:'start'}));
                  }}>Câu {i+1}{invalid ? ' · Cần sửa' : ''}</button>
                  {q.type === 'true_false' ? <span>{q.subItems?.map(item => item.key + ') ' + (item.correctAnswer === true ? 'Đ' : item.correctAnswer === false ? 'S' : '—')).join('  ') || 'Thiếu ý'}</span>
                    : q.type === 'short_answer' ? <span>{q.acceptedAnswers?.filter(a=>a.trim()).join(' / ') || 'Chưa có đáp án'}</span>
                    : <select aria-label={'Đáp án nhanh câu '+(i+1)} disabled={sourceChanged}
                        value={q.correctAnswer ?? ''} onChange={event=>{
                          const key=q.options.find(o=>o.key===event.target.value)?.key;
                          onChange(questions.map((question,j)=>j===i ? {...question,correctAnswer:key} : question));
                        }}>
                        <option value="">Chưa chọn</option>
                        {q.options.map(o=><option key={o.key} value={o.key}>{o.key}</option>)}
                      </select>}
                </div>;
              })}
            </div>
            {lastPage>0 && <div className="zx-key-pages">
              <button type="button" className={toolButton} disabled={page===0} onClick={()=>setKeyPage(page-1)}>Trước</button>
              <span>Trang {page+1}/{lastPage+1}</span>
              <button type="button" className={toolButton} disabled={page===lastPage} onClick={()=>setKeyPage(page+1)}>Sau</button>
            </div>}
          </details>
          {(warningCount > 0 || warningsOnly) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-xs text-indigo-950">
                <span>{warningCount} câu có nội dung trùng cần đối chiếu. Bạn vẫn có thể xuất bản nếu không có lỗi.</span>
                <label className="flex items-center gap-2 font-bold">
                  <input type="checkbox" checked={warningsOnly} onChange={event => setWarningsOnly(event.target.checked)} />
                  Chỉ hiện cảnh báo
                </label>
              </div>
            )}
            <p role="status" className="text-xs font-medium text-slate-600">
              {count ? `Hiển thị ${count}/${questions.length} câu` : 'Không tìm thấy câu phù hợp.'}
            </p>
          </div>
        )}
      </header>

      <div className="space-y-4 p-4">
        {sourceChanged && (
          <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <p>Nguồn đã thay đổi. Chọn bộ câu hỏi sẽ dùng cho đề thi.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={toolButton} onClick={onReplaceFromSource}>Thay câu hỏi bằng nguồn mới</button>
              <button type="button" className={toolButton} onClick={onKeepReview}>Giữ câu đã chỉnh</button>
            </div>
          </div>
        )}
        {review.invalidCount > 0 && !preview && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <p>{review.invalidCount} câu cần sửa trước khi xuất bản.</p>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input type="checkbox" checked={onlyIssues} onChange={(event) => setOnlyIssues(event.target.checked)} />
              Chỉ hiện câu cần sửa
            </label>
          </div>
        )}
        {questions.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
            <BookOpen className="mx-auto mb-2 h-7 w-7 text-slate-400" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-800">Chưa có câu hỏi</p>
            <p className="mt-1 text-xs text-slate-600">Tải tệp đề, dán văn bản bắt đầu bằng “Câu 1:” hoặc thêm câu thủ công.</p>
          </div>
        )}
        {questions.map((question, index) => {
          const issues = review.issues[index];
          if (!visible[index]) return null;
          return preview ? (
            <QuestionCard key={question.id} displayNumber={index + 1} question={question} readOnly />
          ) : (
            <div key={question.id} id={'zx-review-row-'+index} className="space-y-2 scroll-mt-24"
              onFocus={() => setEditing(question.id)}
              onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setEditing(null); }}>
              {warnings[index].length > 0 && (
                <ul className="rounded-xl bg-indigo-50 p-3 text-xs font-medium text-indigo-900">
                  {warnings[index].map(note => <li key={note}>{note}</li>)}
                </ul>
              )}
              {issues.length > 0 && (
                <ul className="list-disc rounded-lg bg-amber-50 py-2 pl-7 pr-3 text-xs text-amber-950">
                  {issues.map((issue) => <li key={issue}>{issue}</li>)}
                </ul>
              )}
              <div className="flex justify-end">
                <button type="button" disabled={sourceChanged}
                  aria-label={'Nhân bản câu ' + (index + 1)} onClick={() => { reset(); onChange(duplicateQuestion(questions, index)); }}
                  className={toolButton}><Copy className="h-4 w-4" aria-hidden="true" /> Nhân bản</button>
              </div>
              <QuestionEditorCard
                question={question}
                displayNumber={index + 1}
                onChange={(updated) => onChange(questions.map((item, i) => i === index ? updated : item))}
                onDelete={() => onChange(questions.filter((_, i) => i !== index))}
                onInsertBelow={() => addQuestion(index + 1)}
                onMoveUp={() => moveQuestion(index, -1)}
                onMoveDown={() => moveQuestion(index, 1)}
                isFirst={index === 0}
                isLast={index === questions.length - 1}
              />
            </div>
          );
        })}
      </div>
      <GdptMatrixModal isOpen={matrixOpen} onClose={() => setMatrixOpen(false)} questions={questions} onApplyMatrix={onChange} />
    </section>
  );
}
