-- Mandatory Google Calendar sync for department heads (people with own-department access).
--   • Each head connects a Google Calendar (OAuth, done by the `calendar` Edge Function).
--   • Their upcoming events are copied into calendar_events; events titled with an owner tag
--     ("[Carol] Mock interview") become tasks.
--   • Their dated tasks are written to that calendar as all-day items.
--   • Until a head's calendar is connected, they cannot read or change any department data.
--     The admin (full access) is never blocked.

-- Connection status (readable by the person and the admin; written only by the Edge Function).
create table public.calendar_connections (
  user_id             uuid primary key references public.profiles (id) on delete cascade,
  google_email        text,
  calendar_id         text not null default 'primary',
  calendar_name       text,
  calendar_confirmed  boolean not null default false,  -- the person has picked which calendar to sync
  status              text not null default 'connected' check (status in ('connected', 'revoked')),
  connected_at        timestamptz not null default now(),
  last_synced_at      timestamptz,
  last_error          text
);
alter table public.calendar_connections enable row level security;
create policy calendar_connections_select on public.calendar_connections for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Google refresh tokens: no policies at all, so only the server (service role) can read them.
create table public.calendar_secrets (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  refresh_token  text not null,
  updated_at     timestamptz not null default now()
);
alter table public.calendar_secrets enable row level security;

-- Copies of upcoming events (yesterday … +14 days), refreshed on every sync.
create table public.calendar_events (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  google_event_id  text not null,
  calendar_id      text not null,
  title            text not null default '',
  all_day          boolean not null default false,
  starts_at        timestamptz,
  ends_at          timestamptz,
  start_date       date not null,   -- Manila date the event starts
  location         text,
  html_link        text,
  is_private       boolean not null default false,
  task_id          uuid references public.tasks (id) on delete set null,
  updated_at       timestamptz not null default now(),
  unique (user_id, google_event_id)
);
create index calendar_events_user_date on public.calendar_events (user_id, start_date);
alter table public.calendar_events enable row level security;
create policy calendar_events_select on public.calendar_events for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Which Google event each dashboard task was written to (server only).
create table public.calendar_task_events (
  task_id          uuid not null,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  calendar_id      text not null,
  google_event_id  text not null,
  synced_hash      text not null,
  primary key (task_id, user_id)
);
alter table public.calendar_task_events enable row level security;

-- Tasks created from a tagged calendar event remember it, so each event makes one task only.
alter table public.tasks add column calendar_event_id text;
create unique index tasks_one_per_calendar_event on public.tasks (calendar_event_id) where calendar_event_id is not null;

-- ---------------------------------------------------------------------------
-- Mandatory: heads need a working calendar connection to reach department data.
-- ---------------------------------------------------------------------------
create function public.calendar_connected(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from calendar_connections where user_id = u and status = 'connected');
$$;

create or replace function public.can_access_department(dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.active
      and (p.role = 'admin'
           or (public.calendar_connected(p.id)
               and exists (select 1 from department_heads h where h.user_id = p.id and h.department_id = dept)))
  );
$$;

-- Log connects/disconnects for the admin.
create function public.log_calendar_connection() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.calendar_connections := case when tg_op = 'DELETE' then old else new end;
  who text;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status and new.calendar_id is not distinct from old.calendar_id then
    return null; -- routine sync timestamps
  end if;
  select coalesce(nullif(full_name, ''), email) into who from profiles where id = r.user_id;
  insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
  values (r.user_id, null,
          case when tg_op = 'DELETE' then 'disconnected'
               when tg_op = 'INSERT' then 'connected'
               when new.status = 'revoked' then 'lost'
               when new.calendar_id is distinct from old.calendar_id then 'changed'
               else 'reconnected' end,
          'calendar', null,
          who || coalesce(' · ' || r.calendar_name, ''));
  return null;
end $$;
create trigger calendar_connections_log after insert or update or delete on public.calendar_connections
  for each row execute function public.log_calendar_connection();
