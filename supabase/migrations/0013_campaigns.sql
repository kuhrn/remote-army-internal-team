-- Lead Generation → Campaigns: follow-up plans for leads, today's list, templates and "do not contact".
-- Additive: five new tables, one new column on leads. The dashboard sends nothing by itself: a person sends each message
-- and says so here. Access: the same people as Leads.

-- The rule for "the same person", as lead_keys_taken() and leadKey (src/lib/leads.ts): same email, or without one the same name and company.
create function public.lead_key(p_email text, p_name text, p_company text) returns text
language sql immutable as $$ select coalesce(p_email, lower(p_name) || '|' || lower(coalesce(p_company, ''))) $$;
create index leads_key on public.leads (public.lead_key(email, name, company));

-- People who asked not to be contacted. Kept by email, so deleting a lead or importing it again doesn't lose it.
create table public.lead_blocks (
  key         text primary key check (char_length(key) <= 520 and key ~ '[@|]'),
  label       text not null check (char_length(label) between 1 and 520),
  reason      text check (char_length(reason) <= 500),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.leads add column do_not_contact boolean not null default false; -- kept by the database from lead_blocks

-- Steps: [{"day": 1, "channel": "email" | "linkedin" | "call", "subject": "…", "body": "…"}, …], days counted from the first one.
create function public.campaign_steps_ok(steps jsonb) returns boolean
language plpgsql immutable as $$
declare s jsonb; last int := 0;
begin
  if jsonb_typeof(steps) is distinct from 'array' or jsonb_array_length(steps) not between 1 and 10 then return false; end if;
  for s in select * from jsonb_array_elements(steps) loop
    if coalesce(s ->> 'day', '') !~ '^[0-9]{1,3}$' or (s ->> 'day')::int <= last or (last = 0 and (s ->> 'day')::int <> 1) then return false; end if;
    last := (s ->> 'day')::int;
    if coalesce(s ->> 'channel', '') not in ('email', 'linkedin', 'call') or trim(coalesce(s ->> 'body', '')) = '' or char_length(s ->> 'body') > 3000 or char_length(coalesce(s ->> 'subject', '')) > 200
      or (s ->> 'channel' = 'email' and trim(coalesce(s ->> 'subject', '')) = '') then return false; end if;
  end loop;
  return true;
end $$;

create table public.campaigns (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 1 and 120),
  state       text not null default 'draft' check (state in ('draft', 'running', 'paused', 'ended')),
  steps       jsonb not null check (public.campaign_steps_ok(steps)),
  per_day     int not null default 12 check (per_day between 1 and 100), -- new leads started a day
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- A lead's place in a campaign. step: the one to do next. due: null until the first step is done.
create table public.campaign_leads (
  campaign_id  uuid not null references public.campaigns (id) on delete cascade,
  lead_id      uuid not null references public.leads (id) on delete cascade,
  step         int not null default 1,
  due          date,
  state        text not null default 'active' check (state in ('active', 'done', 'stopped')),
  reason       text, -- why it stopped
  sent         int not null default 0,
  started_on   date,
  last_sent_on date,
  added_at     timestamptz not null default now(),
  primary key (campaign_id, lead_id)
);
create unique index campaign_leads_one on public.campaign_leads (lead_id) where state = 'active'; -- in one campaign at a time
create index campaign_leads_lead on public.campaign_leads (lead_id);
create index campaign_leads_due on public.campaign_leads (campaign_id, state, step, due);

create table public.lead_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(trim(name)) between 1 and 120),
  subject     text not null default '' check (char_length(subject) <= 200),
  body        text not null check (char_length(trim(body)) between 1 and 3000),
  created_at  timestamptz not null default now()
);

-- One row. footer: goes under every email (business address, how to opt out). send_from: the Gmail account to open.
create table public.campaign_settings (
  id         boolean primary key default true check (id),
  footer     text not null default '' check (char_length(footer) <= 1000),
  send_from  text not null default '' check (char_length(send_from) <= 320)
);
insert into public.campaign_settings default values;

-- "(select …)" asks once per request instead of once per row.
alter table public.lead_blocks enable row level security;
create policy lead_blocks_select on public.lead_blocks for select to authenticated using ((select public.can_access_leads()));
create policy lead_blocks_insert on public.lead_blocks for insert to authenticated with check ((select public.can_access_leads()));
create policy lead_blocks_delete on public.lead_blocks for delete to authenticated using ((select public.can_access_leads()));
alter table public.campaigns enable row level security;
create policy campaigns_all on public.campaigns for all to authenticated using ((select public.can_access_leads())) with check ((select public.can_access_leads()));
-- Read only: leads join, move on and stop through the functions below, which hold the rules.
alter table public.campaign_leads enable row level security;
create policy campaign_leads_select on public.campaign_leads for select to authenticated using ((select public.can_access_leads()));
alter table public.lead_templates enable row level security;
create policy lead_templates_all on public.lead_templates for all to authenticated using ((select public.can_access_leads())) with check ((select public.can_access_leads()));
alter table public.campaign_settings enable row level security;
create policy campaign_settings_select on public.campaign_settings for select to authenticated using ((select public.can_access_leads()));
create policy campaign_settings_update on public.campaign_settings for update to authenticated using ((select public.can_access_leads())) with check ((select public.can_access_leads()));

create function public.log_campaign(p_action text, p_entity text, p_summary text) returns void
language sql security definer set search_path = public as $$
  insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
  select auth.uid(), (select id from departments where slug = 'lead-generation'), p_action, p_entity, null, p_summary where auth.uid() is not null;
$$;

-- --- do not contact -----------------------------------------------------------------------------------------------------
create function public.lead_blocks_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.key := lower(trim(new.key)); new.label := trim(new.label); new.reason := nullif(trim(new.reason), '');
  new.created_by := auth.uid(); new.created_at := now();
  return new;
end $$;
create trigger lead_blocks_stamp before insert on public.lead_blocks for each row execute function public.lead_blocks_stamp();

create function public.lead_blocks_apply() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := coalesce(new.key, old.key);
begin
  update leads set do_not_contact = (tg_op = 'INSERT') where lead_key(email, name, company) = k; -- leads_block has the last word
  perform log_campaign(case tg_op when 'INSERT' then 'insert' else 'delete' end, 'a do-not-contact entry', coalesce(new.label, old.label));
  return null;
end $$;
create trigger lead_blocks_apply after insert or delete on public.lead_blocks for each row execute function public.lead_blocks_apply();

-- Runs after leads_stamp has tidied the email. A blocked lead stays blocked when its email or name is changed.
create function public.leads_block() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := lead_key(new.email, new.name, new.company);
begin
  if tg_op = 'UPDATE' and old.do_not_contact and k <> lead_key(old.email, old.name, old.company) then
    insert into lead_blocks (key, label, reason) values (k, new.name || coalesce(' · ' || new.company, ''), 'Contact details changed') on conflict do nothing;
  end if;
  new.do_not_contact := exists (select 1 from lead_blocks where key = k);
  return new;
end $$;
create trigger leads_stamp_block before insert or update on public.leads for each row execute function public.leads_block();

-- --- campaigns ----------------------------------------------------------------------------------------------------------
create function public.campaigns_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.name := trim(new.name);
  if tg_op = 'INSERT' then
    new.created_by := auth.uid(); new.created_at := now(); new.state := case when auth.uid() is null then new.state else 'draft' end;
    return new;
  end if;
  new.created_by := old.created_by; new.created_at := old.created_at;
  if old.state = 'ended' then raise exception 'This campaign has ended, so it can’t be changed.'; end if;
  if old.state <> 'draft' and new.state = 'draft' then raise exception 'A campaign that has started can’t go back to draft.'; end if;
  if old.state <> 'draft' and jsonb_path_query_array(new.steps, '$[*].channel') <> jsonb_path_query_array(old.steps, '$[*].channel') then
    raise exception 'Once a campaign has started, its steps can be reworded but not added, removed or swapped.';
  end if;
  return new;
end $$;
create trigger campaigns_guard before insert or update on public.campaigns for each row execute function public.campaigns_guard();

create function public.campaigns_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.state = old.state then return null; end if;
    if new.state = 'ended' then update campaign_leads set state = 'stopped', due = null, reason = 'Campaign ended' where campaign_id = new.id and state = 'active'; end if;
    perform log_campaign('update', 'a campaign', new.name || ', ' || case new.state when 'running' then case old.state when 'paused' then 'resumed' else 'started' end else new.state end);
  else
    perform log_campaign(lower(tg_op), 'a campaign', coalesce(new.name, old.name));
  end if;
  return null;
end $$;
create trigger campaigns_after after insert or update or delete on public.campaigns for each row execute function public.campaigns_after();

-- Follow-ups stop by themselves once someone is talking to the lead, it's finished, or it must not be contacted.
create function public.leads_stop_campaign() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update campaign_leads set state = 'stopped', due = null, reason = case when new.do_not_contact then 'Do not contact' else new.status end where lead_id = new.id and state = 'active';
  return null;
end $$;
create trigger leads_stop_campaign after update on public.leads for each row
  when (new.do_not_contact or (new.status is distinct from old.status and new.status in ('Replied', 'Qualified', 'Booked', 'Closed', 'Not Interested')))
  execute function public.leads_stop_campaign();

-- Adds leads and says who was left out and why. One person is never in two campaigns at once, also when they are two leads with the same email.
create function public.campaign_add(p_campaign uuid, p_leads uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c campaigns; mail boolean; out_ jsonb; n int;
begin
  if not can_access_leads() then raise exception 'You don’t have access to the leads.'; end if;
  select * into c from campaigns where id = p_campaign for update;
  if not found then raise exception 'This campaign is no longer there.'; end if;
  if c.state = 'ended' then raise exception 'This campaign has ended. Pick another one.'; end if;
  mail := jsonb_path_exists(c.steps, '$[*] ? (@.channel == "email")');
  with asked as (
    select l.id, a.ord, lead_key(l.email, l.name, l.company) as k, l.do_not_contact, l.status, l.email from unnest(p_leads) with ordinality a(id, ord) join leads l on l.id = a.id
  ), taken as (
    select lead_key(o.email, o.name, o.company) as k, bool_or(m.campaign_id = p_campaign) as here
    from campaign_leads m join leads o on o.id = m.lead_id where m.state = 'active' or m.campaign_id = p_campaign group by 1
  ), judged as (
    select a.id, a.ord, case when a.do_not_contact then 'blocked' when t.here then 'here' when t.k is not null then 'busy'
        when a.status in ('Replied', 'Qualified', 'Booked', 'Closed', 'Not Interested') then 'status' when mail and a.email is null then 'no_email'
        when row_number() over (partition by a.k order by a.ord) > 1 then 'here' else 'added' end as verdict
    from asked a left join taken t on t.k = a.k
  ), put as (
    -- a hair apart, so they start in the order they were given
    insert into campaign_leads (campaign_id, lead_id, added_at) select p_campaign, id, now() + ord * interval '1 microsecond' from judged where verdict = 'added'
    on conflict do nothing returning lead_id
  )
  select coalesce(jsonb_object_agg(verdict, count) filter (where verdict <> 'added'), '{}') || jsonb_build_object('added', (select count(*) from put)), (select count(*) from put)
    into out_, n from (select verdict, count(*) from judged group by verdict) v;
  if n > 0 then perform log_campaign('update', 'a campaign', c.name || ', ' || n || case when n = 1 then ' lead added' else ' leads added' end); end if;
  return out_;
end $$;

-- One step of one lead is done (p_sent) or skipped. p_step is what the page showed, so nothing is counted twice.
create function public.campaign_step(p_campaign uuid, p_lead uuid, p_step int, p_sent boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c campaigns; m campaign_leads; s jsonb; total int; next_ date;
begin
  if not can_access_leads() then raise exception 'You don’t have access to the leads.'; end if;
  select * into c from campaigns where id = p_campaign for share;
  if not found or c.state <> 'running' then raise exception 'This campaign isn’t running any more.'; end if;
  perform 1 from leads where id = p_lead for update; -- the lead first, like every other change, so two people can't block each other
  select * into m from campaign_leads where campaign_id = p_campaign and lead_id = p_lead for update;
  if not found or m.state <> 'active' or m.step <> p_step then raise exception 'This one was already done, or its follow-ups have stopped. Nothing was changed.'; end if;
  s := c.steps -> (p_step - 1); total := jsonb_array_length(c.steps);
  if p_step < total then next_ := today_manila() + ((c.steps -> p_step ->> 'day')::int - (s ->> 'day')::int); end if;
  update campaign_leads set step = least(p_step + 1, total), due = next_, state = case when next_ is null then 'done' else 'active' end, sent = sent + p_sent::int,
    started_on = case when p_sent then coalesce(started_on, today_manila()) else started_on end, last_sent_on = case when p_sent then today_manila() else last_sent_on end
    where campaign_id = p_campaign and lead_id = p_lead;
  if p_sent then
    insert into lead_events (lead_id, activity, body) values (p_lead, s ->> 'channel', c.name || ', step ' || p_step || ' of ' || total || coalesce(': ' || nullif(trim(s ->> 'subject'), ''), ''));
  end if;
  update leads set
    status = case when not p_sent then status when s ->> 'channel' = 'email' then 'Contacted - Email' when s ->> 'channel' = 'linkedin' then 'Contacted - LinkedIn' else status end,
    first_contact = case when p_sent then coalesce(first_contact, today_manila()) else first_contact end,
    -- a later date someone picked by hand stays
    next_follow_up = case when next_follow_up > today_manila() and next_follow_up is distinct from m.due then next_follow_up else next_ end
    where id = p_lead;
end $$;

create function public.campaign_take_out(p_campaign uuid, p_lead uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_access_leads() then raise exception 'You don’t have access to the leads.'; end if;
  delete from campaign_leads where campaign_id = p_campaign and lead_id = p_lead and state = 'active' and sent = 0; -- nothing went out: can be added again
  if found then return; end if;
  update campaign_leads set state = 'stopped', due = null, reason = 'Taken out' where campaign_id = p_campaign and lead_id = p_lead and state = 'active';
  if not found then raise exception 'The follow-ups for this lead have already stopped.'; end if;
end $$;

-- The functions below run with the caller's own access, so the rules above still decide.

-- What to do today in every running campaign: follow-ups that are due, then new leads up to per_day, high priority first.
create function public.campaign_today() returns table (campaign_id uuid, campaign text, step int, steps int, channel text, subject text, body text, due date,
  lead_id uuid, name text, company text, email text, phone text, links text)
language sql stable set search_path = public as $$
  with running as (
    select c.*, c.per_day - (select count(*) from campaign_leads m where m.campaign_id = c.id and m.started_on = today_manila()) as room from campaigns c where c.state = 'running'
  ), todo as (
    select m.*, r.name as campaign, r.steps, r.room, l.name, l.company, l.email, l.phone, l.links,
      row_number() over (partition by m.campaign_id, m.due is null order by m.due, case l.priority when 'High' then 1 when 'Medium' then 2 when 'Low' then 3 else 4 end, m.added_at, m.lead_id) as n
    from running r join campaign_leads m on m.campaign_id = r.id and m.state = 'active' and (m.due is null or m.due <= today_manila()) join leads l on l.id = m.lead_id
  )
  select t.campaign_id, t.campaign, t.step, jsonb_array_length(t.steps), s ->> 'channel', s ->> 'subject', s ->> 'body', t.due, t.lead_id, t.name, t.company, t.email, t.phone, t.links
  from todo t, lateral (select t.steps -> (t.step - 1) as s) x where t.due is not null or t.n <= t.room
  order by t.due is null, t.due, t.campaign, t.campaign_id, t.n limit 500;
$$;

create function public.campaign_list() returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('waiting', n.waiting, 'going', n.going, 'done', n.done, 'stopped', n.stopped, 'sent', n.sent, 'sent_today', n.today)
      order by array_position(array['running', 'paused', 'draft', 'ended'], c.state), c.created_at desc), '[]')
  from campaigns c cross join lateral (
    select count(*) filter (where state = 'active' and due is null) waiting, count(*) filter (where state = 'active' and due is not null) going, count(*) filter (where state = 'done') done,
      count(*) filter (where state = 'stopped') stopped, coalesce(sum(sent), 0) sent, count(*) filter (where last_sent_on = today_manila()) today
    from campaign_leads where campaign_id = c.id) n;
$$;

revoke execute on function public.log_campaign(text, text, text), public.lead_blocks_stamp(), public.lead_blocks_apply(), public.leads_block(), public.campaigns_guard(), public.campaigns_after(), public.leads_stop_campaign() from public, anon, authenticated;
revoke execute on function public.campaign_add(uuid, uuid[]), public.campaign_step(uuid, uuid, int, boolean), public.campaign_take_out(uuid, uuid), public.campaign_today(), public.campaign_list() from public, anon;
grant execute on function public.campaign_add(uuid, uuid[]), public.campaign_step(uuid, uuid, int, boolean), public.campaign_take_out(uuid, uuid), public.campaign_today(), public.campaign_list() to authenticated;

-- The five emails approved for 2026 (Notion: "New email outreach draft and format for 2026"), with the first name added to the greeting.
-- The first four are the starting plan of a new campaign, in this order.
insert into public.lead_templates (name, subject, body, created_at) values
('Intro', 'Can I run something by you?', $t$Hey {first name}, just dropping by your inbox real quick.

I was checking out what your business is all about and got curious — how do you usually handle the busy admin side of things when your work piles up?

I’m with Remote Army. We work with businesses to offload that kind of work, and right now we have a setup where you can try working with a VA for a few hours first, no commitment.

No pressure at all, just wanted to ask and see if it’s something you’ve ever considered.

Lemme know.$t$, now()),
('Follow-up 1', 'Quick question for you', $t$Hey {first name}, just dropping by your inbox.

A few business owners we’ve spoken to lately realized they were spending more time on admin than they thought, so they tried working with a VA for a short test run first.

That’s something we do at Remote Army — no upfront commitment, just a chance to see if it helps.

Curious if this is something you’d be open to exploring, even briefly.

Let me know.$t$, now() + interval '1 second'),
('Trial offer', 'Sharing a small idea', $t$Hey {first name}, just dropping by your inbox.

We’ve been letting some businesses try a few hours of VA support for FREE — mostly to see if handing off emails, scheduling, or small admin tasks actually makes a difference.

It’s not a sales thing, more of a “try it and see” setup. If it helps, you can continue. If not, no hard feelings at all.

Curious if you’d be open to something like that.$t$, now() + interval '2 seconds'),
('Final follow-up', 'Thought this might be useful', $t$Hi {first name}, just leaving a quick note here.

I know inboxes get busy, so no pressure to reply.

We’ve had a few businesses try a short, no-cost VA trial just to see how support could fit into their workflow before deciding anything.

If you’d like more details or a quick look at how it works, I’m happy to share. Let me know if this checks out.

Appreciate your time.$t$, now() + interval '3 seconds'),
('Extra: VA trial', 'A few hours to see if this helps', $t$Hi {first name}, just leaving a quick note here.

I know inboxes get busy, so no pressure to reply. We’ve had a few businesses try a short, no-cost VA trial just to see how support could fit into their workflow before deciding anything.

If you’d like more details or a quick look at how it works, I’m happy to share.

Appreciate your time.$t$, now() + interval '4 seconds');
