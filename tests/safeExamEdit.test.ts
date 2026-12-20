import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PUT } from '../src/app/api/exams/[id]/route';
import { POST } from '../src/app/api/exams/route';
import { examService } from '../src/server/examService';
import { authService } from '../src/server/authService';
import { parseExamText } from '../src/parser/examParser';
import { prisma } from '../src/server/prisma';
import { DEFAULT_EXAM_SETTINGS, type Exam } from '../src/types/exam';

const authorId = 'qa-edit-author';
const token = authService.createToken({userId: authorId, role:'TEACHER', fullName:'QA'});
let exam: Exam;
function request(body: unknown, method = 'PUT') {
  return new NextRequest('http://localhost/api/exams/' + exam.id, {
    method, headers:{Authorization:`Bearer ${token}`, 'Content-Type':'application/json'},
    body: JSON.stringify(body),
  });
}
function update(body: unknown) { return PUT(request(body), {params:{id:exam.id}}); }

beforeEach(async () => {
  await prisma.submission.deleteMany();
  await prisma.exam.deleteMany();
  exam = parseExamText('Câu 1: Hai cộng hai?\nA. Ba\n*B. Bốn', { id:'safe-edit', authorId, title:'Đề gốc' });
  exam.authorId = authorId;
  await examService.saveExam(exam);
});

describe('Safe teacher exam edits', () => {
  it('rejects empty, incomplete, malformed and duplicate-ID questions without changing persisted data', async () => {
    for (const questions of [[], [{...exam.questions[0], correctAnswer:undefined}], [{...exam.questions[0], type:'unknown'}], [exam.questions[0], exam.questions[0]], [{...exam.questions[0], options:[{key:'X',content:'Bad'},{key:'B',content:'Good'}]}]]) {
      expect((await update({questions})).status).toBe(400);
      expect((await examService.getExam(exam.id))?.questions).toEqual(exam.questions);
    }
    expect((await update({durationMinutes:301})).status).toBe(400);
  });
  it('rejects invalid schedules on update and publish, without modifying a previously saved schedule', async () => {
    const settings = {...DEFAULT_EXAM_SETTINGS, startTime:'2026-12-17T07:30:00Z', endTime:'2026-12-17T08:30:00Z'};
    expect((await update({settings})).status).toBe(200);
    const reversed = {...settings, endTime:'2026-12-17T07:00:00Z'};
    expect((await update({settings:reversed})).status).toBe(400);
    expect((await POST(request({exam:{...exam,settings:reversed},publish:true},'POST'))).status).toBe(400);
    expect((await examService.getExam(exam.id))?.settings).toMatchObject(settings);
  });
  it('derives total from actual questions rather than client metadata and preserves immutable metadata', async () => {
    const response = await update({title:'  Đề sửa  ', questions:[...exam.questions,{...exam.questions[0],id:7}],editRevision:exam.editRevision,totalQuestions:99,authorId:'other',createdAt:'wrong',id:'other'});
    expect(response.status).toBe(200);
    expect((await response.json()).exam).toMatchObject({id:exam.id, authorId, title:'Đề sửa', totalQuestions:2, createdAt:exam.createdAt});
  });
  it('blocks changed question set after submission through PUT or POST, while allowing metadata changes', async () => {
    await examService.submitExam({examId:exam.id, studentName:'QA student',answers:{1:'B'},proctoringReport:{outScreenCount:0,fullscreenExitCount:0,totalOutDurationSeconds:0,events:[]}});
    expect((await update({title:'Tên mới', questions:exam.questions})).status).toBe(200);
    const questions=[{...exam.questions[0],correctAnswer:'A'}];
    expect((await update({questions})).status).toBe(409);
    expect((await POST(request({exam:{...exam,questions},publish:true},'POST'))).status).toBe(409);
    expect((await examService.getExam(exam.id))?.questions[0].correctAnswer).toBe('B');
    expect(await examService.getSubmissions(exam.id)).toHaveLength(1);
  });
});
