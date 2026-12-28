#!/usr/bin/env bash
# Local trial only: made-up staff, tasks and applicants. Sign in as kern@remotearmy.test; the email arrives at http://localhost:8025
. "$(dirname "$0")/../lib.sh"
[ "$MODE" = local ] || { echo "Sample data is for a local trial only."; exit 1; }
u=$(setting DASHBOARD_URL) key=$(setting SERVICE_ROLE_KEY)
for p in kern kai carol mark; do
  [ -n "$(pg -c "select 1 from auth.users where email = '$p@remotearmy.test'")" ] && continue
  printf 'header = "Authorization: Bearer %s"\n' "$key" | curl -fsS -K - -H 'Content-Type: application/json' -d "{\"email\":\"$p@remotearmy.test\",\"email_confirm\":true}" "$u/auth/v1/admin/users" >/dev/null
done
pg <<'SQL'
update profiles set full_name = 'Kern (sample)', role_name_id = (select id from role_names where access = 'admin' order by sort_order limit 1) where email = 'kern@remotearmy.test';
update profiles set full_name = 'Kai (sample)' where email = 'kai@remotearmy.test';
update profiles set full_name = 'Carol (sample)' where email = 'carol@remotearmy.test';
update profiles set full_name = 'Mark (sample)' where email = 'mark@remotearmy.test';
insert into department_heads (department_id, user_id)
  select d.id, p.id from (values ('marketing','kai'),('academy-coaching','carol'),('lead-generation','mark')) v(slug, who)
  join departments d on d.slug = v.slug join profiles p on p.email = v.who || '@remotearmy.test' on conflict do nothing;
-- Heads need a connected calendar to see anything; mark it connected, as Google isn't set up locally.
insert into calendar_connections (user_id, google_email, calendar_confirmed)
  select id, email, true from profiles where email in ('kai@remotearmy.test','carol@remotearmy.test','mark@remotearmy.test')
  on conflict (user_id) do update set status = 'connected', last_error = null;
insert into tasks (department_id, title, assigned_to, due_date)
  select h.department_id, t.title, h.user_id, public.today_manila() + t.d from department_heads h join departments d on d.id = h.department_id
  join (values ('marketing','Draft January newsletter',2),('academy-coaching','Mock interview batch 5',1),('lead-generation','Follow up warm replies',0)) t(slug, title, d) on t.slug = d.slug
  where not exists (select 1 from tasks x where x.title = t.title);
SQL
dc exec -T hiring php artisan tinker --execute '
if (App\Models\Applicant::count() > 0) { echo "applicants already there"; return; }
$roles = array_keys(config("application.options.positions")); $st = ["reviewing","reviewing","reviewing","interview_scheduled","offer_sent","hired","declined"];
foreach (range(1, 14) as $i) { $a = app(App\Services\ApplicantRepository::class)->create(["desired_position" => $roles[$i % 5], "full_name" => "Sample Applicant ".chr(64 + $i), "email" => "applicant$i@remotearmy.test",
  "mobile_number" => "+63 900 000 00".str_pad($i, 2, "0", STR_PAD_LEFT), "city" => "Manila", "province" => "Metro Manila", "region" => "ncr", "country" => "Philippines", "area_of_expertise" => "Sample expertise", "weekly_availability" => $i % 2 ? "40_hours" : "20_hours",
  "privacy_consent" => true, "privacy_consent_at" => now(), "privacy_notice_version" => config("privacy.version")]);
  $a->forceFill(["status" => $st[$i % 7], "created_at" => now()->subDays($i)])->save(); }
echo App\Models\Applicant::count()." applicants";' | tee /dev/stderr | grep -qE 'applicants' || { echo "Adding sample applicants failed."; exit 1; }
echo; echo "Sample data ready."
