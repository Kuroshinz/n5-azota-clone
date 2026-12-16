import { describe, expect, it } from 'vitest';
import { examCode, examEntryPath, examSharePath, normalizeExamCode, resolveExamCode } from '../src/utils/examCode';

describe('Shareable exam codes', () => {
  const id = 'exam-5be3296a-ed48-49c9-9d47-cb94f5aa75e3';
  const code = examCode(id);
  it('has eight unambiguous characters and remains stable', () => {
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(examCode(id)).toBe(code);
    expect(examCode(id+'2')).not.toBe(code);
  });
  it('accepts the code with or without a dash, case-insensitively', () => {
    expect(normalizeExamCode(code.toLowerCase().replace('-',''))).toBe(code);
    expect(examEntryPath(code)).toBe(examSharePath(id));
    expect(examEntryPath('https://zenoxexam.vercel.app'+examSharePath(id))).toBe(examSharePath(id));
  });
  it('retains old exam IDs and old links', () => {
    expect(examEntryPath(id)).toBe('/exam/'+id);
    expect(examEntryPath('https://zenoxexam.vercel.app/exam/'+id+'?preview=true')).toBe('/exam/'+id);
    expect(examEntryPath('../../login')).toBeNull();
  });
  it('resolves a unique exam and rejects unknown or ambiguous matches', () => {
    expect(resolveExamCode([id,'another'],code)).toBe(id);
    expect(resolveExamCode(['another'],code)).toBeNull();
    expect(resolveExamCode([id,id],code)).toBeNull();
  });
});
