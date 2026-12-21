import {withExamRead} from '@/server/examReadSnapshot';
import { authErrorResponse } from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/server/authService';
import { managesExam, resultIdentityConflict, resultPolicy, privateResultHeaders } from '@/server/resultPolicy';
import { examService } from '@/server/examService';


export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id: examId } = params;
    if (!examId) {
      return NextResponse.json({ success: false, error: 'Thiếu mã đề thi' }, { status: 400,headers:privateResultHeaders });
    }

    const identity=await getAuthUser(req);
    return await withExamRead(identity,async(tx,viewer)=>{
      const conflict=resultIdentityConflict(req,viewer);if(conflict)return conflict;
      // Verify exam existence and get title
      const exam = await examService.getExam(examId,tx);
      if (!exam) {
        return NextResponse.json({ success: false, error: 'Đề thi không tồn tại' }, { status: 404,headers:privateResultHeaders });
      }

      const manager = managesExam(exam, viewer);
      const examSummary = { id: exam.id, title: exam.title, durationMinutes: exam.durationMinutes, totalQuestions: exam.totalQuestions };
      if (!manager && (exam.isPublic === false || exam.settings?.password)) {
        return NextResponse.json({ success: false, error: 'Bảng xếp hạng chỉ dành cho người quản lý đề này.' }, { status: 403, headers: privateResultHeaders });
      }
      if (resultPolicy(exam, viewer) === 'hidden') {
        return NextResponse.json({ success: true, exam: examSummary, hidden: true, leaderboard: [] }, { headers: privateResultHeaders });
      }
      const rawSubmissions = (await examService.getSubmissions(examId,undefined,tx))
        .sort((a, b) => b.score - a.score || new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());
      const highlight = new URL(req.url).searchParams.get('highlight');
      // Calculate rank and strictly omit any phone number or sensitive student identifiers
      let currentRank = 1;
      const leaderboard = rawSubmissions.map((sub, index) => {
        // If score is equal to previous, they share the rank; otherwise rank is index + 1
        if (index > 0 && sub.score < rawSubmissions[index - 1].score) {
          currentRank = index + 1;
        }

        return {
          rank: currentRank,
          id: manager || sub.userId && sub.userId === viewer?.userId || sub.id === highlight ? sub.id : `rank-${index + 1}`,
          studentName: sub.studentName || 'Thí sinh',
          score: sub.score,
          totalScore: sub.totalScore || 10,
          submittedAt: sub.submittedAt,
        };
      });

      return NextResponse.json({
        success: true,
        exam: {
          id: exam.id,
          title: exam.title,
          durationMinutes: exam.durationMinutes,
          totalQuestions: exam.totalQuestions,
        },
        totalParticipants: leaderboard.length,
        leaderboard,
      }, { headers: privateResultHeaders });
    });
  } catch (err: any) {
    const authFailure = authErrorResponse(err);
    if (authFailure) return authFailure;
    return NextResponse.json({ success: false, error: 'Chưa thể tải bảng xếp hạng. Hãy thử lại.' }, { status: 503, headers: privateResultHeaders });
  }
}
