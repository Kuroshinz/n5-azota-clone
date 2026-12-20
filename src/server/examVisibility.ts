import {requireExamAuthority,type ExamMutationAuthority} from './examAuthority';
import {Prisma} from '@prisma/client';
import {prisma} from './prisma';
import {ExamEditConflict,rowEditRevision} from './examVersion';
import {type ExamDeletionRevision} from './examDeletion';
import {examPublicationError} from '@/utils/examPublication';
import {visibleSettings} from './examPin';

export class InvalidExamPublication extends Error {
 constructor(message:string){super(message);}
}

/** Serialize visibility changes with paper edits, clone, deletion and grading.
 * Do not rewrite questions, settings, PIN or historic submissions. */
export async function updateExamVisibility(ids:string[],isPublic:boolean,expected?:ExamDeletionRevision[],authority?:ExamMutationAuthority){
 const unique=[...new Set(ids)].sort();
 const revisions=expected&&new Map(expected.map(e=>[e.id,e.revision]));
 if(revisions&&(revisions.size!==unique.length||unique.some(id=>!revisions.has(id))))throw new ExamEditConflict();
 return prisma.$transaction(async tx=>{
  const locked=await tx.$queryRaw<{id:string}[]>(Prisma.sql`SELECT id FROM exams WHERE id IN (${Prisma.join(unique)}) ORDER BY id FOR UPDATE`);
  const lockedIds=locked.map(r=>r.id);
  if(authority)await requireExamAuthority(tx,{...authority,adminOnly:true});
  if(revisions&&(lockedIds.length!==unique.length||lockedIds.some(id=>!revisions.has(id))))throw new ExamEditConflict();
  if(!lockedIds.length)return {count:0,exam:undefined};
  const rows=await tx.exam.findMany({where:{id:{in:lockedIds}}});
  if(rows.length!==lockedIds.length)throw new ExamEditConflict();
  if(revisions&&rows.some(row=>rowEditRevision(row)!==revisions.get(row.id)))throw new ExamEditConflict();
  if(isPublic)for(const row of rows){
   let issue:string|null;
   try{
    const raw=JSON.parse(row.settingsJson||'{}');
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||
      raw.password!==undefined&&typeof raw.password!=='string'||
      raw.pinDigest!==undefined&&(typeof raw.pinDigest!=='string'||!raw.pinDigest))
      throw new Error('Invalid stored settings');
    issue=examPublicationError({...row,questions:JSON.parse(row.questionsJson),settings:visibleSettings(raw)});
   }catch{issue='Dữ liệu đề đã lưu không hợp lệ. Hãy sửa đề trước khi công khai.';}
   if(issue)throw new InvalidExamPublication(issue);
  }
  const result=await tx.exam.updateMany({where:{id:{in:lockedIds}},data:{isPublic}});
  return {count:result.count,exam:rows.length===1?{id:rows[0].id,title:rows[0].title,isPublic}:undefined};
 },{isolationLevel:Prisma.TransactionIsolationLevel.ReadCommitted});
}
