/** QA API must never authenticate against or access a non-local database. */
export function classroomQaEnabled(): boolean {
  const url=process.env.ZENOX_CLASSROOM_QA_URL||'';
  if(process.env.ZENOX_QA_LOCAL_DB!=='1'||process.env.DATABASE_URL!==url)return false;
  try{
    const parsed=new URL(url);
    return parsed.protocol==='postgresql:'&&parsed.hostname==='127.0.0.1'&&
      !!parsed.port&&parsed.pathname==='/zenox_qa_classroom'&&!parsed.search&&!parsed.hash;
  }catch{return false;}
}
