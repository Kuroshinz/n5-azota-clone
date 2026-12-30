import {learnerHeaders} from './fixtures/signedLearner';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getExamHandler } from '../src/app/api/exams/[id]/route';
import { POST as submitHandler } from '../src/app/api/submissions/route';
import { examService } from '../src/server/examService';
import { prisma } from '../src/server/prisma';

describe('Server Exam Service & API Logic', () => {
  beforeEach(async () => {
    await prisma.submission.deleteMany({});
    await prisma.exam.deleteMany({});
  });

  const sampleExamText = `
Câu 1: Thủ đô của Việt Nam là gì?
A. Hà Nội
B. Huế
C. Đà Nẵng
D. Cần Thơ
Đáp án: A

Câu 2: Số nguyên tố chẵn duy nhất là?
A. 0
B. 1
C. 2
D. 4
Đáp án: C
  `.trim();

  it('creates an exam from raw text with metadata and saves it', async () => {
    const exam = await examService.createExamFromText(sampleExamText, {
      title: 'Đề kiểm tra địa lý & toán',
      durationMinutes: 20,
    });

    expect(exam.id).toBeDefined();
    expect(exam.title).toBe('Đề kiểm tra địa lý & toán');
    expect(exam.durationMinutes).toBe(20);
    expect(exam.totalQuestions).toBe(2);
    expect(exam.questions[0].correctAnswer).toBe('A');
    expect(exam.questions[1].correctAnswer).toBe('C');

    const found = await examService.getExam(exam.id);
    expect(found).not.toBeNull();
    expect(found?.id).toBe(exam.id);
    expect(found?.title).toBe(exam.title);
  });

  it('keeps listening audio available in the student exam view', async () => {
    const exam = await examService.createExamFromText(sampleExamText);
    const audioUrl = 'https://example.com/listening.mp3';
    exam.questions[0].audioUrl = audioUrl;
    exam.questions[0].audioPlayLimit = 2;
    await examService.saveExam(exam);

    const request = new NextRequest('http://localhost:3000/api/exams/' + exam.id,{headers:learnerHeaders()});
    const response = await getExamHandler(request, { params: { id: exam.id } });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.exam.questions[0]).toMatchObject({ audioUrl, audioPlayLimit: 2 });
    expect(data.exam.questions[0]).not.toHaveProperty('correctAnswer');
    expect(data.exam.questions[1]).not.toHaveProperty('audioUrl');
  });

  it('returns the same recorded submission when an attempt is retried', async () => {
    const exam = await examService.createExamFromText(sampleExamText);
    const body = JSON.stringify({ examId: exam.id, attemptId: '3bcbb482-2a5c-4f08-9e49-2c4872480452', answers: { 1: 'A' } });
    const request = () => new NextRequest('http://localhost/api/submissions', { method: 'POST', headers:learnerHeaders(), body });
    const first = await submitHandler(request());
    const second = await submitHandler(request());
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect((await first.json()).submission.id).toBe((await second.json()).submission.id);
    expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
  });

  it('does not confirm a temporary submission when production has no database', async () => {
    const exam = await examService.createExamFromText(sampleExamText);
    vi.stubEnv('NODE_ENV', 'production');
    try {
      const result = await submitHandler(new NextRequest('http://localhost/api/submissions', {
        method: 'POST', headers:learnerHeaders(),
        body: JSON.stringify({ examId: exam.id, answers: { 1: 'A' } }),
      }));
      expect(result.status).toBe(503);
      // A production read without a verified database must not claim an empty result.
      await expect(examService.getSubmissions(exam.id)).rejects.toThrow('PostgreSQL is required');
      await expect(examService.getSubmission('missing')).rejects.toThrow('PostgreSQL is required');
    } finally {
      vi.unstubAllEnvs();
    }
    expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
  });

  it('handles student submission, scoring, and proctoring telemetry', async () => {
    const exam = await examService.createExamFromText(sampleExamText, {
      title: 'Đề thi trắc nghiệm',
      durationMinutes: 15,
    });

    const submission = await examService.submitExam({
      examId: exam.id,
      studentName: 'Lê Thị Mai',
      answers: {
        1: 'A', // correct (5 điểm)
        2: 'D', // wrong
      },
      proctoringReport: {
        outScreenCount: 2,
        fullscreenExitCount: 1,
        totalOutDurationSeconds: 12,
        events: [
          {
            type: 'out_screen',
            timestamp: Date.now(),
            details: 'Tab switch',
          },
        ],
      },
    });

    expect(submission.id).toBeDefined();
    expect(submission.examId).toBe(exam.id);
    expect(submission.studentName).toBe('Lê Thị Mai');
    expect(submission.score).toBe(5.0);
    expect(submission.totalScore).toBe(10.0);
    expect(submission.proctoringReport.outScreenCount).toBe(2);

    const retrieved = await examService.getSubmission(submission.id);
    expect(retrieved?.id).toBe(submission.id);

    const list = await examService.getSubmissions(exam.id);
    expect(list.some(s => s.id === submission.id)).toBe(true);
  });
});
