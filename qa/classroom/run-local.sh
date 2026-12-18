#!/usr/bin/env bash
# Apply only to a fresh disposable local DB named zenox_qa_classroom.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ "${ZENOX_QA_LOCAL_DB:-}" != 1 || ! "${ZENOX_CLASSROOM_QA_URL:-}" =~ ^postgresql://[^/]+@127\.0\.0\.1:[0-9]+/zenox_qa_classroom$ ]]; then
  echo 'Refused: set ZENOX_QA_LOCAL_DB=1 and a disposable localhost ZENOX_CLASSROOM_QA_URL.' >&2
  exit 1
fi
export DATABASE_URL="$ZENOX_CLASSROOM_QA_URL"
unset DIRECT_URL
npx prisma db push --skip-generate
npx prisma db execute --url "$ZENOX_CLASSROOM_QA_URL" --file qa/classroom/schema.sql
npx vitest run qa/classroom/prototype.test.ts
