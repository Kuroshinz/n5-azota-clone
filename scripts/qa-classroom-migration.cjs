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
 // Emulate Supabase's client roles and default grants on new objects.
 await db.$executeRawUnsafe('CREATE ROLE anon NOLOGIN');
 await db.$executeRawUnsafe('CREATE ROLE authenticated NOLOGIN');
 await db.$executeRawUnsafe('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated');
 const before=await snapshot();
 assert.equal((await db.$queryRaw`SELECT to_regclass('public.zenox_classroom_schema_v1') IS NULL AS missing`)[0].missing,true);
 const apply=spawnSync(process.execPath,['node_modules/prisma/build/index.js','db','execute','--url',process.env.DATABASE_URL,'--file','prisma/classroom-v1.sql'],{encoding:'utf8'});
 assert.equal(apply.status,0,apply.stderr||apply.stdout);
 const roles=spawnSync(process.execPath,['node_modules/prisma/build/index.js','db','execute','--url',process.env.DATABASE_URL,'--file','prisma/classroom-v2-roles.sql'],{encoding:'utf8'});
 assert.equal(roles.status,0,roles.stderr||roles.stdout);
 const lifecycle=spawnSync(process.execPath,['node_modules/prisma/build/index.js','db','execute','--url',process.env.DATABASE_URL,'--file','prisma/exam-lifecycle-v3.sql'],{encoding:'utf8'});
 assert.equal(lifecycle.status,0,lifecycle.stderr||lifecycle.stdout);
 const shuffle=spawnSync(process.execPath,['node_modules/prisma/build/index.js','db','execute','--url',process.env.DATABASE_URL,'--file','prisma/classroom-v4-shuffle.sql'],{encoding:'utf8'});
 assert.equal(shuffle.status,0,shuffle.stderr||shuffle.stdout);
 assert.equal((await db.$queryRaw`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema='public' AND table_name='zenox_assignments' AND column_name IN ('shuffle_questions','shuffle_options') AND is_nullable='NO' AND column_default='false'`)[0].n,2);
 const audit=spawnSync(process.execPath,['node_modules/prisma/build/index.js','db','execute','--url',process.env.DATABASE_URL,'--file','prisma/exam-ip.sql'],{encoding:'utf8'});
 assert.equal(audit.status,0,audit.stderr||audit.stdout);
 const bans=spawnSync(process.execPath,['node_modules/prisma/build/index.js','db','execute','--url',process.env.DATABASE_URL,'--file','prisma/account-bans.sql'],{encoding:'utf8'});
 assert.equal(bans.status,0,bans.stderr||bans.stdout);
 assert.deepEqual(await snapshot(),before);
 assert.equal((await db.$queryRaw`SELECT version FROM zenox_classroom_schema_v1`)[0].version,1);
 const security=await db.$queryRaw`SELECT c.relname,c.relrowsecurity,
   has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS anon_access,
   has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS authenticated_access
   FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE 'zenox_%'`;
 assert.equal(security.length,16);
 assert.ok(security.every(r=>r.relrowsecurity&&!r.anon_access&&!r.authenticated_access));
 console.log('PASS additive migration preserved all synthetic users, exams and submissions exactly; RLS and revoked client privileges verified');
}finally{await db.$disconnect()}})().catch(e=>{console.error(e);process.exitCode=1});
