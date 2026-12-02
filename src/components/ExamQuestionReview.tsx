'use client';

import { useState } from 'react';
import { BookOpen, Eye, ListChecks, Plus, Scale } from 'lucide-react';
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
}

export function ExamQuestionReview({
  questions,
  review,
  sourceChanged,
  onReplaceFromSource,
  onKeepReview,
  onChange,
}: ExamQuestionReviewProps) {
  const [preview, setPreview] = useState(false);
  const [onlyIssues, setOnlyIssues] = useState(false);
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
    setOnlyIssues(false);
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
          if (showOnlyIssues && issues.length === 0) return null;
          return preview ? (
            <QuestionCard key={question.id} displayNumber={index + 1} question={question} readOnly />
          ) : (
            <div key={question.id} className="space-y-2">
              {issues.length > 0 && (
                <ul className="list-disc rounded-lg bg-amber-50 py-2 pl-7 pr-3 text-xs text-amber-950">
                  {issues.map((issue) => <li key={issue}>{issue}</li>)}
                </ul>
              )}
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
