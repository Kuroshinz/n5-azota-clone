import {lockSessionActor,type SessionIdentity} from './sessionAuthority';
import {isAdminOrOwner} from './authService';
import {InvalidAuthSession} from './authErrors';
import {requireExamAuthority,type ExamMutationAuthority} from './examAuthority';
import { readStoredAnswers, answersFitQuestions, InvalidAnswersForExam } from './submissionPayload';
import { normalizeProctoringReport, readProctoringReport } from './proctoringPayload';
import { protect, protectStored, visibleSettings, storeLocalPin, permitsStoredPin, ExamAccessChanged } from './examPin';
import { Exam, OptionKey, StudentAnswerValue, Submission, DEFAULT_EXAM_SETTINGS, ExamSettings } from '../types/exam';
import { ProctoringReport } from '../types/proctoring';
import { parseExamText } from '../parser/examParser';
import { calculateSubmissionScore } from './submissionScore';
import { getExam as getLocalExam, saveExam as saveLocalExam, listExams as listLocalExams, getSubmissions as getLocalSubmissions, saveSubmission as saveLocalSubmission, deleteExam as deleteLocalExam } from '../storage/examStorage';
import { prisma, isDatabaseConfigured } from './prisma';
import { deleteEmptyExams, ExamHasSubmissions } from './examDeletion';
import { randomUUID, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {latestAccountScores,type RankedSubmission} from '../utils/submissionHistory';
import { checkSubmissionWindow, submissionIdForAttempt, readAttemptToken } from './examAttempt';
import { ExamEditConflict, ExamVersionChanged, examEditBlocked, examVersion, rowEditRevision } from './examVersion';

export interface SubmitExamParams {
  attemptId?: string;
  examVersion?: string;
  attemptToken?: unknown;
  examId: string;
  userId?: string | null;
  studentName?: string;
  studentPhone?: string | null;
  answers: Record<number, StudentAnswerValue>;
  proctoringReport: ProctoringReport;
}

// In-memory fallback submissions when PostgreSQL is unavailable (stored on globalThis for Next.js webpack consistency)
const globalForExamService = globalThis as unknown as {
  __memoryExamServiceSubmissions?: Map<string, Submission>;
};
const memorySubmissions = globalForExamService.__memoryExamServiceSubmissions || new Map<string, Submission>();
globalForExamService.__memoryExamServiceSubmissions = memorySubmissions;

export class ExamReadUnavailable extends Error {
  constructor(){super('Chưa thể xác nhận dữ liệu đề thi. Hãy thử lại.');}
}
export class ExamService {
  public async createExamFromText(rawText: string, metadata?: Partial<Exam>): Promise<Exam> {
    const parsed = parseExamText(rawText, metadata);
    if (metadata?.settings) {
      parsed.settings = metadata.settings;
    }
    if (metadata?.authorId) {
      parsed.authorId = metadata.authorId;
    }
    if (metadata?.isPublic !== undefined) {
      parsed.isPublic = metadata.isPublic;
    }
    await this.saveExam(parsed);
    return parsed;
  }

  public async saveExam(exam: Exam, { durable = false, source = '', sourceRevision, expected, createOnly = false, authority, recoverExistingClone = false, versionedEdit = false }: {
    durable?: boolean; source?: string; sourceRevision?: string; expected?: Exam; createOnly?: boolean; authority?:ExamMutationAuthority; recoverExistingClone?:boolean; versionedEdit?:boolean;
  } = {}): Promise<Exam> {
    if(recoverExistingClone&&(!source||!sourceRevision||!createOnly||!authority||exam.authorId!==authority.actorId))throw new ExamEditConflict();
    if (!exam.settings) exam.settings = { ...DEFAULT_EXAM_SETTINGS };
    if (durable && !isDatabaseConfigured && process.env.NODE_ENV === 'production') {
      throw new Error('PostgreSQL is required to publish an exam');
    }

    // A cloned paper must come from one coherent source revision, including
    // the masked PIN and ownership. No lock on the destination can prove that.
    const checkSource=(revision:string|undefined)=>{
      if(source&&(!sourceRevision||revision!==sourceRevision))
        throw new ExamEditConflict('Đề gốc đã thay đổi. Tải lại danh sách trước khi nhân bản.');
    };
    const checkExisting = (current: Pick<Exam,'id'|'questions'|'authorId'|'editRevision'> | null) => {
      if (createOnly && current || expected && (!current || current.authorId !== expected.authorId ||
          (expected.editRevision ? current.editRevision !== expected.editRevision : examVersion(current) !== examVersion(expected)))) {
        throw new ExamEditConflict();
      }
    };
    if (!isDatabaseConfigured) {
      const privateSettings=await protect(exam.id,exam.settings,source,false);
      if(source)checkSource(getLocalExam(source)?.editRevision);
      const current = getLocalExam(exam.id) ?? null;
      if(recoverExistingClone&&current){
        if(current.authorId!==exam.authorId)throw new ExamEditConflict();
        return current;
      }
      checkExisting(current);
      if (current && examVersion(current) !== examVersion(exam) && getLocalSubmissions(exam.id).length) {
        throw new ExamEditConflict(examEditBlocked);
      }
      storeLocalPin(exam.id,privateSettings);
      exam.settings=visibleSettings(privateSettings) as ExamSettings;
      exam.editRevision=randomBytes(32).toString('hex');
      saveLocalExam(exam);
      return exam;
    }

    let safeAuthorId = exam.authorId ?? null;
    if (!durable && safeAuthorId) {
      const authorRecord = await prisma.user.findUnique({where:{id:safeAuthorId},select:{id:true}});
      if (!authorRecord) safeAuthorId = null;
    }
    const data = {
      title: exam.title,
      durationMinutes: exam.durationMinutes || 45,
      totalQuestions: exam.questions?.length || 0,
      questionsJson: JSON.stringify(exam.questions || []),
      isPublic: exam.isPublic !== undefined ? exam.isPublic : true,
    };
    const result=await prisma.$transaction(async tx => {
      // Serialize all question writes with grading and deletion. A separate
      // count after taking the row lock sees committed concurrent submissions.
      let sourceAuthorId:string|null|undefined,sourceSettings:string|null|undefined;
      if(source){
        await tx.$queryRaw(Prisma.sql`SELECT id FROM exams WHERE id = ${source} FOR UPDATE`);
        const sourceRow=await tx.exam.findUnique({where:{id:source}});
        checkSource(sourceRow?rowEditRevision(sourceRow):undefined);
        sourceAuthorId=sourceRow?.authorId;sourceSettings=sourceRow?.settingsJson;
      }
      await tx.$queryRaw(Prisma.sql`SELECT id FROM exams WHERE id = ${exam.id} FOR UPDATE`);
      const row = await tx.exam.findUnique({where:{id:exam.id}});
      if(authority)await requireExamAuthority(tx,authority,[
        ...(source?[sourceAuthorId]:[]),row?row.authorId:safeAuthorId,safeAuthorId
      ]);
      const current = row ? {id:row.id,questions:JSON.parse(row.questionsJson),authorId:row.authorId,editRevision:rowEditRevision(row)} : null;
      // Same source lock, current authorization and exact destination owner
      // are required before returning an earlier clone. Never overwrite it.
      if(recoverExistingClone&&row){
        if(row.authorId!==safeAuthorId)throw new ExamEditConflict();
        const existing=await this.getExam(row.id,tx);
        if(!existing)throw new ExamEditConflict();
        return {kind:'existing' as const,existing};
      }
      checkExisting(current);
      if (row && current && examVersion(current) !== examVersion(exam)) {
        if (!versionedEdit && await tx.submission.count({where:{examId:exam.id}})) throw new ExamEditConflict(examEditBlocked);
        // Preserve every prior paper (including an in-flight first attempt) under
        // the same lock as grading. A prior question version is never overwritten.
        if(versionedEdit){
        const paperId=examVersion(current);
        await tx.examPaper.upsert({where:{id:paperId},create:{id:paperId,examId:row.id,title:row.title,durationMinutes:row.durationMinutes,questionsJson:row.questionsJson},update:{}});
        await tx.submission.updateMany({where:{examId:row.id,paperId:null},data:{paperId}});
        }
      }
      const privateSettings=await protectStored(exam.settings!,source?sourceSettings:row?.settingsJson);
      const write={...data,settingsJson:JSON.stringify(privateSettings)};
      if(row){
        return {kind:'saved' as const,saved:await tx.exam.update({where:{id:exam.id},data:{...write,authorId:safeAuthorId??undefined}}),privateSettings};
      }
      // An insert racing on a new ID must not silently overwrite its winner.
      return {kind:'saved' as const,saved:await tx.exam.create({data:{id:exam.id,...write,authorId:safeAuthorId,createdAt:exam.createdAt?new Date(exam.createdAt):new Date()}}),privateSettings};
    },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
    if(result.kind==='existing')return result.existing;
    const {saved,privateSettings}=result;
    exam.settings=visibleSettings(privateSettings) as ExamSettings;
    exam.editRevision=rowEditRevision(saved);
    saveLocalExam(exam);
    return exam;
  }

  public async getExam(id: string,db:Pick<Prisma.TransactionClient,'exam'>=prisma,details=true): Promise<Exam | null> {
    if (isDatabaseConfigured) {
      try {
        const withDetails = details ? await db.exam.findUnique({
          where: { id },
          include: {
            author: {
              select: { id: true, fullName: true, phone: true }
            },
            _count: {
              select: { submissions: true }
            }
          }
        }) : null;
        const record = details ? withDetails : await db.exam.findUnique({where:{id}});
        if (record) {
          const questions:unknown = JSON.parse(record.questionsJson);
          if(!Array.isArray(questions)) throw new ExamReadUnavailable();

          let settings: ExamSettings = { ...DEFAULT_EXAM_SETTINGS };
          const privateSettings=JSON.parse(record.settingsJson||'{}');
          settings={...DEFAULT_EXAM_SETTINGS,...visibleSettings(privateSettings)};

          return {
            id: record.id,
            ...(details?{editRevision:rowEditRevision(record)}:{}),
            title: record.title,
            durationMinutes: record.durationMinutes,
            totalQuestions: record.totalQuestions,
            createdAt: record.createdAt.toISOString(),
            authorId: record.authorId,
            isPublic: record.isPublic,
            ...(withDetails?{author:withDetails.author?{id:withDetails.author.id,fullName:withDetails.author.fullName,phone:withDetails.author.phone}:null,submissionCount:withDetails._count.submissions}:{} ),
            questions,
            settings,
          };
        }
        return null; // A confirmed DB miss must not resurrect an old cached exam.
      } catch {
        throw new ExamReadUnavailable();
      }
    }
    if (process.env.NODE_ENV === 'production') throw new ExamReadUnavailable();
    const local = getLocalExam(id);
    if (local) {
      if (!local.settings) {
        local.settings = { ...DEFAULT_EXAM_SETTINGS };
      }
      local.editRevision??=randomBytes(32).toString('hex');
      return {
        ...local,
        submissionCount: getLocalSubmissions(local.id).length,
      };
    }
    return null;
  }

  public async listExams(authorId?: string,db:Pick<Prisma.TransactionClient,'exam'>=prisma): Promise<Exam[]> {
    if (isDatabaseConfigured) {
      try {
        const records = await db.exam.findMany({
          where: authorId ? { authorId } : undefined,
          include: {
            author: {
              select: { id: true, fullName: true, phone: true }
            },
            _count: {
              select: { submissions: true }
            }
          },
          orderBy: { createdAt: 'desc' },
        });

        return records.map(record => {
          let questions = [];
          try {
            questions = JSON.parse(record.questionsJson);
          } catch (e) {
            console.error('Failed to parse questionsJson for exam', record.id, e);
          }

          let settings: ExamSettings = { ...DEFAULT_EXAM_SETTINGS };
          try {
            if (record.settingsJson) {
              settings = { ...DEFAULT_EXAM_SETTINGS, ...visibleSettings(JSON.parse(record.settingsJson)) };
            }
          } catch (e) {
            console.error('Failed to parse settingsJson for exam', record.id, e);
          }

          return {
            id: record.id,
            editRevision:rowEditRevision(record),
            title: record.title,
            durationMinutes: record.durationMinutes,
            totalQuestions: record.totalQuestions,
            createdAt: record.createdAt.toISOString(),
            authorId: record.authorId,
            isPublic: record.isPublic,
            author: record.author ? { id: record.author.id, fullName: record.author.fullName, phone: record.author.phone } : null,
            submissionCount: (record as any)._count?.submissions || 0,
            questions,
            settings,
          };
        });
      } catch { throw new ExamReadUnavailable(); }
    }

    if (process.env.NODE_ENV === 'production') throw new ExamReadUnavailable();
    const local = listLocalExams();
    const result = authorId ? local.filter(e => e.authorId === authorId) : local;
    return result.map(e => ({
      ...e,
      editRevision:e.editRevision??(e.editRevision=randomBytes(32).toString('hex')),
      submissionCount: (e as any).submissionCount ?? getLocalSubmissions(e.id).length,
    }));
  }

  public async listOwnedExamSummaries(authorId?:string,db:Pick<Prisma.TransactionClient,'exam'>=prisma):Promise<Exam[]>{
    if(isDatabaseConfigured){
      const rows=await db.exam.findMany({where:authorId?{authorId}:undefined,
        select:{id:true,title:true,durationMinutes:true,totalQuestions:true,isPublic:true,createdAt:true,authorId:true,settingsJson:true,_count:{select:{submissions:true}}},
        orderBy:{createdAt:'desc'}});
      return rows.map(row=>({id:row.id,title:row.title,durationMinutes:row.durationMinutes,totalQuestions:row.totalQuestions,
        isPublic:row.isPublic,createdAt:row.createdAt.toISOString(),authorId:row.authorId,questions:[],submissionCount:row._count.submissions,
        settings:{...DEFAULT_EXAM_SETTINGS,...visibleSettings(JSON.parse(row.settingsJson||'{}'))}}));
    }
    return (await this.listExams(authorId,db)).map(e=>({...e,questions:[]}));
  }

  public async listPublicExams() {
    if(isDatabaseConfigured){
      try{
        const records=await prisma.exam.findMany({
          where:{isPublic:true},
          select:{id:true,title:true,durationMinutes:true,totalQuestions:true,isPublic:true,createdAt:true,_count:{select:{submissions:true}}},
          orderBy:{createdAt:'desc'},
        });
        return records.map(row=>({id:row.id,title:row.title,durationMinutes:row.durationMinutes,totalQuestions:row.totalQuestions,isPublic:row.isPublic,createdAt:row.createdAt.toISOString(),submissionCount:row._count.submissions}));
      }catch{throw new ExamReadUnavailable();}
    }
    if(process.env.NODE_ENV==='production')throw new ExamReadUnavailable();
    return listLocalExams().filter(e=>e.isPublic!==false).map(e=>({
      id:e.id,title:e.title,durationMinutes:e.durationMinutes,totalQuestions:e.totalQuestions,isPublic:e.isPublic,
      createdAt:e.createdAt,submissionCount:e.submissionCount??getLocalSubmissions(e.id).length,
    }));
  }

  public async deleteExam(id: string,expectedRevision?:string,authority?:ExamMutationAuthority,purgeCount?:number): Promise<boolean> {
    if (isDatabaseConfigured) {
      const count = await deleteEmptyExams([id],expectedRevision?{id,revision:expectedRevision}:undefined,authority,purgeCount);
      if (!count) return false;
    } else {
      if (process.env.NODE_ENV === 'production') throw new Error('PostgreSQL is required to delete an exam');
      if(expectedRevision!==undefined&&getLocalExam(id)?.editRevision!==expectedRevision)throw new ExamEditConflict();
      if (getLocalSubmissions(id).length || [...memorySubmissions.values()].some(s => s.examId === id)) {
        throw new ExamHasSubmissions();
      }
    }
    // Invalidate local cache only after confirmed deletion.
    const deleted = deleteLocalExam(id);
    return isDatabaseConfigured || deleted;
  }

  public async submitExam(params: SubmitExamParams, { durable = false, receivedAt = Date.now(), access }: {durable?:boolean;receivedAt?:number;access?:{manager:boolean;ticket?:unknown;session?:SessionIdentity}} = {}): Promise<Submission & {alreadySubmitted?:true}> {
    if (durable && !isDatabaseConfigured && process.env.NODE_ENV === 'production') {
      throw new Error('PostgreSQL is required to submit an exam');
    }
    const submissionId = params.attemptId
      ? submissionIdForAttempt(params.examId,params.userId??null,params.attemptId)
      : `sub-${randomUUID()}`;
    const checkAccess=(exam:Pick<Exam,'id'|'authorId'|'isPublic'|'settings'>,manager=access?.manager)=>{
      if(!access||manager||(params.userId&&params.userId===exam.authorId))return;
      if(exam.isPublic===false||!permitsStoredPin(exam.id,exam.settings,access.ticket,receivedAt))throw new ExamAccessChanged();
    };
    const grade = (exam: Pick<Exam,'id'|'questions'|'settings'>): Submission => {
      const binding=params.attemptId&&params.examVersion?{examId:exam.id,attemptId:params.attemptId,userId:params.userId??null,examVersion:params.examVersion}:undefined;
      checkSubmissionWindow(exam.settings,receivedAt,binding,params.attemptToken);
      if (params.examVersion !== undefined && params.examVersion !== examVersion(exam)) throw new ExamVersionChanged();
      if(!answersFitQuestions(exam.questions,params.answers||{}))throw new InvalidAnswersForExam();
      const { score, totalScore } = calculateSubmissionScore(exam, params.answers || {});
      return {
        id:submissionId, examId:params.examId, userId:params.userId ?? null,
        studentName:params.studentName || 'Học sinh', studentPhone:params.studentPhone || null,
        answers:params.answers || {}, score, totalScore, submittedAt:new Date().toISOString(),
        proctoringReport:normalizeProctoringReport(params.proctoringReport),
      };
    };
    if (!isDatabaseConfigured) {
      const exam = getLocalExam(params.examId);
      if (!exam) throw new Error('Exam not found');
      checkAccess(exam);
      const prior = params.attemptId ? memorySubmissions.get(submissionId) : undefined;
      if (prior) return {...prior,alreadySubmitted:true};
      const submission = grade(exam);
      saveLocalSubmission(submission);
      memorySubmissions.set(submissionId,submission);
      return submission;
    }

    return prisma.$transaction(async tx => {
      await tx.$queryRaw(Prisma.sql`SELECT id FROM exams WHERE id = ${params.examId} FOR UPDATE`);
      const row = await tx.exam.findUnique({where:{id:params.examId}});
      if (!row) throw new Error('Exam not found');
      const settings=JSON.parse(row.settingsJson||'{}');
      let manager=access?.manager;
      if(access?.session){
        if(params.userId!==access.session.userId)throw new InvalidAuthSession();
        manager=isAdminOrOwner(await lockSessionActor(tx,access.session));
      }
      checkAccess({...row,settings},manager);
      // Keep authorized retry idempotent even if a previous response was lost.
      const include = {user:{select:{id:true,fullName:true,phone:true,email:true}}} as const;
      const prior = params.attemptId ? await tx.submission.findUnique({where:{id:submissionId},include}) : null;
      if (prior) {
        return {alreadySubmitted:true as const,id:prior.id,examId:prior.examId,...(prior.paperId?{paperId:prior.paperId}:{}),userId:prior.userId,studentName:prior.studentName,
          studentPhone:prior.studentPhone,score:prior.score,totalScore:prior.totalScore,
          ...readStoredAnswers(prior.answersJson),proctoringReport:readProctoringReport(prior.proctoringReportJson),
          submittedAt:prior.submittedAt.toISOString(),user:prior.user};
      }
      let questions=JSON.parse(row.questionsJson),paperId:string|null=null;
      const version=examVersion({id:row.id,questions});
      if(params.examVersion!==undefined&&params.examVersion!==version){
        // Only a valid signed attempt issued for this old paper may finish it.
        if(!params.attemptId||!readAttemptToken(params.attemptToken,{examId:row.id,attemptId:params.attemptId,userId:params.userId??null,examVersion:params.examVersion}))throw new ExamVersionChanged();
        const preserved=await tx.examPaper.findFirst({where:{id:params.examVersion,examId:row.id}});
        if(!preserved)throw new ExamVersionChanged();
        questions=JSON.parse(preserved.questionsJson);paperId=preserved.id;
      }
      const submission = grade({id:row.id,questions,settings});
      let safeUserId = params.userId ?? null;
      if (!durable && safeUserId && !await tx.user.findUnique({where:{id:safeUserId},select:{id:true}})) safeUserId = null;
      const record = await tx.submission.create({
        data:{id:submission.id,examId:submission.examId,userId:safeUserId,paperId,
          studentName:submission.studentName,studentPhone:submission.studentPhone,
          score:submission.score,totalScore:submission.totalScore,
          answersJson:JSON.stringify(submission.answers),proctoringReportJson:JSON.stringify(submission.proctoringReport)},
        include,
      });
      return {...submission,userId:record.userId,submittedAt:record.submittedAt.toISOString(),user:record.user};
    },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
  }

  /** Read-only confirmation: do not load answers, regrade, or create anything. */
  public async confirmSubmittedAttempt(examId:string,userId:string|null,attemptId:string,db:Pick<Prisma.TransactionClient,'submission'>=prisma):Promise<string|null> {
    const id=submissionIdForAttempt(examId,userId,attemptId);
    if(isDatabaseConfigured){
      const record=await db.submission.findUnique({where:{id},select:{id:true,examId:true,userId:true}});
      return record&&record.examId===examId&&record.userId===userId?record.id:null;
    }
    if(process.env.NODE_ENV==='production')throw new Error('PostgreSQL is required to confirm a submission');
    const record=memorySubmissions.get(id);
    return record&&record.examId===examId&&(record.userId??null)===userId?record.id:null;
  }

  public async getSubmission(id: string,db:Pick<Prisma.TransactionClient,'submission'>=prisma): Promise<Submission | null> {
    if (isDatabaseConfigured) {
      try {
        const record = await db.submission.findUnique({
          where: { id },
          include: {
            user: {
              select: { id: true, fullName: true, phone: true, email: true },
            },
          },
        });
        if (record) {
          const storedAnswers=readStoredAnswers(record.answersJson);
          const proctoringReport=readProctoringReport(record.proctoringReportJson);



          return {
            id: record.id,
            examId: record.examId,
            ...(record.paperId?{paperId:record.paperId}:{}),
            userId: record.userId,
            studentName: record.studentName,
            studentPhone: record.studentPhone,
            ...storedAnswers,
            score: record.score,
            totalScore: record.totalScore,
            submittedAt: record.submittedAt.toISOString(),
            proctoringReport,
            user: record.user,
          };
        }
        return null; // A confirmed miss must not resurrect a cached submission.
      } catch {
        throw new Error('Cannot load submission');
      }
    }
    if (process.env.NODE_ENV === 'production') throw new Error('PostgreSQL is required to read submissions');
    return memorySubmissions.get(id) || null;
  }

  /** Attach historical questions without changing today's result access policy. */
  public async getSubmissionPapers(exam:Exam,submissions:Submission[],db:Pick<Prisma.TransactionClient,'examPaper'>=prisma):Promise<Record<string,Exam>>{
    const ids=[...new Set(submissions.flatMap(s=>s.paperId?[s.paperId]:[]))];
    if(!ids.length)return {};
    const rows=await db.examPaper.findMany({where:{examId:exam.id,id:{in:ids}}});
    if(rows.length!==ids.length)throw new ExamReadUnavailable();
    return Object.fromEntries(rows.map(row=>{
      const questions=JSON.parse(row.questionsJson);
      if(!Array.isArray(questions)||examVersion({id:exam.id,questions})!==row.id)throw new ExamReadUnavailable();
      return [row.id,{...exam,title:row.title,durationMinutes:row.durationMinutes,totalQuestions:questions.length,questions}];
    }));
  }

  /** Lightweight, account-bound score rows: no answers, phone, user relation or proctoring JSON. */
  public async getLeaderboardRows(examId:string,db:Pick<Prisma.TransactionClient,'submission'>=prisma):Promise<RankedSubmission[]>{
    if(isDatabaseConfigured){
      const rows=await db.submission.findMany({
        where:{examId,userId:{not:null}},
        select:{id:true,userId:true,studentName:true,score:true,totalScore:true,submittedAt:true},
        orderBy:[{submittedAt:'desc'},{id:'desc'}],
        distinct:['userId'],
      });
      return latestAccountScores(rows.map(row=>({...row,submittedAt:row.submittedAt.toISOString()})));
    }
    if(process.env.NODE_ENV==='production')throw new ExamReadUnavailable();
    return latestAccountScores([...memorySubmissions.values()].filter(s=>s.examId===examId).map(({id,userId,studentName,score,totalScore,submittedAt})=>({id,userId,studentName,score,totalScore,submittedAt})));
  }

  /** Read history metadata plus current result policy in one query. Only the
   * detail endpoint may load old answer sheets or question versions. */
  public async getHistoryRows(userId:string,db:Pick<Prisma.TransactionClient,'submission'>=prisma){
    if(isDatabaseConfigured){
      const rows=await db.submission.findMany({
        where:{userId},
        select:{id:true,examId:true,score:true,totalScore:true,submittedAt:true,
          exam:{select:{title:true,authorId:true,settingsJson:true}}},
        orderBy:[{submittedAt:'desc'},{id:'desc'}],
      });
      return rows.map(row=>({id:row.id,examId:row.examId,score:row.score,totalScore:row.totalScore,submittedAt:row.submittedAt.toISOString(),
        exam:{title:row.exam.title,authorId:row.exam.authorId,settings:{...DEFAULT_EXAM_SETTINGS,...visibleSettings(JSON.parse(row.exam.settingsJson||'{}'))}}}));
    }
    if(process.env.NODE_ENV==='production')throw new ExamReadUnavailable();
    return Promise.all([...memorySubmissions.values()].filter(s=>s.userId===userId).map(async row=>{
      const exam=await this.getExam(row.examId);
      return {id:row.id,examId:row.examId,score:row.score,totalScore:row.totalScore,submittedAt:row.submittedAt,
        exam:exam?{title:exam.title,authorId:exam.authorId,settings:exam.settings}:null};
    }));
  }

  public async getSubmissions(examId?: string, userId?: string,db:Pick<Prisma.TransactionClient,'submission'>=prisma): Promise<Submission[]> {
    if (isDatabaseConfigured) {
      try {
        const records = await db.submission.findMany({
          where: { ...(examId ? { examId } : {}), ...(userId ? { userId } : {}) },
          include: {
            user: {
              select: { id: true, fullName: true, phone: true, email: true },
            },
          },
          orderBy: { submittedAt: 'desc' },
        });

        return records.map(record => {
          const storedAnswers=readStoredAnswers(record.answersJson);
          const proctoringReport=readProctoringReport(record.proctoringReportJson);



          return {
            id: record.id,
            examId: record.examId,
            ...(record.paperId?{paperId:record.paperId}:{}),
            userId: record.userId,
            studentName: record.studentName,
            studentPhone: record.studentPhone,
            ...storedAnswers,
            score: record.score,
            totalScore: record.totalScore,
            submittedAt: record.submittedAt.toISOString(),
            proctoringReport,
            user: record.user,
          };
        });
      } catch {
        throw new Error('Cannot load submissions');
      }
    }
    if (process.env.NODE_ENV === 'production') throw new Error('PostgreSQL is required to read submissions');
    return Array.from(memorySubmissions.values()).filter(s =>
      (!examId || s.examId === examId) && (!userId || s.userId === userId));
  }
}

export const examService = new ExamService();
