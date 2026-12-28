const {execSync}=require('node:child_process');
const {PrismaClient}=require('@prisma/client');
(async()=>{
  if(!process.env.DATABASE_URL){console.log('DATABASE_URL not configured; skipping schema synchronization.');return;}
  const db=new PrismaClient();
  try{
    const [row]=await db.$queryRaw`SELECT to_regclass('public.zenox_classroom_schema_v1') IS NOT NULL AS classroom`;
    if(row?.classroom){console.log('Classroom schema is managed by explicit SQL migrations. Skipping prisma db push to protect classroom history.');return;}
  }finally{await db.$disconnect();}
  execSync('npx prisma db push',{stdio:'inherit'});
})().catch(()=>{console.error('Database synchronization could not be verified. No automatic data-loss operation was requested.');process.exitCode=1});
