#!/usr/bin/env bash
# Applies each file in supabase/migrations once, in order, each all-or-nothing. Runs on every start.
set -euo pipefail
q() { psql -v ON_ERROR_STOP=1 -qtAX "$@"; }
q -c "create schema if not exists deploy; create table if not exists deploy.applied (name text primary key, applied_at timestamptz not null default now());" 2>/dev/null
for f in /migrations/*.sql; do
  n=$(basename "$f")
  [ -n "$(q -c "select 1 from deploy.applied where name = '$n'")" ] && continue
  echo "applying $n"
  q -1 -f "$f" -c "insert into deploy.applied (name) values ('$n')" >/dev/null
done
q -v cron_secret="$CRON_SECRET" -f /deploy/jobs.sql >/dev/null
# A local trial has made-up calendar connections, which a real sync would (rightly) mark as disconnected.
if [ "${LOCAL:-}" = 1 ]; then q -c "select cron.unschedule('calendar-sync')" >/dev/null; fi
q -c "notify pgrst, 'reload schema'"
echo "database ready: $(q -c 'select count(*) from deploy.applied') migrations"
