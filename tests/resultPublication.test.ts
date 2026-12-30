import { describe, it, expect, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as detail } from '../src/app/api/submissions/[id]/route';
import { GET as history, POST as submit } from '../src/app/api/submissions/route';
import { GET as leaderboard } from '../src/app/api/exams/[id]/leaderboard/route';
import { examService } from '../src/server/examService';
import { authService } from '../src/server/authService';
import { parseExamText } from '../src/parser/examParser';
import { DEFAULT_EXAM_SETTINGS, type Exam } from '../src/types/exam';
import { prisma } from '../src/server/prisma';

const token = (userId: string, role: 'USER' | 'ADMIN' = 'USER') => authService.createToken({ userId, role, fullName: userId });
const teacher = token('publication-teacher');
const student = token('publication-student');
const outsider = token('publication-other');
const admin = token('publication-admin', 'ADMIN');
const req = (url: string, auth?: string, body?: unknown) => new NextRequest('http://localhost' + url, {
  method: body ? 'POST' : 'GET',
  headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + auth } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {}),
});
let exam: Exam;
beforeEach(async () => {
  await prisma.exam.deleteMany();
  exam = parseExamText('Câu 1: Hai cộng hai?\nA. Ba\n*B. Bốn', {id:'publication-test-'+crypto.randomUUID(), title:'QA publication'});
  exam.authorId = 'publication-teacher';
  exam.isPublic = true;
  exam.settings = { ...DEFAULT_EXAM_SETTINGS, showResultAfterSubmit:'hidden' };
  exam.questions[0].explanation = 'SECRET_EXPLANATION';
  exam.questions[0].rawText = 'SECRET_RAW_ANSWER';
  Object.assign(exam.questions[0].options[0],{internal:'SECRET_OPTION_METADATA'});
  await examService.saveExam(exam);
});
const take = async (auth?: string) => {
  const res = await submit(req('/api/submissions', auth, { examId: exam.id, studentName:'Guest QA',
    studentPhone:'0900000012', answers:{1:'B'} }));
  expect(res.status).toBe(200);
  return (await res.json()).submission;
};
const setPolicy = async (policy: 'hidden' | 'score_only' | 'score_and_answers') => {
  exam.settings = {...DEFAULT_EXAM_SETTINGS, showResultAfterSubmit:policy};
  await examService.saveExam(exam);
};
const getDetail = (id: string, auth?: string) => detail(req('/api/submissions/'+id,auth), {params:{id}});
const getBoard = (auth?: string, query = '') => leaderboard(req('/api/exams/'+exam.id+'/leaderboard'+query,auth), {params:{id:exam.id}});

describe('Result publication and privacy', () => {
  it('hides score in submission response, history and leaderboard without altering teacher records', async () => {
    const sub = await take(student);
    expect(sub).toMatchObject({score:null, scoreHidden:true, answers:{}});
    for (const path of ['/api/submissions','/api/submissions?myHistory=true','/api/submissions?examId='+exam.id]) {
      const response = await history(req(path,student));
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect((await response.json()).submissions[0]).toMatchObject({id:sub.id,score:null,scoreHidden:true,answers:{}});
    }
    const summary=await (await history(req('/api/submissions?myHistory=true&summary=true',student))).json();
    expect(summary.submissions[0]).toMatchObject({id:sub.id,score:null,scoreHidden:true});
    expect(summary.submissions[0]).not.toHaveProperty('answers');
    const data = await (await getDetail(sub.id,student)).json();
    expect(data.showPolicy).toBe('hidden');
    expect(data.submission.score).toBeNull();
    expect(data.exam.questions).toEqual([]);
    expect(data.submission.studentPhone).toBeUndefined();
    expect(await (await getBoard()).json()).toMatchObject({hidden:true,leaderboard:[]});
    for (const manager of [teacher,admin]) {
      const review = await (await getDetail(sub.id,manager)).json();
      expect(review.showPolicy).toBe('score_and_answers');
      expect(review.submission.score).toBe(10);
      expect(review.exam.questions[0].correctAnswer).toBe('B');
      expect((await (await getBoard(manager)).json()).leaderboard[0].score).toBe(10);
    }
  });

  it('reveals score only, never rawText, key, explanation or private student data', async () => {
    await setPolicy('score_only');
    const sub = await take(student);
    expect(sub).toMatchObject({score:10,answers:{}});
    const review = await (await getDetail(sub.id,student)).json();
    expect(review.showPolicy).toBe('score_only');
    expect(review.exam.questions).toEqual([]);
    expect(JSON.stringify(review)).not.toContain('SECRET_');
    expect(review.submission.studentPhone).toBeUndefined();
    expect((await (await getBoard()).json()).leaderboard[0].score).toBe(10);
  });

  it('allows current account and teacher to read published answers, not another account or guest', async () => {
    const sub = await take(student);
    await setPolicy('score_and_answers');
    for (const auth of [undefined,outsider]) expect((await getDetail(sub.id,auth)).status).toBe(403);
    const review = await (await getDetail(sub.id,student)).json();
    expect(review.submission.score).toBe(10);
    expect(review.exam.questions[0].correctAnswer).toBe('B');
    expect(review.exam.questions[0].explanation).toBe('SECRET_EXPLANATION');
    expect(JSON.stringify(review)).not.toContain('SECRET_RAW_ANSWER');
    expect(JSON.stringify(review)).not.toContain('SECRET_OPTION_METADATA');
    expect(review.submission.studentPhone).toBeUndefined();
  });

  it('preserves legacy guest result links but excludes unverified accounts from rankings', async () => {
    await setPolicy('score_and_answers');
    const guest = await examService.submitExam({examId:exam.id,userId:null,studentName:'Guest QA',answers:{1:'B'},proctoringReport:{events:[],outScreenCount:0,fullscreenExitCount:0,totalOutDurationSeconds:0}});
    expect((await getDetail(guest.id)).status).toBe(200);
    const board = await (await getBoard()).json();
    expect(board.leaderboard).toEqual([]);
    expect((await (await getBoard(undefined, '?highlight='+guest.id)).json()).leaderboard).toEqual([]);
    expect(JSON.stringify(board)).not.toContain('0900000012');
    exam.isPublic = false;
    await examService.saveExam(exam);
    expect((await getBoard()).status).toBe(403);
    expect((await getBoard(teacher)).status).toBe(200);
  });
});
