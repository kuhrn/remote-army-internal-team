-- Lead Generation KPIs count themselves from Leads and Campaigns (by Mark).
-- Additive: metrics.auto, metric_actuals.auto, lead_events.due. Replaces lead_events_stamp (0014), and the actuals_log
-- trigger (0001) now skips automatic rows, so the activity log isn't filled with a line per email.
--
-- How it works: a KPI with metrics.auto set has ONE automatic row in metric_actuals per period, dated the period's first
-- day, holding the number so far. It is rewritten at the end of every change to leads or their history, and shortly
-- after midnight in Manila. A KPI with auto = null works as before (linked tasks, or typed in by the admin).

alter table public.metrics add column auto text check (auto in
  ('leads_added', 'contacted', 'complete', 'emails', 'follow_ups', 'warm_replies', 'reply_rate', 'positive', 'qualified', 'booked', 'clients'));
alter table public.metric_actuals add column auto boolean not null default false;
alter table public.lead_events add column due date; -- the follow-up date the lead had when this message was logged
create index lead_events_created on public.lead_events (created_at);

-- As in 0014. New: "due", so "sent on schedule" can be told later. The database fills it in, not the browser.
create or replace function public.lead_events_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid(); new.created_at := now(); new.body := nullif(trim(new.body), ''); new.campaign_id := null; new.due := null;
  if new.activity <> 'status' then new.from_status := null; new.to_status := null; end if;
  if new.activity in ('reply', 'meeting') or new.to_status in ('Replied', 'Qualified', 'Booked', 'Closed') then
    new.campaign_id := (select campaign_id from campaign_leads where lead_id = new.lead_id and sent > 0 order by last_sent_on desc, started_on desc, added_at desc limit 1);
  end if;
  if new.activity in ('email', 'linkedin', 'call') then new.due := (select next_follow_up from leads where id = new.lead_id); end if;
  return new;
end $$;

-- One KPI's number for the days s to e (Manila). Null = nothing to measure yet, so the card stays empty.
create function public.lead_kpi_value(kind text, s date, e date) returns numeric
language plpgsql stable set search_path = public as $$
declare
  t0 timestamptz := s::timestamp at time zone 'Asia/Manila';
  t1 timestamptz := (e + 1)::timestamp at time zone 'Asia/Manila';
  a numeric; b numeric; to_ text; keep text[];
begin
  case kind
  when 'leads_added' then -- an imported lead keeps the day it was first added, so an import of old leads doesn't count as this week's
    return (select count(*) from leads where created_at >= t0 and created_at < t1);
  when 'contacted' then
    return (select count(*) from leads where first_contact between s and e);
  when 'emails' then
    return (select count(*) from lead_events where activity = 'email' and created_at >= t0 and created_at < t1);
  when 'complete' then
    return (select round(100.0 * count(*) filter (where email is not null and company is not null and niche is not null and source is not null) / nullif(count(*), 0)) from leads);
  when 'follow_ups' then
    -- Of the follow-ups that were due in these days: sent on or before their date / (sent + still not sent).
    -- Older overdue ones are left out, so a backlog doesn't hide this period's work.
    select count(*) filter (where (created_at at time zone 'Asia/Manila')::date <= due), count(*) into a, b
      from lead_events where activity in ('email', 'linkedin', 'call') and due between s and e and created_at >= t0 and created_at < t1;
    b := b + (select count(*) from leads where next_follow_up between s and least(e, today_manila() - 1) and status not in ('Booked', 'Closed', 'Not Interested'));
    return round(100 * a / nullif(b, 0));
  when 'warm_replies' then
    -- A reply is handled by the next email, message, call or meeting, or by a status other than Replied. A reply
    -- younger than a day that isn't handled yet is not judged.
    select count(*) filter (where h.at <= r.created_at + interval '24 hours'), count(*) into a, b
      from lead_events r left join lateral (
        select min(x.created_at) as at from lead_events x where x.lead_id = r.lead_id and x.id <> r.id and x.created_at >= r.created_at
          and (x.activity in ('email', 'linkedin', 'call', 'meeting') or (x.activity = 'status' and x.to_status <> 'Replied'))) h on true
      where r.activity = 'reply' and r.created_at >= t0 and r.created_at < t1 and (h.at is not null or r.created_at < now() - interval '24 hours');
    return round(100 * a / nullif(b, 0));
  when 'reply_rate' then
    with replied as (
      select distinct lead_id from lead_events where created_at >= t0 and created_at < t1 and (activity = 'reply' or (activity = 'status' and to_status = 'Replied'))
    ), reached as (
      select lead_id from lead_events where created_at >= t0 and created_at < t1 and activity in ('email', 'linkedin', 'call')
      union select id from leads where first_contact between s and e
      union select lead_id from replied
    )
    select (select count(*) from replied), (select count(*) from reached) into a, b;
    return round(100 * a / nullif(b, 0), 1);
  when 'positive' then -- replied, and not "not now" or Not Interested
    return (select count(distinct r.lead_id) from lead_events r join leads l on l.id = r.lead_id
      where r.created_at >= t0 and r.created_at < t1 and l.status <> 'Not Interested'
        and ((r.activity = 'reply' and r.body is distinct from 'Said “not now”') or (r.activity = 'status' and r.to_status = 'Replied'))
        and not exists (select 1 from lead_events n where n.lead_id = r.lead_id and n.activity = 'reply' and n.body = 'Said “not now”' and n.created_at >= r.created_at));
  when 'qualified' then to_ := 'Qualified'; keep := array['Qualified', 'Booked', 'Closed', 'Not Interested'];
  when 'booked' then to_ := 'Booked'; keep := array['Booked', 'Closed', 'Not Interested'];
  when 'clients' then to_ := 'Closed'; keep := array['Closed'];
  else return null;
  end case;
  -- Moved to that status in these days. A lead put back to an earlier status doesn't count.
  return (select count(distinct r.lead_id) from lead_events r join leads l on l.id = r.lead_id
    where r.activity = 'status' and r.to_status = to_ and r.created_at >= t0 and r.created_at < t1 and l.status = any (keep));
end $$;

-- Rewrites the automatic row of each automatic KPI for the period that holds p_day (default: today in Manila).
create function public.lead_kpi_refresh(p_day date default null) returns void
language plpgsql security definer set search_path = public as $$
declare m record; d date := coalesce(p_day, today_manila()); s date; e date; v numeric;
begin
  for m in select id, auto, period from metrics where auto is not null and active order by id loop -- always the same order, so two changes can't block each other
    if m.period = 'weekly' then s := d - (extract(isodow from d)::int - 1); e := s + 6; -- Monday to Sunday
    elsif m.period = 'monthly' then s := date_trunc('month', d)::date; e := (s + interval '1 month')::date - 1;
    else s := d; e := d; end if;
    v := lead_kpi_value(m.auto, s, e);
    -- a row left over from when this KPI had another period would be counted twice
    delete from metric_actuals where metric_id = m.id and auto and date between s and e and (date <> s or v is null);
    if v is not null then
      insert into metric_actuals (metric_id, date, value, auto) values (m.id, s, v, true)
      on conflict (metric_id, date) where task_id is null do update set value = excluded.value, auto = true
        where metric_actuals.value is distinct from excluded.value or not metric_actuals.auto;
    end if;
  end loop;
end $$;

-- Once at the end of each change, however many leads it touched. Last of all, so it never waits on a lead someone else holds.
create function public.lead_kpi_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('lead_kpi.done', true) is distinct from txid_current()::text then
    perform set_config('lead_kpi.done', txid_current()::text, true);
    perform lead_kpi_refresh();
  end if;
  return null;
end $$;
create constraint trigger leads_kpi after insert or update or delete on public.leads
  deferrable initially deferred for each row execute function public.lead_kpi_touch();
create constraint trigger lead_events_kpi after insert or delete on public.lead_events
  deferrable initially deferred for each row execute function public.lead_kpi_touch();
create constraint trigger metrics_kpi after insert or update on public.metrics
  deferrable initially deferred for each row execute function public.lead_kpi_touch();

-- As in 0001, but an automatic row isn't an activity-log entry.
drop trigger actuals_log on public.metric_actuals;
create trigger actuals_log after insert or update on public.metric_actuals
  for each row when (not new.auto) execute function public.log_actual_activity();

revoke execute on function public.lead_kpi_value(text, date, date), public.lead_kpi_refresh(date), public.lead_kpi_touch() from public, anon, authenticated;

-- Follow-ups become late and a week ends without anyone changing a lead: 00:05 in Manila closes yesterday's period and
-- starts today's. (No timed jobs in the test database.)
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lead-kpis', '5 16 * * *', 'select public.lead_kpi_refresh(public.today_manila() - 1); select public.lead_kpi_refresh()');
  end if;
end $$;

-- Which Lead Generation KPI counts what, found by a word in its name. A KPI that was renamed stays as it is (auto = null)
-- until someone sets the column. "Leads moved to next stage" is left alone: it only counts by itself once it is
-- renamed to "New people contacted" (deploy/local/lead-kpi-targets.sql does both).
update public.metrics m set auto = k.auto
from (values ('%new leads%', 'leads_added'), ('%people contacted%', 'contacted'), ('%tracker%', 'complete'), ('%emails sent%', 'emails'),
  ('%follow-up%', 'follow_ups'), ('%within 24%', 'warm_replies'), ('%reply rate%', 'reply_rate'), ('%positive%', 'positive'),
  ('%qualified%', 'qualified'), ('%booked%', 'booked'), ('%conversion%', 'clients')) k (word, auto)
where m.department_id = (select id from public.departments where slug = 'lead-generation') and m.name ilike k.word;
