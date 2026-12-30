import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as preview } from '../src/app/api/submissions/route';
import { POST as clone, PUT, DELETE } from '../src/app/api/exams/[id]/route';
import { POST as publish } from '../src/app/api/exams/route';
import { examService } from '../src/server/examService';
import { authService } from '../src/server/authService';
import { parseExamText } from '../src/parser/examParser';
import { prisma } from '../src/server/prisma';
import type { Exam } from '../src/types/exam';

const author = authService.createToken({userId:'qa-author', role:'USER', fullName:'QA Author'});
const other = authService.createToken({userId:'qa-other', role:'USER', fullName:'QA Other'});
const admin = authService.createToken({userId:'qa-admin', role:'ADMIN', fullName:'QA Admin'});
let exam: Exam;
const req = (method: string, token?: string, body?: unknown) => new NextRequest('http://localhost/api/test', {
  method, headers: {'Content-Type':'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {})},
  ...(body !== undefined ? {body: JSON.stringify(body)} : {}),
});
const params = () => ({params:{id:exam.id}});

beforeEach(async () => {
  await prisma.submission.deleteMany();
  await prisma.exam.deleteMany();
  exam = parseExamText('Câu 1: Hai cộng hai?\nA. Ba\n*B. Bốn', {id:'qa-boundary-exam', authorId:'qa-author', title:'QA'});
  exam.authorId = 'qa-author';
  exam.isPublic = true;
  await examService.saveExam(exam);
});

describe('Teacher-only actions', () => {
  it('does not allow a visitor or different account to use test-run grading', async () => {
    for (const token of [undefined,other]) {
      const response = await preview(req('POST',token,{examId:exam.id,answers:{1:'B'},isPreview:true}));
      expect(response.status).toBe(token ? 403 : 401);
      expect((await response.json()).submission).toBeUndefined();
    }
    expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
  });
  it('allows author or administrator to test-run without recording a submission', async () => {
    for (const token of [author,admin]) {
      const response = await preview(req('POST',token,{examId:exam.id,answers:{1:'B'},isPreview:true}));
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.submission).toMatchObject({isPreview:true,score:10});
    }
    expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
  });
  it('rejects invalid preview flags and guest submissions, ignores spoofed names',async()=>{
    const invalid=await preview(req('POST',other,{examId:exam.id,answers:{1:'B'},isPreview:'true'}));
    expect(invalid.status).toBe(400);
    const official = await preview(req('POST',undefined,{examId:exam.id,answers:{1:'B'},studentName:'QA Guest',isPreview:false}));
    expect(official.status).toBe(401);
    expect(await examService.getSubmissions(exam.id)).toHaveLength(0);
    const signed=await preview(req('POST',other,{examId:exam.id,answers:{1:'B'},studentName:'QA Guest',isPreview:false}));
    expect(signed.status).toBe(200);
    expect((await signed.json()).submission.studentName).toBe('QA Other');
    expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
  });
  it('does not expose the answer key by cloning a public exam as a non-author', async () => {
    const response = await clone(req('POST',other,{action:'clone'}),params());
    expect(response.status).toBe(403);
    expect((await response.json()).exam).toBeUndefined();
  });
  it('protects unowned historical exams from unrelated account changes and deletion', async () => {
    exam.authorId = null;
    await examService.saveExam(exam);
    expect((await PUT(req('PUT',other,{title:'changed'}),params())).status).toBe(403);
    expect((await publish(req('POST',other,{exam:{...exam,title:'claimed'},publish:true}))).status).toBe(403);
    expect((await DELETE(req('DELETE',other),params())).status).toBe(403);
    expect((await examService.getExam(exam.id))?.title).toBe('QA');
    expect((await PUT(req('PUT',admin,{title:'reviewed'}),params())).status).toBe(200);
  });
});
