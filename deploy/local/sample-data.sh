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
-- Made-up leads, marked DEMO (.example addresses can't exist), only while the list is empty.
insert into leads (name, company, email, phone, links, country, niche, source, priority, status, notes, first_contact, next_follow_up, owner, created_at)
  select f || ' ' || l, c || ' (DEMO)', case when i % 13 <> 5 then lower(f) || i || '@' || regexp_replace(lower(c), '[^a-z]', '', 'g') || '.example' end, case when i % 13 <> 5 and i % 2 = 0 then '+1 555 0' || 100 + i % 100 end,
    case when i % 13 <> 5 and i % 3 = 0 then 'https://www.linkedin.com/in/sample-' || i end, (array['United States','Australia','Canada','United Kingdom'])[1 + i % 4],
    (array['Marketing Agency','Accounting / Bookkeeping Firms','Real Estate','Healthcare','Legal','SaaS / Software','Coaches / Consultants','Other'])[1 + i % 8], (array['LinkedIn','Search','Website','Referral','Cold Outreach'])[1 + i % 5],
    case when i % 4 = 0 then (array['High','Medium','Low'])[1 + i / 4 % 3] end, s, case when i % 5 = 0 then 'Made-up lead for trying the page.' end,
    case when s <> 'New' then public.today_manila() - 10 end, case when s <> 'New' and i % 3 > 0 then public.today_manila() + i % 12 - 5 end,
    case when i % 6 = 0 then (select id from profiles where email = 'mark@remotearmy.test') end, now() - i * interval '7 hours'
  from (select i, (array['Ava','Liam','Nora','Ethan','Mia','Owen','Ruth','Caleb','Iris','Jonah','Tessa'])[1 + i % 11] f, (array['Marlow','Quill','Hargrove','Penn','Ostrander','Vale','Whitlock'])[1 + i % 7] l,
    (array['Bright Harbor','Northgate','Willow & Co','Summit Ledger','Clearwater','Oak Street','Blue Finch','Granite Peak','Lantern'])[1 + i % 9] c,
    (array['New','New','Contacted - Email','New','Contacted - LinkedIn','Contacted - Email','New','Replied','Contacted - LinkedIn','Follow-up Needed','New','Contacted - Email','Not Interested','Qualified','New','Contacted - LinkedIn','Booked','New','Contacted - Email','Closed'])[1 + i % 20] s
    from generate_series(1, 240) i) g
  where not exists (select 1 from leads);
-- Two DEMO campaigns made of those leads, only while there are none: one that runs, and a draft with LinkedIn, a call and an email.
do $$
declare plan jsonb; c uuid; who uuid := (select id from profiles where email = 'mark@remotearmy.test');
begin
  if exists (select 1 from campaigns) or not exists (select 1 from leads where company like '%(DEMO)') then return; end if;
  select jsonb_agg(jsonb_build_object('day', (array[1, 3, 7, 14])[n], 'channel', 'email', 'subject', subject, 'body', body) order by n) into plan
    from (select row_number() over (order by created_at, id) n, * from lead_templates) t where n <= 4;
  insert into campaigns (name, steps, state) values ('Free VA trial (DEMO)', plan, 'running') returning id into c;
  insert into campaign_leads (campaign_id, lead_id, step, due, sent, started_on, last_sent_on)
    select c, id, 2 + n % 2, next_follow_up, 1 + n % 2, today_manila() - 6, today_manila() - 3 from (select row_number() over (order by next_follow_up, id) n, * from leads
      where company like '%(DEMO)' and status = 'Contacted - Email' and email is not null and next_follow_up between today_manila() - 2 and today_manila() + 5) l where n <= 12;
  insert into campaign_leads (campaign_id, lead_id, step, state, reason, sent, started_on, last_sent_on)
    select c, id, 2, 'stopped', 'Replied', 1, today_manila() - 6, today_manila() - 6 from leads where company like '%(DEMO)' and status = 'Replied' and email is not null order by id limit 3;
  insert into campaign_leads (campaign_id, lead_id) select c, id from leads where company like '%(DEMO)' and status = 'New' and email is not null order by created_at desc, id limit 30;
  insert into campaigns (name, per_day, steps) values ('LinkedIn hello (DEMO)', 8, jsonb_build_array(
    jsonb_build_object('day', 1, 'channel', 'linkedin', 'subject', '', 'body', 'Hi {first name}, I came across {company} and would love to connect.'),
    jsonb_build_object('day', 4, 'channel', 'call', 'subject', '', 'body', 'Say hello, ask how {company} handles admin work, and offer the free trial.'), jsonb_set(plan -> 2, '{day}', '8')));
  update campaigns set created_by = who where created_by is null;
  insert into lead_blocks (key, label, reason) select email, name || ' · ' || company, 'Asked to stop (made up)' from leads where company like '%(DEMO)' and status = 'Not Interested' and email is not null order by id limit 1;
end $$;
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
