-- Lead Generation → Leads: the lead tracker, kept here instead of in Notion. Additive only: two new tables.
-- Statuses are the nine from the Notion "Lead Generation Tracker", unchanged.
-- Access: the people of the Lead Generation page (Kern and the Lead Generation head).

create table public.leads (
  id              uuid primary key default gen_random_uuid(),
  name            text not null check (char_length(name) between 1 and 200),
  company         text check (char_length(company) <= 300),
  email           text check (char_length(email) <= 320),
  phone           text check (char_length(phone) <= 100),
  links           text check (char_length(links) <= 2000),
  country         text check (char_length(country) <= 100),
  niche           text check (char_length(niche) <= 100),
  source          text check (char_length(source) <= 100),
  priority        text check (priority in ('High', 'Medium', 'Low')),
  status          text not null default 'New' check (status in ('New', 'Contacted - LinkedIn', 'Contacted - Email', 'Follow-up Needed', 'Replied', 'Qualified', 'Booked', 'Closed', 'Not Interested')),
  notes           text check (char_length(notes) <= 10000),
  first_contact   date,
  next_follow_up  date,
  owner           uuid references public.profiles (id) on delete set null,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(), -- an imported lead keeps the day it was first added
  updated_by      uuid references public.profiles (id) on delete set null,
  updated_at      timestamptz not null default now(),
  search          text generated always as (name || ' ' || coalesce(company, '') || ' ' || coalesce(email, '') || ' ' || coalesce(phone, '') || ' '
                    || coalesce(links, '') || ' ' || coalesce(country, '') || ' ' || coalesce(notes, '')) stored
);
create index leads_created on public.leads (created_at desc, id);
create index leads_follow_up on public.leads (next_follow_up) where next_follow_up is not null;

-- What happened with a lead: what people log, and every status change (written by the database).
create table public.lead_events (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references public.leads (id) on delete cascade,
  activity         text not null check (activity in ('note', 'email', 'linkedin', 'call', 'meeting', 'reply', 'status')),
  body         text check (char_length(body) <= 4000),
  from_status  text,
  to_status    text,
  user_id      uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index lead_events_lead on public.lead_events (lead_id, created_at desc);

create function public.can_access_leads() returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_access_department((select id from departments where slug = 'lead-generation'));
$$;

-- "(select …)" asks once per request instead of once per lead.
alter table public.leads enable row level security;
create policy leads_select on public.leads for select to authenticated using ((select public.can_access_leads()));
create policy leads_insert on public.leads for insert to authenticated with check ((select public.can_access_leads()));
create policy leads_update on public.leads for update to authenticated using ((select public.can_access_leads())) with check ((select public.can_access_leads()));
create policy leads_delete on public.leads for delete to authenticated using ((select public.can_access_leads()));

alter table public.lead_events enable row level security;
create policy lead_events_select on public.lead_events for select to authenticated using ((select public.can_access_leads()));
create policy lead_events_insert on public.lead_events for insert to authenticated with check (activity <> 'status' and (select public.can_access_leads()));
-- Entries are never edited. A person can take back their own; status changes always stay.
create policy lead_events_delete on public.lead_events for delete to authenticated
  using (activity <> 'status' and (select public.can_access_leads()) and (user_id = (select auth.uid()) or (select public.is_admin())));

-- Who and when come from the database, not the browser. Empty fields are stored as null, emails in small letters.
create function public.leads_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.name := trim(new.name);
  new.company := nullif(trim(new.company), ''); new.email := nullif(lower(trim(new.email)), ''); new.phone := nullif(trim(new.phone), '');
  new.links := nullif(trim(new.links), ''); new.country := nullif(trim(new.country), ''); new.niche := nullif(trim(new.niche), '');
  new.source := nullif(trim(new.source), ''); new.notes := nullif(trim(new.notes), '');
  new.updated_by := auth.uid(); new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := auth.uid(); new.created_at := least(coalesce(new.created_at, now()), now());
  else
    new.created_by := old.created_by; new.created_at := old.created_at;
    if new.status is distinct from old.status and new.status like 'Contacted%' then
      new.first_contact := coalesce(new.first_contact, public.today_manila());
    end if;
  end if;
  return new;
end $$;
create trigger leads_stamp before insert or update on public.leads for each row execute function public.leads_stamp();

create function public.lead_events_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid(); new.created_at := now(); new.body := nullif(trim(new.body), '');
  if new.activity <> 'status' then new.from_status := null; new.to_status := null; end if;
  return new;
end $$;
create trigger lead_events_stamp before insert on public.lead_events for each row execute function public.lead_events_stamp();

create function public.leads_status_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into lead_events (lead_id, activity, from_status, to_status) values (new.id, 'status', old.status, new.status);
  return null;
end $$;
create trigger leads_status_event after update on public.leads for each row
  when (new.status is distinct from old.status) execute function public.leads_status_event();

-- Activity log: one entry per action, so importing or changing many leads doesn't bury everything else.
create function public.log_leads() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  dept uuid := (select id from departments where slug = 'lead-generation');
  n int; what text;
begin
  if auth.uid() is null then return null; end if;
  if tg_op = 'UPDATE' then
    select count(*), case when count(*) = 1 then min(concat_ws(', ', c.name, c.status, c.owner)) else concat_ws(', ', count(*) || ' leads',
        case when count(distinct c.status) = 1 and count(c.status) = count(*) then min(c.status) end, case when count(c.owner) = count(*) then 'assigned' end) end
      into n, what
      from (select x.name || coalesce(' · ' || x.company, '') as name, case when x.status is distinct from o.status then 'status ' || x.status end as status,
              case when x.owner is distinct from o.owner then coalesce('assigned to ' || (select full_name from profiles where id = x.owner), 'no longer assigned') end as owner
            from new_rows x join old_rows o using (id)
            where x.status is distinct from o.status or x.owner is distinct from o.owner) c;
  elsif tg_op = 'INSERT' then
    select count(*), case when count(*) = 1 then min(name || coalesce(' · ' || company, '')) else count(*) || ' leads' end into n, what from new_rows;
  else
    select count(*), case when count(*) = 1 then min(name || coalesce(' · ' || company, '')) else count(*) || ' leads' end into n, what from old_rows;
  end if;
  if n > 0 then
    insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
    values (auth.uid(), dept, case tg_op when 'INSERT' then 'insert' when 'UPDATE' then 'update' else 'delete' end, case when n = 1 then 'a lead' else 'leads' end, null, what);
  end if;
  return null;
end $$;
create trigger leads_log_insert after insert on public.leads referencing new table as new_rows for each statement execute function public.log_leads();
create trigger leads_log_update after update on public.leads referencing old table as old_rows new table as new_rows for each statement execute function public.log_leads();
create trigger leads_log_delete after delete on public.leads referencing old table as old_rows for each statement execute function public.log_leads();

-- The functions below run with the caller's own access, so the rules above still decide.

-- Numbers for the page. Follow-ups count only leads that are still open, like the page's filter.
create function public.lead_counts() returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'statuses', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from leads group by status) s), '{}'),
    'missing', (select count(*) from leads where email is null and phone is null and links is null),
    'overdue', count(*) filter (where next_follow_up < today_manila()),
    'today', count(*) filter (where next_follow_up = today_manila()),
    'week', count(*) filter (where next_follow_up > today_manila() and next_follow_up <= today_manila() + 7))
  from leads where next_follow_up is not null and status not in ('Booked', 'Closed', 'Not Interested');
$$;

-- Logs an activity and moves the lead on, together or not at all.
create function public.lead_log(p_lead uuid, p_activity text, p_body text, p_status text, p_follow_up date) returns void
language plpgsql set search_path = public as $$
begin
  insert into lead_events (lead_id, activity, body) values (p_lead, p_activity, p_body);
  update leads set status = p_status, next_follow_up = p_follow_up,
    first_contact = case when p_activity in ('email', 'linkedin', 'call', 'meeting') then coalesce(first_contact, today_manila()) else first_contact end
    where id = p_lead;
  if not found then raise exception 'This lead is no longer there.'; end if;
end $$;

-- Which of these leads are already here: same email, or without one the same name and company (src/lib/leads.ts leadKey).
create function public.lead_keys_taken(keys text[]) returns text[]
language sql stable set search_path = public as $$
  select coalesce(array_agg(distinct k), '{}') from
    (select coalesce(email, lower(name) || '|' || lower(coalesce(company, ''))) as k from leads) l where k = any (keys);
$$;

revoke execute on function public.leads_stamp(), public.lead_events_stamp(), public.leads_status_event(), public.log_leads() from public, anon, authenticated;
revoke execute on function public.lead_counts(), public.lead_log(uuid, text, text, text, date), public.lead_keys_taken(text[]) from public, anon;
grant execute on function public.lead_counts(), public.lead_log(uuid, text, text, text, date), public.lead_keys_taken(text[]) to authenticated;
