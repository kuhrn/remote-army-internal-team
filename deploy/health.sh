#!/usr/bin/env bash
# Checks everything and says what is wrong. Run every 5 minutes by cron; pings HEALTH_PING_URL only when all is well,
# so the monitoring service emails you when the pings stop.
. "$(dirname "$0")/lib.sh"
bad=0; check() { if eval "$2" >/dev/null 2>&1; then echo "ok    $1"; else echo "FAIL  $1"; bad=1; fi; }
d=$(setting DASHBOARD_URL) h=$(setting HIRING_URL) key=$(setting ANON_KEY)
check "dashboard website" "curl -fsS -m 10 $d/healthz"
check "sign-in" "curl -fsS -m 10 $d/auth/v1/health"
check "data" "curl -fsS -m 10 -H 'Authorization: Bearer $key' '$d/rest/v1/departments?select=id&limit=1'"
check "server programs" "[ \"\$(curl -s -m 20 -o /dev/null -w '%{http_code}' -X POST $d/functions/v1/hr)\" = 401 ]"
check "hiring app" "curl -fsS -m 10 $h/up"
check "all containers running" "[ -z \"\$(dc ps -a --format '{{.Service}} {{.State}} {{.Health}}' | grep -v '^migrate ' | grep -vE ' running (healthy)?\$')\" ]"
check "5:00 AM task job is scheduled" "[ \"\$(pg -c \"select count(*) from cron.job where jobname = 'generate-daily-tasks' and active\")\" = 1 ]"
check "no failed timed jobs in 24 hours" "[ \"\$(PGROLE=supabase_admin pg -c \"select count(*) from cron.job_run_details where status = 'failed' and start_time > now() - interval '1 day'\")\" = 0 ]"
check "disk below 80%" "[ \"\$(df -P / | awk 'NR==2{print \$5+0}')\" -lt 80 ]"
if [ "$MODE" = server ]; then check "backup in the last 26 hours" "[ -n \"\$(find backups -name '*.enc' -mmin -1560)\" ]"; fi
ping=$(setting HEALTH_PING_URL)
if [ $bad = 0 ] && [ -n "$ping" ]; then curl -fsS -m 10 "$ping" >/dev/null || true; fi
exit $bad
