import { mainPostgresTestEnabled } from '../qa/testDbGuard';
import { describe, it, expect } from 'vitest';
import { prisma } from '../src/server/prisma';
import {ExamEditConflict,rowEditRevision} from '../src/server/examVersion';
import { deleteEmptyExams, ExamHasSubmissions } from '../src/server/examDeletion';

// Opt-in only against a fresh, disposable local PostgreSQL database.
// Never point the standard test suite or this test at production.
const enabled = mainPostgresTestEnabled(process.env);

describe.skipIf(!enabled)('PostgreSQL exam deletion concurrency (disposable localhost)', () => {
  const create = (id: string) => prisma.exam.create({data:{id,title:'Local deletion QA',questionsJson:'[]'}});
  it('does not delete after a concurrent committed metadata/owner change',async()=>{
    const id=crypto.randomUUID();
    const owner=await prisma.user.create({data:{fullName:'QA New Owner',phone:'qa-delete-'+id,passwordHash:'fixture-only'}});
    const row=await create(id),revision=rowEditRevision(row);
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r});const hold=new Promise<void>(r=>{release=r});
    const editor=prisma.$transaction(async tx=>{
      await tx.exam.update({where:{id},data:{title:'Changed before locked delete',authorId:owner.id}});
      entered();await hold;
    });
    await ready;
    const removal=deleteEmptyExams([id],{id,revision}).then(()=>null,e=>e);
    await new Promise(r=>setTimeout(r,150));release();await editor;
    expect(await removal).toBeInstanceOf(ExamEditConflict);
    expect(await prisma.exam.findUnique({where:{id}})).toMatchObject({title:'Changed before locked delete',authorId:owner.id});
  });
  it('refuses every confirmed bulk deletion when one locked sibling changes',async()=>{
    const ids=[crypto.randomUUID(),crypto.randomUUID()].sort();
    const rows=await Promise.all(ids.map(create)),revisions=rows.map(r=>({id:r.id,revision:rowEditRevision(r)}));
    let entered!:()=>void,release!:()=>void;
    const ready=new Promise<void>(r=>{entered=r});const hold=new Promise<void>(r=>{release=r});
    const editor=prisma.$transaction(async tx=>{
      await tx.exam.update({where:{id:ids[1]},data:{title:'Changed sibling during bulk confirmation'}});
      entered();await hold;
    });
    await ready;
    const removal=deleteEmptyExams(ids,revisions).then(()=>null,e=>e);
    await new Promise(r=>setTimeout(r,150));release();await editor;
    expect(await removal).toBeInstanceOf(ExamEditConflict);
    expect(await prisma.exam.count({where:{id:{in:ids}}})).toBe(2);
    const now=await prisma.exam.findMany({where:{id:{in:ids}}});
    expect(await deleteEmptyExams(ids,now.map(r=>({id:r.id,revision:rowEditRevision(r)})))).toBe(2);
  });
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
