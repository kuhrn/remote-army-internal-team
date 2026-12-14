-- Remote Army Department Dashboard — schema, access rules and triggers.
-- Timestamps are stored in UTC (timestamptz). "Today" is always the Asia/Manila date.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '',
  email       text not null unique,
  role        text not null default 'head' check (role in ('admin', 'head')),
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.departments (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

-- Who heads which department. One person can head several departments,
-- and a department can have more than one head.
create table public.department_heads (
  department_id uuid not null references public.departments (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (department_id, user_id)
);

create table public.task_templates (
  id                uuid primary key default gen_random_uuid(),
  department_id     uuid not null references public.departments (id) on delete cascade,
  title             text not null check (length(trim(title)) > 0),
  notes             text,
  default_assignee  uuid references public.profiles (id) on delete set null,
  recurrence        text not null default 'weekdays' check (recurrence in ('daily', 'weekdays', 'specific_days')),
  days_of_week      smallint[] not null default '{}', -- 0 = Sunday … 6 = Saturday (Manila)
  active            boolean not null default true,
  sort_order        int not null default 0,
  created_at        timestamptz not null default now()
);

create table public.tasks (
  id                uuid primary key default gen_random_uuid(),
  department_id     uuid not null references public.departments (id) on delete cascade,
  title             text not null check (length(trim(title)) > 0),
  notes             text,
  assigned_to       uuid references public.profiles (id) on delete set null,
  created_by        uuid references public.profiles (id) on delete set null,
  due_date          date,
  started_at        timestamptz,
  completed_at      timestamptz,
  completed_by      uuid references public.profiles (id) on delete set null,
  status            text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  template_id       uuid references public.task_templates (id) on delete set null,
  for_date          date, -- the Manila day a template instance was generated for
  duration_seconds  int generated always as (extract(epoch from (completed_at - started_at))::int) stored,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
-- One instance per template per day: makes daily generation safe to run any number of times.
create unique index tasks_one_per_template_day on public.tasks (template_id, for_date) where template_id is not null;
create index tasks_department_idx on public.tasks (department_id, status, due_date);

create table public.metrics (
  id                uuid primary key default gen_random_uuid(),
  department_id     uuid not null references public.departments (id) on delete cascade,
  name              text not null check (length(trim(name)) > 0),
  unit              text not null default '',
  period            text not null default 'weekly' check (period in ('daily', 'weekly', 'monthly')),
  aggregation       text not null default 'sum' check (aggregation in ('sum', 'average', 'latest')),
  higher_is_better  boolean not null default true,
  active            boolean not null default true,
  sort_order        int not null default 0,
  created_at        timestamptz not null default now()
);

-- A target applies from period_start until period_end (null = until replaced).
create table public.targets (
  id            uuid primary key default gen_random_uuid(),
  metric_id     uuid not null references public.metrics (id) on delete cascade,
  period_start  date not null,
  period_end    date,
  target_value  numeric not null,
  set_by        uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  check (period_end is null or period_end >= period_start)
);

create table public.metric_actuals (
  id          uuid primary key default gen_random_uuid(),
  metric_id   uuid not null references public.metrics (id) on delete cascade,
  date        date not null,
  value       numeric not null,
  entered_by  uuid references public.profiles (id) on delete set null,
  -- Set when the value came from ticking a KPI-linked task; null for the admin's manual entries.
  task_id     uuid references public.tasks (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index metric_actuals_one_per_task on public.metric_actuals (task_id) where task_id is not null;
create unique index metric_actuals_one_manual_per_day on public.metric_actuals (metric_id, date) where task_id is null;
create index metric_actuals_metric_date on public.metric_actuals (metric_id, date);

-- KPI links: finishing the task adds an amount to that KPI. Only the admin sets the link.
--   metric_ask = false: a fixed amount (metric_value) is added.
--   metric_ask = true:  the person ticking it says how many (metric_reported);
--                       metric_value is then just the suggested amount (optional).
alter table public.task_templates
  add column metric_id    uuid references public.metrics (id) on delete set null,
  add column metric_value numeric,
  add column metric_ask   boolean not null default false,
  add constraint templates_metric_link check (
    (metric_id is null and metric_value is null and not metric_ask)
    or (metric_id is not null and (metric_value is not null or metric_ask)));
alter table public.tasks
  add column metric_id       uuid references public.metrics (id) on delete set null,
  add column metric_value    numeric,
  add column metric_ask      boolean not null default false,
  add column metric_reported numeric check (metric_reported is null or metric_reported >= 0),
  add constraint tasks_metric_link check (
    (metric_id is null and metric_value is null and not metric_ask)
    or (metric_id is not null and (metric_value is not null or metric_ask)));

create table public.reports (
  id             uuid primary key default gen_random_uuid(),
  department_id  uuid not null references public.departments (id) on delete cascade,
  author_id      uuid not null references public.profiles (id) on delete cascade,
  type           text not null default 'daily' check (type in ('daily', 'weekly')),
  report_date    date not null,
  done_today     text not null default '',
  blockers       text not null default '',
  next_steps     text not null default '',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (department_id, author_id, type, report_date)
);

create table public.activity_log (
  id             bigint generated always as identity primary key,
  user_id        uuid references public.profiles (id) on delete set null,
  department_id  uuid references public.departments (id) on delete set null,
  action         text not null,
  entity         text not null,
  entity_id      uuid,
  summary        text not null default '',
  created_at     timestamptz not null default now()
);
create index activity_log_created_idx on public.activity_log (created_at desc);

-- ---------------------------------------------------------------------------
-- Access helpers (security definer so they can read profiles without recursion)
-- ---------------------------------------------------------------------------

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and active);
$$;

create function public.can_access_department(dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.active
      and (p.role = 'admin'
           or exists (select 1 from department_heads h where h.user_id = p.id and h.department_id = dept))
  );
$$;

create function public.metric_department(m uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select department_id from metrics where id = m;
$$;

create function public.today_manila() returns date
language sql stable as $$ select (now() at time zone 'Asia/Manila')::date; $$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles         enable row level security;
alter table public.departments      enable row level security;
alter table public.department_heads enable row level security;
alter table public.task_templates   enable row level security;
alter table public.tasks            enable row level security;
alter table public.metrics          enable row level security;
alter table public.targets          enable row level security;
alter table public.metric_actuals   enable row level security;
alter table public.reports          enable row level security;
alter table public.activity_log     enable row level security;

-- profiles: you see yourself, admins, and the heads of departments you can access.
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid() or public.is_admin() or role = 'admin'
  or exists (select 1 from public.department_heads h
             where h.user_id = profiles.id and public.can_access_department(h.department_id))
);
create policy profiles_admin_update on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- departments
create policy departments_select on public.departments for select to authenticated
  using (public.can_access_department(id));
create policy departments_admin_all on public.departments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- department_heads
create policy heads_select on public.department_heads for select to authenticated
  using (public.can_access_department(department_id));
create policy heads_admin_all on public.department_heads for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- task_templates: heads read their own; only the admin changes them.
create policy templates_select on public.task_templates for select to authenticated
  using (public.can_access_department(department_id));
create policy templates_admin_all on public.task_templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- tasks: heads read, add and update tasks in their departments; only the admin deletes.
create policy tasks_select on public.tasks for select to authenticated
  using (public.can_access_department(department_id));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.can_access_department(department_id));
create policy tasks_update on public.tasks for update to authenticated
  using (public.can_access_department(department_id))
  with check (public.can_access_department(department_id));
create policy tasks_admin_delete on public.tasks for delete to authenticated
  using (public.is_admin());

-- metrics and targets: heads read; the admin edits.
create policy metrics_select on public.metrics for select to authenticated
  using (public.can_access_department(department_id));
create policy metrics_admin_all on public.metrics for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy targets_select on public.targets for select to authenticated
  using (public.can_access_department(public.metric_department(metric_id)));
create policy targets_admin_all on public.targets for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- metric actuals: heads read them; only the admin types values in. Heads change KPIs
-- only by finishing KPI-linked tasks (a trigger writes those rows).
create policy actuals_select on public.metric_actuals for select to authenticated
  using (public.can_access_department(public.metric_department(metric_id)));
create policy actuals_admin_all on public.metric_actuals for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- reports: read within your departments; write only your own.
create policy reports_select on public.reports for select to authenticated
  using (public.can_access_department(department_id));
create policy reports_insert on public.reports for insert to authenticated
  with check (author_id = auth.uid() and public.can_access_department(department_id));
create policy reports_update on public.reports for update to authenticated
  using (author_id = auth.uid() and public.can_access_department(department_id))
  with check (author_id = auth.uid() and public.can_access_department(department_id));
create policy reports_admin_delete on public.reports for delete to authenticated
  using (public.is_admin());

-- activity log: read-only for users; written only by triggers.
create policy activity_select on public.activity_log for select to authenticated
  using (public.is_admin() or (department_id is not null and public.can_access_department(department_id)));

-- ---------------------------------------------------------------------------
-- Task accountability: the server, not the browser, sets who and when.
-- ---------------------------------------------------------------------------

create function public.tasks_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    if coalesce(current_setting('app.generating', true), '') = 'on' then
      new.created_by := null;            -- created by a daily template
    else
      new.created_by := auth.uid();
      new.template_id := null;           -- only the generator makes template instances
      new.for_date := null;
      if not public.is_admin() then      -- only the admin links tasks to KPIs
        new.metric_id := null; new.metric_value := null; new.metric_ask := false;
      end if;
    end if;
    new.started_at := case when new.status in ('in_progress', 'done') then now() end;
    new.completed_at := case when new.status = 'done' then now() end;
    new.completed_by := case when new.status = 'done' then auth.uid() end;
    if new.status <> 'done' or not new.metric_ask then new.metric_reported := null;
    else new.metric_reported := coalesce(new.metric_reported, new.metric_value); end if;
    return new;
  end if;

  -- UPDATE: these never change from the client
  new.created_by  := old.created_by;
  new.created_at  := old.created_at;
  new.template_id := old.template_id;
  new.for_date    := old.for_date;
  new.updated_at  := now();
  if not public.is_admin() then
    new.metric_id := old.metric_id; new.metric_value := old.metric_value; new.metric_ask := old.metric_ask;
    -- Heads give the "how many" only at the moment they tick an ask-task as done.
    if not (old.metric_ask and new.status = 'done' and old.status is distinct from 'done') then
      new.metric_reported := old.metric_reported;
    end if;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'todo' then
      new.started_at := null; new.completed_at := null; new.completed_by := null;
    elsif new.status = 'in_progress' then
      new.started_at := case when old.status = 'done' and old.started_at is not null then old.started_at else now() end;
      new.completed_at := null; new.completed_by := null;
    else -- done
      new.started_at := old.started_at;
      new.completed_at := now();
      new.completed_by := auth.uid();
    end if;
  else
    new.started_at := old.started_at;
    new.completed_at := old.completed_at;
    new.completed_by := old.completed_by;
  end if;

  -- "How many" only exists on finished ask-tasks.
  if new.status <> 'done' or not new.metric_ask then
    new.metric_reported := null;
  elsif new.metric_reported is null then
    new.metric_reported := new.metric_value; -- fall back to the suggested amount
    if new.metric_reported is null then
      raise exception 'Enter how many before marking “%” done.', new.title using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

create trigger tasks_before_write before insert or update on public.tasks
  for each row execute function public.tasks_before_write();

create function public.stamp_entered_by() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.task_id is not null then
    select completed_by into new.entered_by from tasks where id = new.task_id;
  else
    new.entered_by := auth.uid();
  end if;
  if tg_op = 'UPDATE' then new.created_at := old.created_at; new.task_id := old.task_id; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger actuals_stamp before insert or update on public.metric_actuals
  for each row execute function public.stamp_entered_by();

create function public.stamp_set_by() returns trigger
language plpgsql security definer set search_path = public as $$
begin new.set_by := auth.uid(); return new; end $$;
create trigger targets_stamp before insert or update on public.targets
  for each row execute function public.stamp_set_by();

create function public.reports_touch() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' then new.created_at := old.created_at; new.author_id := old.author_id; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger reports_touch before insert or update on public.reports
  for each row execute function public.reports_touch();

-- ---------------------------------------------------------------------------
-- KPI-linked tasks: finishing one adds its value to the KPI; unticking removes it.
-- ---------------------------------------------------------------------------

create function public.sync_task_kpi() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  amount numeric := case when new.metric_ask then new.metric_reported else new.metric_value end;
begin
  if new.status = 'done' and new.metric_id is not null and amount is not null then
    if exists (select 1 from metric_actuals where task_id = new.id) then
      update metric_actuals
         set metric_id = new.metric_id, value = amount,
             date = (new.completed_at at time zone 'Asia/Manila')::date
       where task_id = new.id
         and (metric_id, value, date) is distinct from
             (new.metric_id, amount, (new.completed_at at time zone 'Asia/Manila')::date);
    else
      insert into metric_actuals (metric_id, date, value, task_id)
      values (new.metric_id, (new.completed_at at time zone 'Asia/Manila')::date, amount, new.id);
    end if;
  else
    delete from metric_actuals where task_id = new.id;
  end if;
  return null;
end $$;
create trigger tasks_sync_kpi after insert or update of status, metric_id, metric_value, metric_ask, metric_reported, completed_at on public.tasks
  for each row execute function public.sync_task_kpi();

-- ---------------------------------------------------------------------------
-- Activity log
-- ---------------------------------------------------------------------------

create function public.log_task_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  act text;
  t public.tasks;
begin
  if tg_op = 'DELETE' then t := old; act := 'deleted';
  elsif tg_op = 'INSERT' then
    if new.template_id is not null then return null; end if; -- skip daily auto-generation noise
    t := new; act := 'created';
  else
    t := new;
    if new.status is distinct from old.status then
      act := case new.status when 'done' then 'completed'
                             when 'in_progress' then case when old.status = 'done' then 'reopened' else 'started' end
                             else 'reset' end;
    elsif new.assigned_to is distinct from old.assigned_to then act := 'reassigned';
    else act := 'edited';
    end if;
  end if;
  insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
  values (auth.uid(), t.department_id, act, 'task', t.id, t.title);
  return null;
end $$;
create trigger tasks_log after insert or update or delete on public.tasks
  for each row execute function public.log_task_activity();

create function public.log_report_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
  values (auth.uid(), new.department_id,
          case when tg_op = 'INSERT' then 'submitted' else 'updated' end,
          new.type || ' report', new.id, to_char(new.report_date, 'Mon DD'));
  return null;
end $$;
create trigger reports_log after insert or update on public.reports
  for each row execute function public.log_report_activity();

create function public.log_actual_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare m public.metrics;
begin
  select * into m from metrics where id = new.metric_id;
  insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
  values (auth.uid(), m.department_id, 'entered', 'actual', new.id,
          m.name || ': ' || case when new.task_id is not null then '+' else '' end
          || trim(to_char(new.value, 'FM999999990.##')) || ' for ' || to_char(new.date, 'Mon DD')
          || coalesce(' from task “' || (select title from tasks where id = new.task_id) || '”', ''));
  return null;
end $$;
create trigger actuals_log after insert or update on public.metric_actuals
  for each row execute function public.log_actual_activity();

-- Admin changes to setup tables.
create function public.log_setup_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  dept uuid;
  label text;
begin
  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  dept := nullif(r ->> 'department_id', '')::uuid;
  if dept is null and r ? 'metric_id' then dept := public.metric_department((r ->> 'metric_id')::uuid); end if;
  if tg_table_name = 'profiles' or tg_table_name = 'department_heads' then
    select coalesce(nullif(full_name, ''), email) into label from profiles
     where id = coalesce(nullif(r ->> 'user_id', ''), r ->> 'id')::uuid;
  elsif tg_table_name = 'targets' then
    select name || ' → ' || (r ->> 'target_value') into label from metrics where id = (r ->> 'metric_id')::uuid;
  else
    label := coalesce(r ->> 'title', r ->> 'name', '');
  end if;
  insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
  values (auth.uid(), dept, lower(tg_op), tg_table_name,
          case when r ? 'id' then (r ->> 'id')::uuid end, coalesce(label, ''));
  return null;
end $$;
create trigger metrics_log   after insert or update or delete on public.metrics          for each row execute function public.log_setup_activity();
create trigger targets_log   after insert or update or delete on public.targets          for each row execute function public.log_setup_activity();
create trigger templates_log after insert or update or delete on public.task_templates   for each row execute function public.log_setup_activity();
create trigger heads_log     after insert or delete           on public.department_heads for each row execute function public.log_setup_activity();
create trigger profiles_log  after update                     on public.profiles         for each row execute function public.log_setup_activity();

-- ---------------------------------------------------------------------------
-- New sign-ins get a profile (with no departments, so they see nothing until invited).
-- ---------------------------------------------------------------------------

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, lower(new.email),
          coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Daily recurring tasks
-- ---------------------------------------------------------------------------

create function public.generate_daily_tasks(p_date date default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  d date := coalesce(p_date, public.today_manila());
  dow int := extract(dow from d);
  n int;
begin
  perform set_config('app.generating', 'on', true);
  insert into tasks (department_id, title, notes, assigned_to, due_date, template_id, for_date, status, metric_id, metric_value, metric_ask)
  select t.department_id, t.title, t.notes, t.default_assignee, d, t.id, d, 'todo', t.metric_id, t.metric_value, t.metric_ask
    from task_templates t
   where t.active
     and (t.recurrence = 'daily'
          or (t.recurrence = 'weekdays' and dow between 1 and 5)
          or (t.recurrence = 'specific_days' and dow = any (t.days_of_week)))
   order by t.sort_order
  on conflict (template_id, for_date) where template_id is not null do nothing;
  get diagnostics n = row_count;
  perform set_config('app.generating', 'off', true);
  return n;
end $$;
revoke execute on function public.generate_daily_tasks(date) from public, anon, authenticated;

-- Safety net called by the app on load: creates today's instances if the cron job
-- has not run yet (e.g. the free project was paused). Safe to call repeatedly.
create function public.ensure_today_tasks() returns int
language sql security definer set search_path = public as $$
  select case when exists (select 1 from profiles where id = auth.uid() and active)
              then public.generate_daily_tasks() else 0 end;
$$;
revoke execute on function public.ensure_today_tasks() from public, anon;
grant execute on function public.ensure_today_tasks() to authenticated;
