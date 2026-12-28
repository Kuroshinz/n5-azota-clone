import {withExamRead} from '@/server/examReadSnapshot';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { examService } from '@/server/examService';
import { getAuthUser } from '@/server/authService';
import { managesExam, resultIdentityConflict, resultPolicy, studentResult, studentReviewExam, privateResultHeaders } from '@/server/resultPolicy';

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const reply = (data: object, status = 200) => NextResponse.json(data, { status, headers: privateResultHeaders });
  try {
    if (!params.id) return reply({ success: false, error: 'Thiếu mã bài nộp' }, 400);
    const identity=await getAuthUser(request);
    return await withExamRead(identity,async(tx,viewer)=>{
      const conflict=resultIdentityConflict(request,viewer);if(conflict)return conflict;
      const submission = await examService.getSubmission(params.id,tx);
      if (!submission) return reply({ success: false, error: 'Không tìm thấy bài nộp' }, 404);
      const exam = await examService.getExam(submission.examId,tx);
      const manager = managesExam(exam, viewer);
      // Account submissions are private. Guest results retain their existing unlisted link.
      if (!manager && submission.userId && submission.userId !== viewer?.userId) {
        return reply({ success: false, error: 'Bạn không có quyền xem bài nộp này.' }, 403);
      }
      const showPolicy = resultPolicy(exam, viewer);
      const reviewExam=exam&&submission.paperId?(await examService.getSubmissionPapers(exam,[submission],tx))[submission.paperId]:exam;
      return reply({
        success: true,
        submission: manager ? submission : studentResult(submission, exam, viewer),
        exam: manager ? reviewExam : studentReviewExam(reviewExam, viewer),
        showPolicy,
        practiceMode: Boolean(exam && !exam.settings?.enableProctoring),
        isScoreHidden: showPolicy === 'hidden',
        isAnswersHidden: showPolicy !== 'score_and_answers',
        isAuthor: manager,
      });
    });
  } catch (error) {
    const authFailure = authErrorResponse(error);
    if (authFailure) return authFailure;
    return reply({ success: false, error: 'Không thể tải kết quả bài thi.' }, 503);
  }
}
