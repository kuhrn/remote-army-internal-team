#!/usr/bin/env bash
# Gives someone full access to the dashboard, inviting them by email if they are new.
#   deploy/make-admin.sh kern@remotearmyph.com "Kern Muñoz"
. "$(dirname "$0")/lib.sh"
email=$(printf %s "${1:?email missing}" | tr 'A-Z' 'a-z') name=${2:?name missing}
[[ $email =~ ^[^@[:space:]\"\']+@[^@[:space:]\"\']+\.[a-z]+$ ]] || { echo "That isn't an email address."; exit 1; }
if [ -z "$(pg -v e="$email" <<<"select 1 from auth.users where email = :'e'")" ]; then
  key=$(setting SERVICE_ROLE_KEY)
  printf 'header = "Authorization: Bearer %s"\n' "$key" | curl -fsS -K - -H 'Content-Type: application/json' -d "{\"email\":\"$email\"}" "$(setting DASHBOARD_URL)/auth/v1/invite" >/dev/null
  echo "Invite sent to $email."
fi
pg -v e="$email" -v n="$name" <<'SQL'
update public.profiles set full_name = :'n', active = true, role_name_id = (select id from public.role_names where access = 'admin' order by sort_order limit 1) where email = :'e';
SQL
echo "$name has full access."
