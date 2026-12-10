#!/usr/bin/env bash
# One dump, now. Same command the nightly workflow runs, for a machine that has
# pg_dump and the project's connection string.
#   SUPABASE_DB_URL='postgresql://...' ./scripts/backup.sh
set -euo pipefail
: "${SUPABASE_DB_URL:?set SUPABASE_DB_URL to the session-pooler connection string}"
stamp=$(date -u +%Y-%m-%dT%H%M)
out="maw3ed-$stamp.dump"
pg_dump --no-owner --no-privileges --format=custom --file "$out" "$SUPABASE_DB_URL"
pg_restore --list "$out" > /dev/null
echo "wrote $out ($(du -h "$out" | cut -f1))"
