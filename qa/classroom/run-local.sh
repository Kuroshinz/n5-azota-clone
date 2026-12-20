#!/usr/bin/env bash
# Apply only to a fresh disposable local DB named zenox_qa_classroom.
set -euo pipefail
cd "$(dirname "$0")/../.."
# Check names only. Never load dotenv or alternate database connections.
for file in .env .env.local .env.test .env.test.local .env.development .env.development.local .env.production .env.production.local prisma/.env; do
  if [[ -e "$file" || -L "$file" ]]; then
    echo 'Refused: dotenv exists; use a clean worktree.' >&2
    exit 1
  fi
done
node <<'JS'
const e=process.env,url=e.ZENOX_CLASSROOM_QA_URL;
const deny=()=>{console.error('Refused: explicit disposable localhost classroom DB and no alternate connection required.');process.exit(1);};
if(e.ZENOX_QA_LOCAL_DB!=='1'||e.DIRECT_URL||e.SHADOW_DATABASE_URL||(e.DATABASE_URL&&e.DATABASE_URL!==url)||
  !/^postgresql:\/\/[^/?#\s]+@127\.0\.0\.1:[0-9]+\/zenox_qa_classroom$/.test(url||''))deny();
try{const parsed=new URL(url);if(!parsed.username||Number(parsed.port)<=0||parsed.search||parsed.hash)deny();}catch{deny();}
JS
export DATABASE_URL="$ZENOX_CLASSROOM_QA_URL"
npx prisma db push --skip-generate
npx prisma db execute --url "$ZENOX_CLASSROOM_QA_URL" --file qa/classroom/schema.sql
npx vitest run qa/classroom/prototype.test.ts qa/classroom/routes.test.ts qa/classroom/deletion.test.ts
