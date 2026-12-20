'use client';

import React, { useState, useEffect, useRef } from 'react';
import { examScheduleError, fromLocalDateTime, toLocalDateTime } from '../utils/examSettings';
import { ExamSettings, DEFAULT_EXAM_SETTINGS } from '../types/exam';
import {
  Settings,
  ShieldCheck,
  BookOpen,
  Lock,
  Clock,
  Shuffle,
  Eye,
  AlertTriangle,
  X,
  Check,
  Loader2,
} from 'lucide-react';

interface ExamSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ExamSettings;
  onSaveSettings: (newSettings: ExamSettings) => void | Promise<void>;
}

export const ExamSettingsModal: React.FC<ExamSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSaveSettings,
}) => {
  const [localSettings, setLocalSettings] = useState<ExamSettings & {removePin?:boolean}>(settings);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  useEffect(() => {
    if (isOpen) {
      setLocalSettings(settings || DEFAULT_EXAM_SETTINGS);
      setError('');
    }
  }, [settings, isOpen]);

  if (!isOpen) return null;

  const handleSave = async () => {
    if (pending.current) return;
    const issue = examScheduleError(localSettings);
    if (issue) { setError(issue); return; }
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      await onSaveSettings(localSettings);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa xác nhận được cấu hình. Vui lòng thử lại.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div role="dialog" aria-modal="true" aria-label="Cấu hình đề thi" className="relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-100 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Cấu hình Đề thi & Giám sát</h2>
              <p className="text-xs text-gray-500">Tùy chỉnh chế độ ôn tập, mật khẩu, thời gian và chống gian lận</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body content */}
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
          <fieldset disabled={saving} className="min-w-0 p-4 sm:p-6 space-y-6">
          {/* Section 1: Practice vs Proctoring mode toggle */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
              1. Chế độ làm bài
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Practice Mode Card */}
              <button
                type="button"
                onClick={() => setLocalSettings({ ...localSettings, enableProctoring: false })}
                className={`flex flex-col text-left p-4 rounded-xl border-2 transition ${
                  !localSettings.enableProctoring
                    ? 'border-emerald-500 bg-emerald-50/60 shadow-sm ring-1 ring-emerald-500'
                    : 'border-gray-200 bg-gray-50 hover:border-gray-300'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-emerald-700">
                    <BookOpen className="h-4 w-4" />
                    Chế độ Ôn tập / Tự do
                  </span>
                  {!localSettings.enableProctoring && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white">
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Không ép toàn màn hình, học sinh thoải mái chuyển tab tra cứu tài liệu, không cảnh báo vi phạm.
                </p>
              </button>

              {/* Proctoring Mode Card */}
              <button
                type="button"
                onClick={() => setLocalSettings({ ...localSettings, enableProctoring: true })}
                className={`flex flex-col text-left p-4 rounded-xl border-2 transition ${
                  localSettings.enableProctoring
                    ? 'border-indigo-600 bg-indigo-50/60 shadow-sm ring-1 ring-indigo-600'
                    : 'border-gray-200 bg-gray-50 hover:border-gray-300'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-indigo-700">
                    <ShieldCheck className="h-4 w-4" />
                    Thi có Giám sát nghiêm ngặt
                  </span>
                  {localSettings.enableProctoring && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white">
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Bắt buộc toàn màn hình, phát hiện chuyển tab, cảnh báo gian lận và tự động thu bài nếu quá giới hạn.
                </p>
              </button>
            </div>
          </div>

          {/* Section 2: Strict proctoring sub-options (only shown when proctoring enabled) */}
          {localSettings.enableProctoring && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                Cấu hình Cưỡng chế Thu bài khi Gian lận
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-medium text-gray-800">Giới hạn vi phạm cho phép</span>
                  <p className="text-xs text-gray-500">Tự động nộp bài khi học sinh chuyển tab/thoát toàn màn hình quá mức</p>
                </div>
                <select
                  value={localSettings.maxViolations}
                  onChange={(e) => setLocalSettings({ ...localSettings, maxViolations: Number(e.target.value) })}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                >
                  <option value={1}>1 lần (Cực kỳ nghiêm ngặt)</option>
                  <option value={3}>3 lần (Tiêu chuẩn Zenox Exam)</option>
                  <option value={5}>5 lần (Linh hoạt)</option>
                  <option value={0}>Không thu bài (chỉ cảnh báo)</option>
                </select>
              </div>
            </div>
          )}

          {/* Section 3: Password & Timing */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
              2. Bảo mật & Thời gian mở đề
            </label>
            <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/50 p-4">
              {/* Password */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 mb-1">
                  <Lock className="h-3.5 w-3.5 text-gray-500" />
                  Mật khẩu vào thi (tùy chọn)
                </label>
                <input
                  type="password" autoComplete="new-password"
                  value={localSettings.password === '••••••••' ? '' : localSettings.password || ''}
                  onChange={(e) => setLocalSettings({ ...localSettings, removePin:false, password: e.target.value })}
                  placeholder={settings.password === '••••••••' && !localSettings.removePin ? 'PIN đã đặt · Để trống để giữ nguyên' : 'Nhập PIN mới'}
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 placeholder-gray-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              {settings.password === '••••••••' && <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!localSettings.removePin} onChange={e => setLocalSettings({...localSettings,password:'',removePin:e.target.checked})}/> Bỏ PIN khi lưu đề
              </label>}
              {/* Timing */}
              <p className="text-xs text-gray-500">Giờ theo múi giờ trên thiết bị của bạn.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 mb-1">
                    <Clock className="h-3.5 w-3.5 text-gray-500" />
                    Bắt đầu mở đề
                  </label>
                  <input
                    type="datetime-local"
                    aria-label="Bắt đầu mở đề"
                    value={toLocalDateTime(localSettings.startTime)}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        startTime: fromLocalDateTime(e.target.value) ?? '',
                      })
                    }
                    className="min-w-0 w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 mb-1">
                    <Clock className="h-3.5 w-3.5 text-gray-500" />
                    Hạn chót nộp bài
                  </label>
                  <input
                    type="datetime-local"
                    aria-label="Hạn chót nộp bài"
                    value={toLocalDateTime(localSettings.endTime)}
                    onChange={(e) =>
                      setLocalSettings({
                        ...localSettings,
                        endTime: fromLocalDateTime(e.target.value) ?? '',
                      })
                    }
                    className="min-w-0 w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Shuffling */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
              3. Đảo đề thi ngẫu nhiên
            </label>
            <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/50 p-4">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="flex items-center gap-2 text-sm font-medium text-gray-800">
                  <Shuffle className="h-4 w-4 text-indigo-500" />
                  Đảo thứ tự câu hỏi
                </span>
                <input
                  type="checkbox"
                  checked={localSettings.shuffleQuestions}
                  onChange={(e) => setLocalSettings({ ...localSettings, shuffleQuestions: e.target.checked })}
                  className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>
              <hr className="border-gray-200" />
              <label className="flex items-center justify-between cursor-pointer">
                <span className="flex items-center gap-2 text-sm font-medium text-gray-800">
                  <Shuffle className="h-4 w-4 text-indigo-500" />
                  Đảo thứ tự đáp án A/B/C/D
                </span>
                <input
                  type="checkbox"
                  checked={localSettings.shuffleOptions}
                  onChange={(e) => setLocalSettings({ ...localSettings, shuffleOptions: e.target.checked })}
                  className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>
            </div>
          </div>

          {/* Section 5: Show results policy */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-2">
              4. Quyền xem kết quả sau khi thi
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setLocalSettings({ ...localSettings, showResultAfterSubmit: 'score_and_answers' })}
                className={`p-3 rounded-lg border text-left text-xs transition ${
                  localSettings.showResultAfterSubmit === 'score_and_answers'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-bold'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                <div className="font-semibold mb-0.5">Điểm & Đáp án</div>
                <div className="text-[11px] text-gray-500 font-normal">Hiện điểm, đáp án đúng & lời giải chi tiết</div>
              </button>

              <button
                type="button"
                onClick={() => setLocalSettings({ ...localSettings, showResultAfterSubmit: 'score_only' })}
                className={`p-3 rounded-lg border text-left text-xs transition ${
                  localSettings.showResultAfterSubmit === 'score_only'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-bold'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                <div className="font-semibold mb-0.5">Chỉ xem điểm</div>
                <div className="text-[11px] text-gray-500 font-normal">Ẩn đáp án đúng và lời giải chi tiết</div>
              </button>

              <button
                type="button"
                onClick={() => setLocalSettings({ ...localSettings, showResultAfterSubmit: 'hidden' })}
                className={`p-3 rounded-lg border text-left text-xs transition ${
                  localSettings.showResultAfterSubmit === 'hidden'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-900 font-bold'
                    : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                <div className="font-semibold mb-0.5">Ẩn kết quả</div>
                <div className="text-[11px] text-gray-500 font-normal">Chờ giáo viên công bố điểm sau</div>
              </button>
            </div>
          </div>
          </fieldset>
        </div>
        <div className="shrink-0 px-4 sm:px-6" aria-live="polite">
          {error && <p role="alert" className="mb-2 rounded-lg bg-rose-50 p-3 text-xs font-medium text-rose-800">{error}</p>}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-gray-100 bg-gray-50 px-4 py-4 sm:px-6 rounded-b-2xl">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-200 transition"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="disabled:opacity-50 flex items-center gap-1.5 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
          </button>
        </div>
      </div>
    </div>
  );
};
