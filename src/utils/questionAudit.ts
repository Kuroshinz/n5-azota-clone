import katex from 'katex';
import { normalizeMathFormulas, splitNormalizedMath } from '../parser/mathConverter';
import { splitMarkdownImages } from '../parser/markdownImages';
import type { Question } from '../types/exam';

const clean = (text = '') => text.normalize('NFC').trim().replace(/\s+/g, ' ');
const searchable = (text: string) => clean(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

export function matchesQuestion(question: Question, index: number, text: string) {
  const term = searchable(text);
  if (!term) return true;
  if (/^#\d+$/.test(term)) return index + 1 === Number(term.slice(1));
  return [question.content, ...(question.options ?? []).map(o => o.content),
    ...(question.subItems ?? []).map(i => i.content)].some(value => searchable(value).includes(term));
}

export function auditQuestions(questions: Question[]) {
  const groups = new Map<string, {index: number; answer: string}[]>();
  const warnings = questions.map((): string[] => []);
  questions.forEach((q, index) => {
    const type = q.type ?? 'multiple_choice';
    const stem = clean(q.content);
    if (!stem) return;
    const items = type === 'true_false' ? q.subItems ?? [] : type === 'multiple_choice' ? q.options ?? [] : [];
    const formulaFields = [
      { label: 'Câu hỏi', content: q.content },
      ...items.map((item, i) => ({ label: 'Phương án/ý ' + (i + 1), content: item.content })),
      { label: 'Lời giải', content: q.explanation ?? '' },
    ];
    for (const field of formulaFields) {
      if (!/[$\\]|[₀-₉⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(field.content)) continue;
      const invalid = splitMarkdownImages(normalizeMathFormulas(field.content)).some(segment => {
        if (segment.kind === 'image') return false;
        return splitNormalizedMath(segment.value).some((part, i) => {
          if (i % 2 === 0) return /(?<!\\)\$/.test(part) || /\\(?:frac|sqrt|mathrm|text)\b/.test(part);
          const display = part.startsWith('$$');
          try {
            katex.renderToString(part.slice(display ? 2 : 1, display ? -2 : -1), { throwOnError: true, displayMode: display });
            return false;
          } catch { return true; }
        });
      });
      if (invalid) warnings[index].push(field.label + ': công thức chưa hợp lệ; đối chiếu tệp gốc.');
    }
    const imageReference=/như hình|hình (?:bên|vẽ|sau|dưới|trên|minh họa)|(?:sơ đồ|đồ thị|biểu đồ) (?:bên|sau|dưới|trên)/i;
    if ([stem,...items.map(item=>item.content)].some(value=>imageReference.test(value)) &&
        ![stem,...items.map(item=>item.content)].some(value=>splitMarkdownImages(value).some(part=>part.kind==='image'))) {
      warnings[index].push('Câu có tham chiếu hình/đồ thị nhưng chưa có ảnh trong nội dung. Đối chiếu tệp gốc.');
    }
    if (type==='short_answer' && /\bbao nhiêu\b/i.test(stem) &&
        (q.acceptedAnswers??[]).some(answer=>/^[+-]?\d+(?:[.,]\d+)?[ \t]*[ijknxy]$/i.test(answer.trim()))) {
      warnings[index].push('Đáp án có biến chưa xác định. Kiểm tra giá trị cần chấm, không tự thay bằng phần số.');
    }
    const values = items.map(i => clean(i.content)).filter(Boolean);
    if (new Set(values).size !== values.length)
      warnings[index].push(type === 'true_false' ? 'Có ý đúng/sai trùng nội dung.' : 'Có phương án trùng nội dung.');
    const signature = JSON.stringify([type, stem, q.audioUrl ?? '', values]);
    const answer = type === 'short_answer'
      ? JSON.stringify(Array.from(new Set((q.acceptedAnswers ?? []).map(clean).filter(Boolean))).sort())
      : type === 'true_false' ? JSON.stringify(q.subItems?.map(i => i.correctAnswer) ?? [])
      : String(q.options?.findIndex(o => o.key === q.correctAnswer) ?? -1);
    const group = groups.get(signature) ?? [];
    group.push({ index, answer });
    groups.set(signature, group);
  });
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const conflict = new Set(group.map(row => row.answer)).size > 1;
    for (const row of group) {
      const other = group[0] === row ? group[1] : group[0];
      warnings[row.index].push('Trùng nội dung với câu ' + (other.index + 1) +
        (conflict ? '. Nhóm câu này có đáp án khác nhau.' : '.'));
    }
  }
  return warnings;
}
