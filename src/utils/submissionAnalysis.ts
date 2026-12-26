import type { Submission } from '../types/exam';
import { submissionCode } from './submissionCode';

export const scaled = (s: Submission) => 10 * s.score / (s.totalScore > 0 ? s.totalScore : 10);
export type AttemptMode = 'all' | 'latest' | 'best';

export function attempts(rows: Submission[], mode: AttemptMode) {
  if (mode === 'all') return rows;
  const chosen = new Map<string, Submission>();
  for (const row of rows) {
    const uid = row.userId || row.user?.id;
    const key = uid ? 'user:' + uid : 'entry:' + row.id;
    const prev = chosen.get(key);
    if (!prev) { chosen.set(key, row); continue; }
    const scoreDiff = scaled(row) - scaled(prev);
    const timeDiff = Date.parse(row.submittedAt) - Date.parse(prev.submittedAt);
    if (mode === 'best' && scoreDiff !== 0 ? scoreDiff > 0 :
        timeDiff > 0 || (timeDiff === 0 && row.id > prev.id)) chosen.set(key, row);
  }
  return Array.from(chosen.values());
}

const normalize = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g,'d');

export function matchesSubmission(row: Submission, raw: string) {
  const query = normalize(raw);
  if (!query) return true;
  return normalize(row.studentName).includes(query) || normalize(row.user?.fullName || '').includes(query) ||
    [row.studentPhone, row.user?.phone].some(phone => phone?.includes(query)) ||
    submissionCode(row.id).replace(/-/g,'').toLowerCase().includes(query.replace(/-/g, ''));
}

export type GradeFilter = 'all' | 'violations' | 'high_score' | 'low_score';
export type GradeSort = 'date_desc' | 'score_desc' | 'score_asc';

// A single pure projection for on-screen grades and freshly authorized CSV.
export function filteredGrades(rows: Submission[],mode: AttemptMode,search: string,filter: GradeFilter,sort: GradeSort) {
  const result=attempts(rows,mode).filter(row=>{
    if(!matchesSubmission(row,search))return false;
    if(filter==='violations')return (row.proctoringReport?.outScreenCount||0)>0||
      (row.proctoringReport?.fullscreenExitCount||0)>0;
    if(filter==='high_score')return row.score/(row.totalScore||10)>=0.8;
    if(filter==='low_score')return row.score/(row.totalScore||10)<0.5;
    return true;
  });
  return result.sort((a,b)=>sort==='score_desc'?scaled(b)-scaled(a):sort==='score_asc'?scaled(a)-scaled(b):
    Date.parse(b.submittedAt)-Date.parse(a.submittedAt));
}

export function csvCell(value: string | number) {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  // Prefix spreadsheet formulas (including leading control characters).
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function csvDocument(rows: (string | number)[][]) {
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}

export function gradeRows(rows: Submission[]): (string | number)[][] {
  return [
    ['STT','Mã bài làm','Họ và tên thí sinh','Số điện thoại','Điểm gốc','Thang điểm','Điểm quy về 10',
      'Thời gian nộp bài','Số lần rời màn hình','Số lần thoát toàn màn hình','Ghi chú giám sát'],
    ...rows.map((s,i) => {
      const out = s.proctoringReport?.outScreenCount || 0;
      const fullscreen = s.proctoringReport?.fullscreenExitCount || 0;
      const phone = s.studentPhone || s.user?.phone || '';
      return [i+1, submissionCode(s.id), s.studentName, /^0\d+$/.test(phone) ? "'" + phone : phone,
        s.score, s.totalScore, Number(scaled(s).toFixed(2)), new Date(s.submittedAt).toLocaleString('vi-VN', {timeZone:'Asia/Ho_Chi_Minh'}),
        out, fullscreen, s.proctoringReport?.telemetryIncomplete ? 'Nhật ký không đầy đủ' : out || fullscreen ? 'Có cảnh báo giám sát' : 'Không có cảnh báo'] as (string | number)[];
    })
  ];
}
