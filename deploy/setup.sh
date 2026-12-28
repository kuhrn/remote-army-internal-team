#!/usr/bin/env bash
# Creates deploy/.env with fresh random secrets. It never overwrites an existing one.
#   deploy/setup.sh local
#   deploy/setup.sh server dashboard.remotearmyph.com hiring.remotearmyph.com
set -euo pipefail
cd "$(dirname "$0")"
mode=${1:-}
[ -e .env ] && { echo "deploy/.env already exists. Keeping it: its keys unlock the data."; exit 1; }
rnd() { openssl rand -hex "$1"; }
b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt_secret=$(rnd 32)
jwt() { # a long-lived key for one database role
  local now h p; now=$(date +%s)
  h=$(printf '{"alg":"HS256","typ":"JWT"}' | b64)
  p=$(printf '{"role":"%s","iss":"supabase","iat":%s,"exp":%s}' "$1" "$now" $((now + 315360000)) | b64)
  printf '%s.%s.%s' "$h" "$p" "$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$jwt_secret" -binary | b64)"
}
case "$mode" in
  local)
    dash_url=http://localhost:8080 hire_url=http://localhost:8081 dash_site=http://:8080 hire_site=http://:8081
    host=web.internal fn_url=http://web:8080 env_name=local secure=false
    smtp=(mail 1025 "" "" dashboard@remotearmy.test) hmail=(smtp mail 1025 "" "") ;;
  server)
    d=${2:?dashboard address missing} h=${3:?hiring address missing}
    dash_url=https://$d hire_url=https://$h dash_site=$d hire_site=$h
    host=$d fn_url=https://$d env_name=production secure=true
    smtp=(smtp.resend.com 587 resend "" "dashboard@${d#*.}") hmail=(smtp smtp.gmail.com 587 support@remotearmyph.com "") ;;
  *) echo "Usage: setup.sh local | setup.sh server <dashboard address> <hiring address>"; exit 1 ;;
esac
umask 077
cat > .env <<ENV
# Made by deploy/setup.sh. Secret: never commit or share it. Keep a copy in the password manager.
MODE=$mode
STACK_NAME=remote-army$([ "$mode" = local ] && echo -local || true)
APP_ENV=$env_name
DASHBOARD_URL=$dash_url
DASHBOARD_SITE=$dash_site
DASHBOARD_HOST=$host
HIRING_URL=$hire_url
HIRING_SITE=$hire_site
FUNCTIONS_API_URL=$fn_url
SECURE_COOKIES=$secure
PRIVACY_NOTICE_VERSION=2026-09-application-v2

# Email for sign-in links and invites (server: put the Resend API key in SMTP_PASS)
SMTP_HOST=${smtp[0]}
SMTP_PORT=${smtp[1]}
SMTP_USER=${smtp[2]}
SMTP_PASS=${smtp[3]}
SMTP_FROM=${smtp[4]}
# Email from the hiring app (it can also be set in Admin > Email Settings)
HIRING_MAIL_MAILER=${hmail[0]}
HIRING_MAIL_HOST=${hmail[1]}
HIRING_MAIL_PORT=${hmail[2]}
HIRING_MAIL_USERNAME=${hmail[3]}
HIRING_MAIL_PASSWORD=${hmail[4]}

# Google sign-in and Google Calendar (from Google Cloud Console). Set GOOGLE_SIGN_IN=true once the two values are in.
GOOGLE_SIGN_IN=false
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Backups: copied to this rclone destination when set, e.g. r2:remote-army-backups
BACKUP_REMOTE=
BACKUP_PASSPHRASE=$(rnd 24)
# Pinged by health.sh when all is well (UptimeRobot or healthchecks.io heartbeat address)
HEALTH_PING_URL=

# Generated keys. Changing them later locks people or data out.
JWT_SECRET=$jwt_secret
ANON_KEY=$(jwt anon)
SERVICE_ROLE_KEY=$(jwt service_role)
POSTGRES_PASSWORD=$(rnd 24)
SECRET_KEY_BASE=$(rnd 32)
REALTIME_ENC_KEY=$(rnd 8)
REALTIME_COOKIE=$(rnd 20)
CRON_SECRET=$(rnd 32)
CALENDAR_STATE_SECRET=$(rnd 32)
SOCIAL_STATE_SECRET=$(rnd 32)
HIRING_APP_KEY=base64:$(openssl rand -base64 32)
HIRING_DB_PASSWORD=$(rnd 24)
HIRING_DB_ROOT_PASSWORD=$(rnd 24)
HIRING_API_TOKEN=$(rnd 32)
ENV
echo "Created deploy/.env ($mode)."
