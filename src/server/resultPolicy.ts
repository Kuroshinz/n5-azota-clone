import {NextRequest,NextResponse} from 'next/server';
import {studentQuestion} from './studentPaper';
import type { Exam, ExamSettings, Submission } from '@/types/exam';
import { getAuthUser, isAdminOrOwner } from './authService';

type Viewer = Awaited<ReturnType<typeof getAuthUser>>;
export const privateResultHeaders = { 'Cache-Control': 'private, no-store' };

// Empty expected actor explicitly binds a public result view to a guest.
// Missing header retains compatibility with older integrations.
export function resultIdentityConflict(request:NextRequest,viewer:Viewer){
  const expected=request.headers.get('x-zenox-expected-user');
  if(expected===null||expected===(viewer?.userId??''))return null;
  return NextResponse.json({success:false,code:'RESULT_IDENTITY_CHANGED',error:'Phiên đăng nhập đã thay đổi. Hãy tải lại với đúng tài khoản.'},{status:409,headers:privateResultHeaders});
}

export function managesExam(exam: Pick<Exam,'authorId'> | null, viewer: Viewer): boolean {
  return Boolean(viewer && (isAdminOrOwner(viewer) || (exam?.authorId && exam.authorId === viewer.userId)));
}

export function resultPolicy(exam: Pick<Exam,'authorId'|'settings'> | null, viewer: Viewer): ExamSettings['showResultAfterSubmit'] {
  if (managesExam(exam, viewer)) return 'score_and_answers';
  if (!exam) return 'hidden';
  const policy = exam.settings?.showResultAfterSubmit;
  return policy === undefined ? 'score_and_answers' :
    policy === 'score_and_answers' || policy === 'score_only' ? policy : 'hidden';
}

// Keep records intact for teacher review; only project the public response.
export function studentResult(submission: Submission, exam: Exam | null, viewer: Viewer) {
  const policy = resultPolicy(exam, viewer);
  return {
    id: submission.id,
    examId: submission.examId,
    studentName: submission.studentName,
    submittedAt: submission.submittedAt,
    score: policy === 'hidden' ? null : submission.score,
    totalScore: submission.totalScore,
    scoreHidden: policy === 'hidden',
    answers: policy === 'score_and_answers' ? submission.answers : {},
    ...(policy==='score_and_answers'&&submission.answersUnavailable?{answersUnavailable:true}:{}),
    proctoringReport: submission.proctoringReport,
  };
}

export function studentReviewExam(exam: Exam | null, viewer: Viewer) {
  if (!exam) return null;
  const policy = resultPolicy(exam, viewer);
  return {
    id: exam.id, title: exam.title, durationMinutes: exam.durationMinutes,
    totalQuestions: exam.totalQuestions,
    questions: policy === 'score_and_answers' ? exam.questions.map(q=>studentQuestion(q,true)) : [],
  };
}
