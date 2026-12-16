import { examCode, examSharePath, normalizeExamCode } from './examCode';

export function examInvite(id: string, title: string, origin: string) {
  return ['Zenox Exam · ' + title.replace(/\s+/g, ' ').trim(),
    'Mã đề: ' + examCode(id), origin + examSharePath(id)].join('\n');
}

export function invitePath(input: string): string | null {
  const value = input.trim();
  const codes = new Set<string>();
  const labeled = /(?:^|\s)mã đề:\s*([A-Z2-9]{4}[\s-]?[A-Z2-9]{4})(?=\s|$)/gi;
  const links = /(?:^|\s)(?:https?:\/\/[^\s/]+)?\/exam\/code\/([A-Z2-9]{4}-?[A-Z2-9]{4})\/?(?=[?#\s]|$)/gi;
  const add = (s: string) => {
    const code = normalizeExamCode(s.replace(/\s+/g, ''));
    if (code) codes.add(code);
  };
  add(value);
  for (const pattern of [labeled, links]) {
    let match;
    while ((match = pattern.exec(value))) add(match[1]);
  }
  if (codes.size > 1) return null;
  if (codes.size === 1) return '/exam/code/' + Array.from(codes)[0];
  const old = value.match(/^(?:https?:\/\/[^\s/]+)?\/exam\/([A-Za-z0-9_-]{1,200})\/?(?:[?#].*)?$/i);
  if (old && old[1].toLowerCase() !== 'code') return '/exam/' + old[1];
  return /^exam[-_][A-Za-z0-9_-]{1,195}$/.test(value) ? '/exam/' + value : null;
}
