import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/exams/route';
import { authService } from '../src/server/authService';
import { examService } from '../src/server/examService';
import { parseExamText } from '../src/parser/examParser';
import type { Exam } from '../src/types/exam';

function publishExam(exam: Exam) {
  const token = authService.createToken({ userId: 'review-author', role: 'TEACHER', fullName: 'Giáo viên' });
  return POST(new NextRequest('http://localhost/api/exams', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ exam, publish: true }),
  }));
}

describe('Publishing reviewed exams', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('rejects a missing answer before saving', async () => {
    const exam = parseExamText('Câu 1: Chọn A.\nA. Đúng\nB. Sai', { id: 'publish-invalid-review' });
    const response = await publishExam(exam);
    expect(response.status).toBe(400);
    expect(await examService.getExam(exam.id)).toBeNull();
  });

  it('does not create a temporary production exam if PostgreSQL is unavailable', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const exam = parseExamText('Câu 1: Chọn A.\nA. Đúng\nB. Sai\nĐáp án: A', { id: 'publish-no-database' });
    const response = await publishExam(exam);
    expect(response.status).toBe(503);
    await expect(examService.getExam(exam.id)).rejects.toThrow('Chưa thể xác nhận');
    await expect(examService.listExams()).rejects.toThrow('Chưa thể xác nhận');
    vi.unstubAllEnvs();
    expect(await examService.getExam(exam.id)).toBeNull();
  });

  it('returns the confirmed exam and its actual question count', async () => {
    const exam = parseExamText('Câu 1: Chọn A.\nA. Đúng\nB. Sai\nĐáp án: A', { id: 'publish-reviewed' });
    exam.totalQuestions = 9;
    const response = await publishExam(exam);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, exam: { id: exam.id, totalQuestions: 1 } });
  });
});
