-- Add-on (5 Dec 2026): hand-off tasks, shared-inbox counts by Gmail label, and owner tags.
-- Additive only: new columns with defaults, a new table, new triggers. Existing rows keep
-- working. Access rules from 0001 are unchanged. (AI-assistant features were removed at Kern's request.)

-- ---------------------------------------------------------------------------
-- 1. New task fields
-- ---------------------------------------------------------------------------
alter table public.tasks
  add column linked_task_id uuid references public.tasks (id) on delete set null,   -- hand-off partner
  add column source_label   text;  -- e.g. 'support@ · Assigned/Carol', 'Calendar · Academy – Carol'

alter table public.task_templates
  add column linked_template_id uuid references public.task_templates (id) on delete set null;

-- ---------------------------------------------------------------------------
-- 2. Owner tags and hand-off rules
-- ---------------------------------------------------------------------------
create function public.tasks_owner_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  generating boolean := coalesce(current_setting('app.generating', true), '') = 'on';
  tag text;
begin
  -- Owner tag in the title, e.g. "[Carol] Mock interview batch 3", picks the owner when none is set.
  if new.assigned_to is null then
    tag := substring(new.title from '^\s*\[([^\]]+)\]');
    if tag is not null then
      select p.id into new.assigned_to
        from profiles p
       where p.active
         and lower(split_part(coalesce(nullif(p.full_name, ''), p.email), ' ', 1)) = lower(trim(tag))
         and (p.role = 'admin' or exists (select 1 from department_heads h where h.user_id = p.id and h.department_id = new.department_id))
       limit 1;
    end if;
  end if;

  -- Only the admin (or the daily generator) links hand-off pairs.
  if not generating and not public.is_admin() then
    new.linked_task_id := case when tg_op = 'UPDATE' then old.linked_task_id end;
  end if;
  return new;
end $$;
-- Runs after tasks_before_write (triggers fire in name order).
create trigger tasks_owner_rules before insert or update on public.tasks
  for each row execute function public.tasks_owner_rules();

-- Hand-offs are two-way: linking B → A also links A → B.
create function public.tasks_link_back() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.linked_task_id is not null then
    update tasks set linked_task_id = new.id
     where id = new.linked_task_id and linked_task_id is distinct from new.id;
  end if;
  if tg_op = 'UPDATE' and old.linked_task_id is not null and old.linked_task_id is distinct from new.linked_task_id then
    update tasks set linked_task_id = null where id = old.linked_task_id and linked_task_id = new.id;
  end if;
  return null;
end $$;
create trigger tasks_link_back after insert or update of linked_task_id on public.tasks
  for each row execute function public.tasks_link_back();

-- Don't fill the activity log with "edited" entries for hand-off linking alone.
create or replace function public.log_task_activity() returns trigger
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
    if (to_jsonb(new) - 'linked_task_id' - 'updated_at') = (to_jsonb(old) - 'linked_task_id' - 'updated_at') then
      return null;
    end if;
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

-- ---------------------------------------------------------------------------
-- 3. Daily generator: also links hand-off pairs created from linked templates
-- ---------------------------------------------------------------------------
create or replace function public.generate_daily_tasks(p_date date default null) returns int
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

  -- Link one side of each pair; tasks_link_back links the other side.
  update tasks a set linked_task_id = b.id
    from tasks b, task_templates ta
   where a.for_date = d and b.for_date = d and a.id < b.id
     and a.linked_task_id is null and b.linked_task_id is null
     and ta.id = a.template_id
     and (ta.linked_template_id = b.template_id
          or exists (select 1 from task_templates tb where tb.id = b.template_id and tb.linked_template_id = a.template_id));

  perform set_config('app.generating', 'off', true);
  return n;
end $$;
revoke execute on function public.generate_daily_tasks(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Shared inbox (hello@ / support@) counts by Gmail label — entered or imported
--    by Kern until Gmail is connected. Labels like Staff-MG or Assigned/Carol name the owner.
-- ---------------------------------------------------------------------------
create table public.inbox_activity (
  id             uuid primary key default gen_random_uuid(),
  date           date not null,
  mailbox        text not null check (mailbox in ('hello', 'support')),
  label          text not null check (length(trim(label)) > 0),
  item_count     int not null check (item_count >= 0),
  department_id  uuid references public.departments (id) on delete set null,
  owner_id       uuid references public.profiles (id) on delete set null,
  note           text,
  entered_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  unique (date, mailbox, label)
);
alter table public.inbox_activity enable row level security;
create policy inbox_select on public.inbox_activity for select to authenticated
  using (public.is_admin() or (department_id is not null and public.can_access_department(department_id)));
create policy inbox_admin_all on public.inbox_activity for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create function public.name_initials(n text, every_word boolean) returns text
language sql immutable as $$
  select upper(string_agg(left(w, 1), '' order by i))
    from unnest(regexp_split_to_array(trim(n), '\s+')) with ordinality as x(w, i)
   where every_word or i = 1 or i = array_length(regexp_split_to_array(trim(n), '\s+'), 1);
$$;

-- Work out the owner and department from the label.
create function public.inbox_resolve_label() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  l text := trim(new.label);
  who uuid;
begin
  new.label := l;
  new.entered_by := auth.uid();
  if l ilike 'Staff-%' then
    -- Staff-MG = Mark Garcia (first + last initial); all initials also match (Staff-CDJ).
    select id into who from profiles p
     where upper(substring(l from 7)) in (public.name_initials(p.full_name, false), public.name_initials(p.full_name, true))
     limit 1;
  elsif l ilike 'Assigned/%' then
    select id into who from profiles where lower(split_part(full_name, ' ', 1)) = lower(split_part(l, '/', 2)) limit 1;
  end if;
  new.owner_id := coalesce(new.owner_id, who);
  if new.owner_id is not null and new.department_id is null then
    select department_id into new.department_id from department_heads where user_id = new.owner_id
     order by (select sort_order from departments where id = department_id) limit 1;
  end if;
  return new;
end $$;
create trigger inbox_resolve before insert or update on public.inbox_activity
  for each row execute function public.inbox_resolve_label();
