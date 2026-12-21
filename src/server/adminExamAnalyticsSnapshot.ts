import {withAdminRead} from './adminReadAuthority';
import type {SessionIdentity} from './sessionAuthority';
import {rowEditRevision} from './examVersion';
import {visibleSettings} from './examPin';
import {DEFAULT_EXAM_SETTINGS,type Exam} from '../types/exam';

/** The first submission can arrive after a paper edit. A single REPEATABLE READ
 * snapshot ensures question statistics use the paper and grades from one view.
 * This path only reads: even a legacy plaintext PIN is masked, not migrated. */
export async function readExamAnalyticsSnapshot(id:string,identity:SessionIdentity){
  return withAdminRead(identity,async tx=>{
    const row=await tx.exam.findUnique({where:{id},include:{author:{select:{id:true,fullName:true,phone:true}}}});
    if(!row)return null;
    const questions:unknown=JSON.parse(row.questionsJson);
    if(!Array.isArray(questions))throw new Error('Invalid historical paper');
    const submissions=await tx.submission.findMany({where:{examId:id},select:{score:true,totalScore:true,answersJson:true}});
    const exam:Exam={
      id:row.id,title:row.title,durationMinutes:row.durationMinutes,totalQuestions:row.totalQuestions,
      createdAt:row.createdAt.toISOString(),authorId:row.authorId,isPublic:row.isPublic,author:row.author,
      editRevision:rowEditRevision(row),submissionCount:submissions.length,questions,
      settings:{...DEFAULT_EXAM_SETTINGS,...visibleSettings(JSON.parse(row.settingsJson||'{}'))},
    };
    return {exam,submissions};
  });
}
