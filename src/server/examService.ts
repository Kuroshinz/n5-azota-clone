import { protect, visibleSettings, migratePin } from './examPin';
import { Exam, OptionKey, StudentAnswerValue, Submission, DEFAULT_EXAM_SETTINGS, ExamSettings } from '../types/exam';
import { ProctoringReport } from '../types/proctoring';
import { parseExamText } from '../parser/examParser';
import { calculateScore, getExam as getLocalExam, saveExam as saveLocalExam, listExams as listLocalExams, getSubmissions as getLocalSubmissions, saveSubmission as saveLocalSubmission, deleteExam as deleteLocalExam } from '../storage/examStorage';
import { prisma, isDatabaseConfigured } from './prisma';
import { deleteEmptyExams, ExamHasSubmissions } from './examDeletion';
import { createHash, randomUUID } from 'node:crypto';

export interface SubmitExamParams {
  attemptId?: string;
  examId: string;
  userId?: string | null;
  studentName?: string;
  studentPhone?: string | null;
  answers: Record<number, StudentAnswerValue>;
  proctoringReport: ProctoringReport;
}

const DEFAULT_PROCTORING_REPORT: ProctoringReport = {
  outScreenCount: 0,
  fullscreenExitCount: 0,
  totalOutDurationSeconds: 0,
  events: [],
};

// In-memory fallback submissions when PostgreSQL is unavailable (stored on globalThis for Next.js webpack consistency)
const globalForExamService = globalThis as unknown as {
  __memoryExamServiceSubmissions?: Map<string, Submission>;
};
const memorySubmissions = globalForExamService.__memoryExamServiceSubmissions || new Map<string, Submission>();
globalForExamService.__memoryExamServiceSubmissions = memorySubmissions;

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

  public async saveExam(exam: Exam, { durable = false, source = '' } = {}): Promise<Exam> {
    if (!exam.settings) {
      exam.settings = { ...DEFAULT_EXAM_SETTINGS };
    }
    if (durable && !isDatabaseConfigured && process.env.NODE_ENV === 'production') {
      throw new Error('PostgreSQL is required to publish an exam');
    }
    const privateSettings = await protect(exam.id, exam.settings, source);
    exam.settings = visibleSettings(privateSettings) as ExamSettings;
    if (!isDatabaseConfigured) saveLocalExam(exam);

    if (isDatabaseConfigured) {
      const questionsJson = JSON.stringify(exam.questions || []);
      const settingsJson = JSON.stringify(privateSettings);

      // Verify authorId exists in DB to prevent foreign key violation P2003
      let safeAuthorId = durable ? exam.authorId ?? null : null;
      if (!durable && exam.authorId) {
        try {
          const authorRecord = await prisma.user.findUnique({
            where: { id: exam.authorId },
            select: { id: true },
          });
          if (authorRecord) {
            safeAuthorId = authorRecord.id;
          }
        } catch {
          safeAuthorId = null;
        }
      }

      try {
        await prisma.exam.upsert({
          where: { id: exam.id },
          create: {
            id: exam.id,
            title: exam.title,
            durationMinutes: exam.durationMinutes || 45,
            totalQuestions: exam.totalQuestions || exam.questions?.length || 0,
            questionsJson,
            settingsJson,
            authorId: safeAuthorId,
            isPublic: exam.isPublic !== undefined ? exam.isPublic : true,
            createdAt: exam.createdAt ? new Date(exam.createdAt) : new Date(),
          },
          update: {
            title: exam.title,
            durationMinutes: exam.durationMinutes || 45,
            totalQuestions: exam.totalQuestions || exam.questions?.length || 0,
            questionsJson,
            settingsJson,
            authorId: safeAuthorId !== null ? safeAuthorId : undefined,
            isPublic: exam.isPublic !== undefined ? exam.isPublic : undefined,
          },
        });
      } catch (e: any) {
        if (durable || privateSettings.pinDigest) throw e;
        console.warn('Prisma upsert retry without authorId:', e.message);
        // Fallback retry with authorId: null to guarantee exam is persisted in DB!
        try {
          await prisma.exam.upsert({
            where: { id: exam.id },
            create: {
              id: exam.id,
              title: exam.title,
              durationMinutes: exam.durationMinutes || 45,
              totalQuestions: exam.totalQuestions || exam.questions?.length || 0,
              questionsJson,
              settingsJson,
              authorId: null,
              isPublic: exam.isPublic !== undefined ? exam.isPublic : true,
              createdAt: exam.createdAt ? new Date(exam.createdAt) : new Date(),
            },
            update: {
              title: exam.title,
              durationMinutes: exam.durationMinutes || 45,
              totalQuestions: exam.totalQuestions || exam.questions?.length || 0,
              questionsJson,
              settingsJson,
              isPublic: exam.isPublic !== undefined ? exam.isPublic : undefined,
            },
          });
        } catch (retryErr: any) {
          console.error('Prisma failed completely in saveExam:', retryErr.message);
        }
      }
    }
    if (isDatabaseConfigured) saveLocalExam(exam);
    return exam;
  }

  public async getExam(id: string): Promise<Exam | null> {
    if (isDatabaseConfigured) {
      try {
        const record = await prisma.exam.findUnique({
          where: { id },
          include: {
            author: {
              select: { id: true, fullName: true, phone: true }
            },
            _count: {
              select: { submissions: true }
            }
          }
        });
        if (record) {
          let questions = [];
          try {
            questions = JSON.parse(record.questionsJson);
          } catch (e) {
            console.error('Failed to parse questionsJson for exam', id, e);
          }

          let settings: ExamSettings = { ...DEFAULT_EXAM_SETTINGS };
          if (record.settingsJson) {
            settings = { ...DEFAULT_EXAM_SETTINGS, ...visibleSettings(await migratePin(id,record.settingsJson)) };
          }

          return {
            id: record.id,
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
        }
        return null; // A confirmed DB miss must not resurrect an old cached exam.
      } catch {
        if (process.env.NODE_ENV === 'production') throw new Error('Cannot load exam');
        // Fallback below
      }
    }

    const local = getLocalExam(id);
    if (local) {
      if (!local.settings) {
        local.settings = { ...DEFAULT_EXAM_SETTINGS };
      }
      return {
        ...local,
        submissionCount: getLocalSubmissions(local.id).length,
      };
    }
    return null;
  }

  public async listExams(authorId?: string): Promise<Exam[]> {
    if (isDatabaseConfigured) {
      try {
        const records = await prisma.exam.findMany({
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
      } catch {}
    }

    const local = listLocalExams();
    const result = authorId ? local.filter(e => e.authorId === authorId) : local;
    return result.map(e => ({
      ...e,
      submissionCount: (e as any).submissionCount ?? getLocalSubmissions(e.id).length,
    }));
  }

  public async deleteExam(id: string): Promise<boolean> {
    if (isDatabaseConfigured) {
      const count = await deleteEmptyExams([id]);
      if (!count) return false;
    } else {
      if (process.env.NODE_ENV === 'production') throw new Error('PostgreSQL is required to delete an exam');
      if (getLocalSubmissions(id).length || [...memorySubmissions.values()].some(s => s.examId === id)) {
        throw new ExamHasSubmissions();
      }
    }
    // Invalidate local cache only after confirmed deletion.
    const deleted = deleteLocalExam(id);
    return isDatabaseConfigured || deleted;
  }

  public async submitExam(params: SubmitExamParams, { durable = false } = {}): Promise<Submission> {
    if (durable && !isDatabaseConfigured && process.env.NODE_ENV === 'production') {
      throw new Error('PostgreSQL is required to submit an exam');
    }
    const exam = await this.getExam(params.examId);
    if (!exam) {
      throw new Error(`Exam with id ${params.examId} not found`);
    }

    const { score, totalScore } = calculateScore(exam, params.answers);

    const submissionId = params.attemptId
      ? 'sub-' + createHash('sha256').update(JSON.stringify([params.examId, params.userId ?? null, params.attemptId])).digest('hex')
      : `sub-${randomUUID()}`;
    if (!isDatabaseConfigured && params.attemptId) {
      const existing = memorySubmissions.get(submissionId);
      if (existing) return existing;
    }
    const answersJson = JSON.stringify(params.answers || {});
    const proctoringReportJson = JSON.stringify(params.proctoringReport || DEFAULT_PROCTORING_REPORT);

    const submissionObj: Submission = {
      id: submissionId,
      examId: params.examId,
      userId: params.userId || null,
      studentName: params.studentName || 'Học sinh',
      studentPhone: params.studentPhone || null,
      answers: params.answers,
      score,
      totalScore,
      submittedAt: new Date().toISOString(),
      proctoringReport: params.proctoringReport,
    };

    if (!durable || !isDatabaseConfigured) {
      saveLocalSubmission(submissionObj);
      memorySubmissions.set(submissionId, submissionObj);
    }

    if (isDatabaseConfigured) {
      // 1. Ensure exam exists in PostgreSQL so foreign key doesn't reject submission
      if (!durable) try {
        const dbExam = await prisma.exam.findUnique({
          where: { id: params.examId },
          select: { id: true },
        });
        if (!dbExam) {
          const localE = getLocalExam(params.examId);
          if (localE) {
            await this.saveExam(localE);
          }
        }
      } catch {}

      // 2. Validate userId in PostgreSQL
      let safeUserId = durable ? params.userId ?? null : null;
      if (!durable && params.userId) {
        try {
          const userRec = await prisma.user.findUnique({
            where: { id: params.userId },
            select: { id: true },
          });
          if (userRec) {
            safeUserId = userRec.id;
          }
        } catch {
          safeUserId = null;
        }
      }

      try {
        const record = await prisma.submission.create({
          data: {
            id: submissionId,
            examId: params.examId,
            userId: safeUserId,
            studentName: params.studentName || 'Học sinh',
            studentPhone: params.studentPhone || null,
            score,
            totalScore,
            answersJson,
            proctoringReportJson,
          },
          include: {
            user: {
              select: { id: true, fullName: true, phone: true, email: true },
            },
          },
        });

        return {
          id: record.id,
          examId: record.examId,
          userId: record.userId,
          studentName: record.studentName,
          studentPhone: record.studentPhone,
          answers: params.answers,
          score: record.score,
          totalScore: record.totalScore,
          submittedAt: record.submittedAt.toISOString(),
          proctoringReport: params.proctoringReport,
          user: record.user,
        };
      } catch (e: any) {
        if (params.attemptId && e.code === 'P2002') {
          const existing = await this.getSubmission(submissionId);
          if (existing) return existing;
        }
        if (durable) throw e;
        console.warn('Prisma retry submission with safe fallback:', e.message);
        try {
          const record = await prisma.submission.create({
            data: {
              id: submissionId,
              examId: params.examId,
              userId: null,
              studentName: params.studentName || 'Học sinh',
              studentPhone: params.studentPhone || null,
              score,
              totalScore,
              answersJson,
              proctoringReportJson,
            },
          });
          return {
            id: record.id,
            examId: record.examId,
            userId: record.userId,
            studentName: record.studentName,
            studentPhone: record.studentPhone,
            answers: params.answers,
            score: record.score,
            totalScore: record.totalScore,
            submittedAt: record.submittedAt.toISOString(),
            proctoringReport: params.proctoringReport,
          };
        } catch (subErr: any) {
          console.error('Prisma failed completely in submitExam:', subErr.message);
        }
      }
    }

    return submissionObj;
  }

  public async getSubmission(id: string): Promise<Submission | null> {
    if (isDatabaseConfigured) {
      try {
        const record = await prisma.submission.findUnique({
          where: { id },
          include: {
            user: {
              select: { id: true, fullName: true, phone: true, email: true },
            },
          },
        });
        if (record) {
          let answers: Record<number, StudentAnswerValue> = {};
          let proctoringReport: ProctoringReport = { ...DEFAULT_PROCTORING_REPORT };

          try {
            answers = JSON.parse(record.answersJson);
          } catch (e) {
            console.error('Failed to parse answersJson for submission', id, e);
          }

          try {
            proctoringReport = JSON.parse(record.proctoringReportJson);
          } catch (e) {
            console.error('Failed to parse proctoringReportJson for submission', id, e);
          }

          return {
            id: record.id,
            examId: record.examId,
            userId: record.userId,
            studentName: record.studentName,
            studentPhone: record.studentPhone,
            answers,
            score: record.score,
            totalScore: record.totalScore,
            submittedAt: record.submittedAt.toISOString(),
            proctoringReport,
            user: record.user,
          };
        }
      } catch {}
    }

    return memorySubmissions.get(id) || null;
  }

  public async getSubmissions(examId?: string): Promise<Submission[]> {
    if (isDatabaseConfigured) {
      try {
        const records = await prisma.submission.findMany({
          where: examId ? { examId } : undefined,
          include: {
            user: {
              select: { id: true, fullName: true, phone: true, email: true },
            },
          },
          orderBy: { submittedAt: 'desc' },
        });

        return records.map(record => {
          let answers: Record<number, StudentAnswerValue> = {};
          let proctoringReport: ProctoringReport = { ...DEFAULT_PROCTORING_REPORT };

          try {
            answers = JSON.parse(record.answersJson);
          } catch (e) {
            console.error('Failed to parse answersJson', record.id, e);
          }

          try {
            proctoringReport = JSON.parse(record.proctoringReportJson);
          } catch (e) {
            console.error('Failed to parse proctoringReportJson', record.id, e);
          }

          return {
            id: record.id,
            examId: record.examId,
            userId: record.userId,
            studentName: record.studentName,
            studentPhone: record.studentPhone,
            answers,
            score: record.score,
            totalScore: record.totalScore,
            submittedAt: record.submittedAt.toISOString(),
            proctoringReport,
            user: record.user,
          };
        });
      } catch {}
    }

    const all = Array.from(memorySubmissions.values());
    if (examId) {
      return all.filter(s => s.examId === examId);
    }
    return all;
  }
}

export const examService = new ExamService();
