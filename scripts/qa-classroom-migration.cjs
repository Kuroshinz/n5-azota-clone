// Production migration rehearsal against synthetic, disposable data only.
const assert=require('node:assert/strict'),{PrismaClient}=require('@prisma/client'),{spawnSync}=require('node:child_process');
const url=new URL(process.env.DATABASE_URL);
assert.equal(process.env.ZENOX_QA_LOCAL_DB,'1');assert.equal(url.protocol,'postgresql:');assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/zenox_qa_classroom');assert.ok(url.port);assert.equal(url.search,'');assert.equal(url.hash,'');assert.ok(!process.env.DIRECT_URL&&!process.env.SHADOW_DATABASE_URL);
const db=new PrismaClient();
(async()=>{try{
 const u=await db.user.create({data:{phone:'0909900001',fullName:'QA migration fixture',passwordHash:'QA-not-real'}});
 const exam=await db.exam.create({data:{id:'qa-migration-exam',title:'QA Existing Exam',authorId:u.id,questionsJson:'[]',durationMinutes:45,totalQuestions:0}});
 await db.submission.create({data:{id:'qa-migration-grade',examId:exam.id,userId:u.id,studentName:u.fullName,score:0,totalScore:10,answersJson:'{}',proctoringReportJson:'{}'}});
 const snapshot=()=>Promise.all([db.user.findMany({orderBy:{id:'asc'}}),db.exam.findMany({orderBy:{id:'asc'}}),db.submission.findMany({orderBy:{id:'asc'}})]);
 const before=await snapshot();
 assert.equal((await db.$queryRaw`SELECT to_regclass('public.zenox_classroom_schema_v1') IS NULL AS missing`)[0].missing,true);
 const apply=spawnSync(process.execPath,['node_modules/prisma/build/index.js','db','execute','--url',process.env.DATABASE_URL,'--file','prisma/classroom-v1.sql'],{encoding:'utf8'});
 assert.equal(apply.status,0,apply.stderr||apply.stdout);
 assert.deepEqual(await snapshot(),before);
 assert.equal((await db.$queryRaw`SELECT version FROM zenox_classroom_schema_v1`)[0].version,1);
 console.log('PASS additive migration preserved all synthetic users, exams and submissions exactly');
}finally{await db.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
