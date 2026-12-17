import { beforeEach, describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DELETE } from '../src/app/api/exams/[id]/route';
import { examService } from '../src/server/examService';
import { authService } from '../src/server/authService';
import { parseExamText } from '../src/parser/examParser';

const owner = authService.createToken({userId:'delete-owner',role:'USER',fullName:'QA Owner'});
const request = () => new NextRequest('http://localhost/api/exams/qa',{method:'DELETE',headers:{Authorization:'Bearer '+owner}});

describe('Exam deletion protection in isolated local mode', () => {
  it('protects an exam with an official submission and allows deleting an unused exam', async () => {
    const exam = parseExamText('Câu 1: QA?\n*A. Có\nB. Không',{id:crypto.randomUUID()});
    exam.authorId = 'delete-owner';
    await examService.saveExam(exam);
    const submitted = await examService.submitExam({examId:exam.id,answers:{1:'A'},proctoringReport:{outScreenCount:0,fullscreenExitCount:0,totalOutDurationSeconds:0,events:[]}});
    expect((await DELETE(request(),{params:{id:exam.id}})).status).toBe(409);
    expect((await examService.getSubmission(submitted.id))?.score).toBe(10);
    expect((await examService.getExam(exam.id))?.id).toBe(exam.id);
    const unused = {...exam,id:crypto.randomUUID()};
    await examService.saveExam(unused);
    expect((await DELETE(request(),{params:{id:unused.id}})).status).toBe(200);
    expect(await examService.getExam(unused.id)).toBeNull();
  });
});
