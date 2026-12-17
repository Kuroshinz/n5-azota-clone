import { describe, it, expect } from 'vitest';
import { prisma } from '../src/server/prisma';
import { deleteEmptyExams, ExamHasSubmissions } from '../src/server/examDeletion';

// Opt-in only against a fresh, disposable local PostgreSQL database.
// Never point the standard test suite or this test at production.
const enabled = process.env.ZENOX_QA_LOCAL_DB === '1' &&
  /^postgresql:\/\/[^/]+@127\.0\.0\.1:\d+\/zenox_qa_delete(?:\?|$)/.test(process.env.DATABASE_URL || '');

describe.skipIf(!enabled)('PostgreSQL exam deletion concurrency (disposable localhost)', () => {
  const create = (id: string) => prisma.exam.create({data:{id,title:'Local deletion QA',questionsJson:'[]'}});
  it('rejects a bulk delete atomically when one selected exam has a submission', async () => {
    const ids = [crypto.randomUUID(),crypto.randomUUID()];
    await Promise.all(ids.map(create));
    await prisma.submission.create({data:{id:crypto.randomUUID(),examId:ids[1],answersJson:'{}',proctoringReportJson:'{}'}});
    await expect(deleteEmptyExams(ids)).rejects.toBeInstanceOf(ExamHasSubmissions);
    expect(await prisma.exam.count({where:{id:{in:ids}}})).toBe(2);
    expect(await prisma.submission.count({where:{examId:ids[1]}})).toBe(1);
    expect(await deleteEmptyExams([ids[0]])).toBe(1);
  });
  it('waits for a concurrent submission commit, then refuses deletion', async () => {
    const id = crypto.randomUUID();
    await create(id);
    let inserted!: () => void;
    let release!: () => void;
    const insertionReady = new Promise<void>(resolve => { inserted = resolve; });
    const hold = new Promise<void>(resolve => { release = resolve; });
    const writing = prisma.$transaction(async tx => {
      await tx.submission.create({data:{id:crypto.randomUUID(),examId:id,answersJson:'{}',proctoringReportJson:'{}'}});
      inserted();
      await hold;
    });
    await insertionReady;
    const removal = deleteEmptyExams([id]).then(() => 'deleted', err => err instanceof ExamHasSubmissions ? 'blocked' : 'error');
    // Give the delete transaction a chance to contend with the uncommitted FK insert.
    await new Promise(resolve => setTimeout(resolve, 150));
    release();
    await writing;
    expect(await removal).toBe('blocked');
    expect(await prisma.exam.count({where:{id}})).toBe(1);
    expect(await prisma.submission.count({where:{examId:id}})).toBe(1);
  });
});
