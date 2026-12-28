-- Lead Generation → Campaigns, step 2: nurture (one light email a month) and results.
-- Additive: one column on campaigns, one on lead_events, three templates; the rest replaces functions of 0013.
-- Nurture is a campaign with `nurture` on: emails only, 30 days apart, one list at a time, and emails can be added while it runs.

alter table public.campaigns add column nurture boolean not null default false,
  add constraint campaigns_nurture_emails check (not nurture or not jsonb_path_exists(steps, '$[*] ? (@.channel != "email")')),
  add constraint campaigns_steps_max check (nurture or jsonb_array_length(steps) <= 10);
create unique index campaigns_one_nurture on public.campaigns (nurture) where nurture and state <> 'ended';
-- The campaign that had contacted the lead last when they replied, booked or became a client. Kept by the database.
alter table public.lead_events add column campaign_id uuid references public.campaigns (id) on delete set null;
create index lead_events_campaign on public.lead_events (campaign_id) where campaign_id is not null;

-- As in 0013, with up to 24 steps (two years of monthly emails); campaigns_steps_max keeps other campaigns at 10.
create or replace function public.campaign_steps_ok(steps jsonb) returns boolean
language plpgsql immutable as $$
declare s jsonb; last int := 0;
begin
  if jsonb_typeof(steps) is distinct from 'array' or jsonb_array_length(steps) not between 1 and 24 then return false; end if;
  for s in select * from jsonb_array_elements(steps) loop
    if coalesce(s ->> 'day', '') !~ '^[0-9]{1,3}$' or (s ->> 'day')::int <= last or (last = 0 and (s ->> 'day')::int <> 1) then return false; end if;
    last := (s ->> 'day')::int;
    if coalesce(s ->> 'channel', '') not in ('email', 'linkedin', 'call') or trim(coalesce(s ->> 'body', '')) = '' or char_length(s ->> 'body') > 3000 or char_length(coalesce(s ->> 'subject', '')) > 200
      or (s ->> 'channel' = 'email' and trim(coalesce(s ->> 'subject', '')) = '') then return false; end if;
  end loop;
  return true;
end $$;

create or replace function public.lead_events_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid(); new.created_at := now(); new.body := nullif(trim(new.body), ''); new.campaign_id := null;
  if new.activity <> 'status' then new.from_status := null; new.to_status := null; end if;
  if new.activity in ('reply', 'meeting') or new.to_status in ('Replied', 'Qualified', 'Booked', 'Closed') then
    new.campaign_id := (select campaign_id from campaign_leads where lead_id = new.lead_id and sent > 0 order by last_sent_on desc, started_on desc, added_at desc limit 1);
  end if;
  return new;
end $$;

create or replace function public.campaigns_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.name := trim(new.name);
  if tg_op = 'UPDATE' then new.nurture := old.nurture; end if;
  if new.nurture and jsonb_typeof(new.steps) = 'array' then -- one a month
    new.steps := (select coalesce(jsonb_agg(s || jsonb_build_object('day', 1 + 30 * (n - 1)) order by n), '[]') from jsonb_array_elements(new.steps) with ordinality x(s, n));
  end if;
  if tg_op = 'INSERT' then
    if new.nurture and exists (select 1 from campaigns where nurture and state <> 'ended') then raise exception 'There is already a nurture list. Add your emails to that one.'; end if;
    new.created_by := auth.uid(); new.created_at := now(); new.state := case when auth.uid() is null then new.state else 'draft' end;
    return new;
  end if;
  new.created_by := old.created_by; new.created_at := old.created_at;
  if old.state = 'ended' then raise exception 'This campaign has ended, so it can’t be changed.'; end if;
  if old.state <> 'draft' and new.state = 'draft' then raise exception 'A campaign that has started can’t go back to draft.'; end if;
  if old.state <> 'draft' and new.nurture and jsonb_array_length(new.steps) < jsonb_array_length(old.steps) then
    raise exception 'Once nurture has started, its emails can be reworded or added, but not removed.';
  end if;
  if old.state <> 'draft' and not new.nurture and jsonb_path_query_array(new.steps, '$[*].channel') <> jsonb_path_query_array(old.steps, '$[*].channel') then
    raise exception 'Once a campaign has started, its steps can be reworded but not added, removed or swapped.';
  end if;
  return new;
end $$;

-- Who may join and who joins: the rules of campaign_add(), also used when a lead moves to nurture by itself. No access check: not for callers.
-- Nurture: a lead that stopped or got every email so far picks up where it left off, and the first email waits until a month after the last contact.
create function public.campaign_put(c public.campaigns, p_leads uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare mail boolean := jsonb_path_exists(c.steps, '$[*] ? (@.channel == "email")'); total int := jsonb_array_length(c.steps); out_ jsonb;
begin
  with asked as (
    select l.id, a.ord, lead_key(l.email, l.name, l.company) as k, l.do_not_contact, l.status, l.email from unnest(p_leads) with ordinality a(id, ord) join leads l on l.id = a.id
  ), taken as (
    select lead_key(o.email, o.name, o.company) as k, bool_or(m.campaign_id = c.id) as here
    from campaign_leads m join leads o on o.id = m.lead_id
    where m.state = 'active' or (m.campaign_id = c.id and (not c.nurture or (m.state = 'done' and m.step >= total))) group by 1
  ), judged as (
    select a.id, a.ord, case when a.do_not_contact then 'blocked' when t.here then 'here' when t.k is not null then 'busy'
        when a.status in ('Replied', 'Qualified', 'Booked', 'Closed', 'Not Interested') then 'status' when mail and a.email is null then 'no_email'
        when row_number() over (partition by a.k order by a.ord) > 1 then 'here' else 'added' end as verdict,
      case when c.nurture then greatest(
        (select max((e.created_at at time zone 'Asia/Manila')::date) from lead_events e where e.lead_id = a.id and e.activity in ('email', 'linkedin', 'call', 'meeting', 'reply')),
        (select max(last_sent_on) from campaign_leads m where m.lead_id = a.id)) + 30 end as month_later
    from asked a left join taken t on t.k = a.k
  ), again as (
    update campaign_leads m set state = 'active', reason = null, step = m.step + (m.state = 'done')::int, due = case when j.month_later > today_manila() then j.month_later end
    from judged j where c.nurture and j.verdict = 'added' and m.campaign_id = c.id and m.lead_id = j.id returning m.lead_id
  ), put as (
    -- a hair apart, so they start in the order they were given
    insert into campaign_leads (campaign_id, lead_id, due, added_at)
    select c.id, id, case when month_later > today_manila() then month_later end, now() + ord * interval '1 microsecond' from judged where verdict = 'added'
    on conflict do nothing returning lead_id
  )
  select coalesce(jsonb_object_agg(verdict, count) filter (where verdict <> 'added'), '{}') || jsonb_build_object('added', (select count(*) from put) + (select count(*) from again))
    into out_ from (select verdict, count(*) from judged group by verdict) v;
  return out_;
end $$;

create or replace function public.campaign_add(p_campaign uuid, p_leads uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c campaigns; out_ jsonb; n int;
begin
  if not can_access_leads() then raise exception 'You don’t have access to the leads.'; end if;
  select * into c from campaigns where id = p_campaign for update;
  if not found then raise exception 'This campaign is no longer there.'; end if;
  if c.state = 'ended' then raise exception 'This campaign has ended. Pick another one.'; end if;
  out_ := campaign_put(c, p_leads); n := (out_ ->> 'added')::int;
  if n > 0 then perform log_campaign('update', 'a campaign', c.name || ', ' || n || case when n = 1 then ' lead added' else ' leads added' end); end if;
  return out_;
end $$;

create or replace function public.campaigns_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.nurture and jsonb_array_length(new.steps) > jsonb_array_length(old.steps) then -- a new email: also for those who got all the others
      perform campaign_put(new, array(select lead_id from campaign_leads where campaign_id = new.id and state = 'done' order by last_sent_on, lead_id));
    end if;
    if new.state = old.state then return null; end if;
    if new.state = 'ended' then update campaign_leads set state = 'stopped', due = null, reason = 'Campaign ended' where campaign_id = new.id and state = 'active'; end if;
    perform log_campaign('update', 'a campaign', new.name || ', ' || case new.state when 'running' then case old.state when 'paused' then 'resumed' else 'started' end else new.state end);
  else
    perform log_campaign(lower(tg_op), 'a campaign', coalesce(new.name, old.name));
  end if;
  return null;
end $$;

-- As in 0013. New: whoever finishes a campaign without a reply moves to nurture, and a nurture email doesn't change the status of a lead that has one.
create or replace function public.campaign_step(p_campaign uuid, p_lead uuid, p_step int, p_sent boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c campaigns; care campaigns; m campaign_leads; s jsonb; total int; next_ date;
begin
  if not can_access_leads() then raise exception 'You don’t have access to the leads.'; end if;
  select * into c from campaigns where id = p_campaign for share;
  if not found or c.state <> 'running' then raise exception 'This campaign isn’t running any more.'; end if;
  select * into care from campaigns where nurture and state <> 'ended' and not c.nurture for share;
  perform 1 from leads where id = p_lead for update; -- after the campaigns and before its place, like every other change, so two people can't block each other
  select * into m from campaign_leads where campaign_id = p_campaign and lead_id = p_lead for update;
  if not found or m.state <> 'active' or m.step <> p_step then raise exception 'This one was already done, or its follow-ups have stopped. Nothing was changed.'; end if;
  s := c.steps -> (p_step - 1); total := jsonb_array_length(c.steps);
  if p_step < total then next_ := today_manila() + ((c.steps -> p_step ->> 'day')::int - (s ->> 'day')::int); end if;
  update campaign_leads set step = least(p_step + 1, total), due = next_, state = case when next_ is null then 'done' else 'active' end, sent = sent + p_sent::int,
    started_on = case when p_sent then coalesce(started_on, today_manila()) else started_on end, last_sent_on = case when p_sent then today_manila() else last_sent_on end
    where campaign_id = p_campaign and lead_id = p_lead;
  if p_sent then
    insert into lead_events (lead_id, activity, body) values (p_lead, s ->> 'channel', c.name || case when c.nurture then ', email ' else ', step ' end || p_step || ' of ' || total || coalesce(': ' || nullif(trim(s ->> 'subject'), ''), ''));
  end if;
  if next_ is null and care.id is not null and m.sent + p_sent::int > 0 then
    perform campaign_put(care, array[p_lead]);
    next_ := (select due from campaign_leads where campaign_id = care.id and lead_id = p_lead and state = 'active');
  end if;
  update leads set
    status = case when not p_sent or (c.nurture and status <> 'New') then status when s ->> 'channel' = 'email' then 'Contacted - Email' when s ->> 'channel' = 'linkedin' then 'Contacted - LinkedIn' else status end,
    first_contact = case when p_sent then coalesce(first_contact, today_manila()) else first_contact end,
    -- a later date someone picked by hand stays
    next_follow_up = case when next_follow_up > today_manila() and next_follow_up is distinct from m.due then next_follow_up else next_ end
    where id = p_lead;
end $$;

-- "Not now": they answered, so the follow-ups stop, and they hear from us again in a month. True when they are on the nurture list.
create function public.campaign_not_now(p_lead uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare care campaigns; l leads;
begin
  if not can_access_leads() then raise exception 'You don’t have access to the leads.'; end if;
  select * into care from campaigns where nurture and state <> 'ended' for share;
  select * into l from leads where id = p_lead for update;
  if not found then raise exception 'This lead is no longer there.'; end if;
  if l.do_not_contact then raise exception 'This person is marked do not contact.'; end if;
  insert into lead_events (lead_id, activity, body) values (p_lead, 'reply', 'Said “not now”');
  update campaign_leads set state = 'stopped', due = null, reason = 'Not now' where lead_id = p_lead and state = 'active' and campaign_id is distinct from care.id;
  update campaign_leads set due = today_manila() + 30 where lead_id = p_lead and state = 'active';
  update leads set status = 'Follow-up Needed', next_follow_up = today_manila() + 30 where id = p_lead;
  if care.id is not null then perform campaign_put(care, array[p_lead]); end if;
  return exists (select 1 from campaign_leads where campaign_id = care.id and lead_id = p_lead and state = 'active');
end $$;

-- Leads that finished a campaign without a reply before there was a nurture list, and were never on it.
create function public.nurture_ready() returns uuid[]
language sql stable set search_path = public as $$
  select coalesce(array_agg(l.id order by l.created_at, l.id), '{}') from leads l
  where l.email is not null and not l.do_not_contact and l.status not in ('Replied', 'Qualified', 'Booked', 'Closed', 'Not Interested')
    and exists (select 1 from campaign_leads m join campaigns c on c.id = m.campaign_id where m.lead_id = l.id and m.state = 'done' and m.sent > 0 and not c.nurture)
    and not exists (select 1 from campaign_leads m join campaigns c on c.id = m.campaign_id where m.lead_id = l.id and (m.state = 'active' or (c.nurture and c.state <> 'ended')));
$$;

-- As in 0013. New: nurture shows at most per_day emails in all, so a month's emails spread out; the rest comes the next day.
drop function public.campaign_today();
create function public.campaign_today() returns table (campaign_id uuid, campaign text, nurture boolean, step int, steps int, channel text, subject text, body text, due date,
  lead_id uuid, name text, company text, email text, phone text, links text)
language sql stable set search_path = public as $$
  with running as (
    select c.*, c.per_day - (select count(*) from campaign_leads m where m.campaign_id = c.id and case when c.nurture then m.last_sent_on else m.started_on end = today_manila()) as room from campaigns c where c.state = 'running'
  ), todo as (
    select m.*, r.name as campaign, r.nurture, r.steps, r.room, l.name, l.company, l.email, l.phone, l.links,
      row_number() over (partition by m.campaign_id, not r.nurture and m.due is null order by m.due, case l.priority when 'High' then 1 when 'Medium' then 2 when 'Low' then 3 else 4 end, m.added_at, m.lead_id) as n
    from running r join campaign_leads m on m.campaign_id = r.id and m.state = 'active' and (m.due is null or m.due <= today_manila()) join leads l on l.id = m.lead_id
  )
  select t.campaign_id, t.campaign, t.nurture, t.step, jsonb_array_length(t.steps), s ->> 'channel', s ->> 'subject', s ->> 'body', t.due, t.lead_id, t.name, t.company, t.email, t.phone, t.links
  from todo t, lateral (select t.steps -> (t.step - 1) as s) x where (t.due is not null and not t.nurture) or t.n <= t.room
  order by t.nurture, t.due is null, t.due, t.campaign, t.campaign_id, t.n limit 500;
$$;

-- As in 0013, with the results: people contacted, and of those who replied, booked a call and became a client. Each person counts once per campaign.
-- A status set by mistake and put back the same day doesn't count.
create or replace function public.campaign_list() returns jsonb
language sql stable set search_path = public as $$
  with marks as (
    select e.campaign_id, e.lead_id, e.activity, case when e.activity = 'status' then e.to_status end as won from lead_events e
    where e.campaign_id is not null and not (e.activity = 'status' and coalesce((
      select array_position(array['New', 'Contacted - LinkedIn', 'Contacted - Email', 'Replied', 'Qualified', 'Booked', 'Closed'], n.to_status) < array_position(array['New', 'Contacted - LinkedIn', 'Contacted - Email', 'Replied', 'Qualified', 'Booked', 'Closed'], e.to_status)
        and (n.created_at at time zone 'Asia/Manila')::date = (e.created_at at time zone 'Asia/Manila')::date
      from lead_events n where n.lead_id = e.lead_id and n.activity = 'status' and n.created_at > e.created_at order by n.created_at limit 1), false))
  ), results as (
    select campaign_id, count(distinct lead_id) replied, count(distinct lead_id) filter (where activity = 'meeting' or won = 'Booked') booked, count(distinct lead_id) filter (where won = 'Closed') clients from marks group by 1
  )
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('waiting', n.waiting, 'going', n.going, 'done', n.done, 'stopped', n.stopped, 'sent', n.sent, 'sent_today', n.today,
        'contacted', n.contacted, 'replied', coalesce(r.replied, 0), 'booked', coalesce(r.booked, 0), 'clients', coalesce(r.clients, 0))
      order by array_position(array['running', 'paused', 'draft', 'ended'], c.state), c.created_at desc), '[]')
  from campaigns c left join results r on r.campaign_id = c.id cross join lateral (
    select count(*) filter (where state = 'active' and due is null) waiting, count(*) filter (where state = 'active' and due is not null) going, count(*) filter (where state = 'done') done,
      count(*) filter (where state = 'stopped') stopped, coalesce(sum(sent), 0) sent, count(*) filter (where last_sent_on = today_manila()) today, count(*) filter (where sent > 0) contacted
    from campaign_leads where campaign_id = c.id) n;
$$;

revoke execute on function public.campaign_put(public.campaigns, uuid[]) from public, anon, authenticated;
revoke execute on function public.campaign_not_now(uuid), public.nurture_ready(), public.campaign_today() from public, anon;
grant execute on function public.campaign_not_now(uuid), public.nurture_ready(), public.campaign_today() to authenticated;

-- The starting emails of nurture, found by a name that starts with "Nurture". The trial is the approved one; the two tips are drafts to approve.
insert into public.lead_templates (name, subject, body, created_at) values
('Nurture 1: tip, what to hand off (draft)', 'A small tip for a busy week', $t$Hi {first name}, a small tip you can try this week.

For two or three days, write down every task that takes you more than 10 minutes. Then mark the ones someone else could do with clear instructions. Emails, scheduling and data entry often end up on that list.

That list is a good place to start if you ever want help. If you’d like a second pair of eyes on it, just reply.$t$, now() + interval '5 seconds'),
('Nurture 3: tip, start with one task (draft)', 'One task is enough to start', $t$Hi {first name}, another small tip, in case it helps.

If you hand off work, start with one task instead of everything at once. Record your screen while you do it and talk through the steps. That recording becomes the instructions, so you only explain it once.

If you’d like to try this with a VA, just reply and we can talk about it.$t$, now() + interval '7 seconds');
insert into public.lead_templates (name, subject, body, created_at)
select 'Nurture 2: free trial', subject, body, now() + interval '6 seconds' from public.lead_templates where name = 'Extra: VA trial' order by created_at limit 1;
