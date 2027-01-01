#!/usr/bin/env bash
# Local trial only: made-up staff, tasks and applicants. Sign in as kern@remotearmy.test; the email arrives at http://localhost:8035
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
    from (select row_number() over (order by created_at, id) n, * from lead_templates where name not like 'Nurture%') t where n <= 4;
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
-- A DEMO nurture list and a finished DEMO campaign with results, only while there is no nurture list. The leads themselves don't change.
do $$
declare mails jsonb; plan jsonb; care uuid; past uuid; who uuid := (select id from profiles where email = 'mark@remotearmy.test');
begin
  if exists (select 1 from campaigns where nurture) or not exists (select 1 from campaigns where name = 'Free VA trial (DEMO)') then return; end if;
  select jsonb_agg(jsonb_build_object('day', n, 'channel', 'email', 'subject', subject, 'body', body) order by n) into mails
    from (select row_number() over (order by created_at, id) n, * from lead_templates where name like 'Nurture%') t;
  if mails is null then return; end if;
  select steps into plan from campaigns where name = 'Free VA trial (DEMO)' limit 1;
  insert into campaigns (name, nurture, steps, state) values ('Monthly nurture (DEMO)', true, mails, 'running') returning id into care;
  insert into campaigns (name, steps, state) values ('Autumn trial (DEMO)', plan, 'ended') returning id into past;
  -- who got an answer, and who didn't
  insert into campaign_leads (campaign_id, lead_id, step, state, reason, sent, started_on, last_sent_on)
    select past, id, least(1 + n, 4), case when status in ('Contacted - Email', 'Follow-up Needed') then 'done' else 'stopped' end, case when status not in ('Contacted - Email', 'Follow-up Needed') then status end,
      case when status in ('Contacted - Email', 'Follow-up Needed') then 4 else 1 + n % 3 end, today_manila() - 60, today_manila() - 31
    from (select row_number() over (partition by status order by id)::int n, * from leads l where company like '%(DEMO)' and email is not null and not do_not_contact and not exists (select 1 from campaign_leads m where m.lead_id = l.id)) l
    where n <= case status when 'Contacted - Email' then 14 when 'Follow-up Needed' then 8 when 'Replied' then 4 when 'Qualified' then 2 when 'Booked' then 3 when 'Closed' then 2 when 'Not Interested' then 3 else 0 end;
  insert into lead_events (lead_id, activity, from_status, to_status)
    select l.id, 'status', 'Contacted - Email', l.status from leads l where l.status in ('Replied', 'Qualified', 'Booked', 'Closed')
      and exists (select 1 from campaign_leads m join campaigns c on c.id = m.campaign_id where m.lead_id = l.id and c.name like '%(DEMO)' and m.sent > 0) and not exists (select 1 from lead_events e where e.lead_id = l.id and e.to_status = l.status);
  -- most of those without an answer are on the nurture list; a few are left to add by hand
  insert into campaign_leads (campaign_id, lead_id, step, due, sent, started_on, last_sent_on)
    select care, lead_id, 1 + (n % 3 = 0)::int, today_manila() + (n - 4), (n % 3 = 0)::int, case when n % 3 = 0 then today_manila() - 30 end, case when n % 3 = 0 then today_manila() - 30 end
    from (select row_number() over (order by lead_id)::int n, lead_id from campaign_leads where campaign_id = past and state = 'done') d where n <= 17;
  update campaigns set created_by = who where id = care;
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
