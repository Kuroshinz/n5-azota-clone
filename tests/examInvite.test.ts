import { expect, it } from 'vitest';
import { examInvite, invitePath } from '../src/utils/examInvite';
import { examSharePath } from '../src/utils/examCode';

it('accepts a pasted invitation even when newlines are removed by the input', () => {
  const text = examInvite('exam-23', 'Vật lý', 'https://zenoxexam.vercel.app');
  expect(invitePath(text)).toBe(examSharePath('exam-23'));
  expect(invitePath(text.replace(/\n/g, ' '))).toBe(examSharePath('exam-23'));
  expect(text).not.toContain('exam-23');
});
it('supports spaced codes, labeled codes and local legacy destinations', () => {
  expect(invitePath('k7xm rt8p')).toBe('/exam/code/K7XM-RT8P');
  expect(invitePath('Mã đề: k7xm-rt8p')).toBe('/exam/code/K7XM-RT8P');
  expect(invitePath('https://example.org/exam/sample-exam-1?x=2')).toBe('/exam/sample-exam-1');
});
it('rejects conflicting invitations and invalid paths', () => {
  for (const text of ['Mã đề: ABCD-EFGH /exam/code/K7XM-RT8P','/exam/..','/exam/code','abc','https://example.org']) {
    expect(invitePath(text)).toBeNull();
  }
});
