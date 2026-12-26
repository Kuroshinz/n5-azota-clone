import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/exams/route';
import { authService } from '../src/server/authService';
import { examService } from '../src/server/examService';
import { parseExamText } from '../src/parser/examParser';
import {MAX_DOCUMENT_TEXT_CHARS} from '../src/parser/documentLimits';
import type { Exam } from '../src/types/exam';

function postExam(body: unknown) {
  const token = authService.createToken({ userId: 'review-author', role: 'TEACHER', fullName: 'Giáo viên' });
  return POST(new NextRequest('http://localhost/api/exams', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }));
}

const publishExam=(exam:Exam)=>postExam({exam,publish:true});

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

  it('rejects malformed raw or legacy papers and never reports an in-memory production success',async()=>{
    const rawText='Câu 1: Chọn A.\nA. Đúng\nB. Sai';
    const invalid=parseExamText(rawText,{id:'legacy-invalid-review'});
    expect((await postExam({exam:invalid})).status).toBe(400);
    expect(await examService.getExam(invalid.id)).toBeNull();
    expect((await postExam({rawText})).status).toBe(400);
    const good=rawText+'\nĐáp án: A';
    const created=await postExam({rawText:good,isPublic:false,durationMinutes:12});
    expect(created.status).toBe(200);
    const {exam}=await created.json();
    expect(exam).toMatchObject({isPublic:false,durationMinutes:12,totalQuestions:1});
    expect(await examService.getExam(exam.id)).toMatchObject({isPublic:false});
    vi.stubEnv('NODE_ENV','production');
    expect((await postExam({rawText:good})).status).toBe(503);
    expect((await postExam({exam:parseExamText(good,{id:'legacy-no-db'})})).status).toBe(503);
  });

  it('rejects oversized direct raw import before any exam save',async()=>{
    const save=vi.spyOn(examService,'saveExam');
    try{
      const response=await postExam({rawText:'X'.repeat(MAX_DOCUMENT_TEXT_CHARS+1),isPublic:false});
      expect(response.status).toBe(413);
      expect(await response.json()).toMatchObject({success:false});
      expect(save).not.toHaveBeenCalled();
    }finally{save.mockRestore();}
  });

  it('returns the confirmed exam and its actual question count', async () => {
    const exam = parseExamText('Câu 1: Chọn A.\nA. Đúng\nB. Sai\nĐáp án: A', { id: 'publish-reviewed' });
    exam.totalQuestions = 9;
    const response = await publishExam(exam);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, exam: { id: exam.id, totalQuestions: 1 } });
  });
});
