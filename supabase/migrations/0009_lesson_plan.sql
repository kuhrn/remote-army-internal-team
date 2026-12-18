-- VA Academy Lesson Plan (Academy → Lesson Plan). Additive only: one new table, nothing existing changes.
-- The lesson content itself ships with the app (src/lib/lessonPlanData.ts). This table keeps what Carol
-- changes: status, owner, notes and asset link for each lesson, plus lessons she adds (`custom`).
-- Access: the same people as the Academy pages (Kern and the Academy head). Only Kern deletes.

create table public.academy_lessons (
  lesson_id   text primary key check (lesson_id ~ '^[A-Z][A-Z0-9]{1,3}-[0-9]{2,3}$'),
  status      text not null default 'Not Started' check (status in ('Not Started', 'Drafting', 'In Review', 'Published')),
  owner       text not null default 'Carol' check (owner in ('Carol', 'Guest', 'AI-assisted')),
  notes       text check (char_length(notes) <= 4000),
  asset_url   text check (asset_url is null or (asset_url ~* '^https?://\S+$' and char_length(asset_url) <= 1000)),
  -- Lessons added on the page: { sectionId, stage, title, format, audience, estimatedMinutes, objective }.
  custom      jsonb check (custom is null or (jsonb_typeof(custom) = 'object'
                and char_length(coalesce(custom->>'title', '')) between 1 and 200
                and char_length(coalesce(custom->>'objective', '')) between 1 and 500)),
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now()
);

create function public.can_access_academy() returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_access_department((select id from departments where slug = 'academy-coaching'));
$$;

alter table public.academy_lessons enable row level security;
create policy academy_lessons_select on public.academy_lessons for select to authenticated using (public.can_access_academy());
create policy academy_lessons_insert on public.academy_lessons for insert to authenticated with check (public.can_access_academy());
create policy academy_lessons_update on public.academy_lessons for update to authenticated
  using (public.can_access_academy()) with check (public.can_access_academy());
create policy academy_lessons_admin_delete on public.academy_lessons for delete to authenticated using (public.is_admin());

-- Who changed it and when is set by the database, not the browser. A lesson's added content can't be swapped later.
create function public.academy_lessons_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.custom := old.custom; end if;
  return new;
end $$;
create trigger academy_lessons_stamp before insert or update on public.academy_lessons
  for each row execute function public.academy_lessons_stamp();

-- Activity log entries in the Academy department.
create function public.log_lesson_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  dept uuid := (select id from departments where slug = 'academy-coaching');
  what text;
begin
  if auth.uid() is null then return null; end if;
  if tg_op = 'INSERT' and new.custom is not null then
    insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
    values (auth.uid(), dept, 'created', 'lesson', null, new.lesson_id || ' · ' || (new.custom->>'title'));
    return null;
  end if;
  what := concat_ws(', ',
    case when tg_op = 'INSERT' or new.status is distinct from old.status then 'status ' || lower(new.status) end,
    case when tg_op = 'UPDATE' and new.owner is distinct from old.owner then 'owner ' || new.owner end,
    case when tg_op = 'UPDATE' and new.notes is distinct from old.notes then 'notes' end,
    case when tg_op = 'UPDATE' and new.asset_url is distinct from old.asset_url then 'asset link' end);
  if tg_op = 'INSERT' and new.owner <> 'Carol' then what := concat_ws(', ', what, 'owner ' || new.owner); end if;
  if tg_op = 'INSERT' and new.notes is not null then what := concat_ws(', ', what, 'notes'); end if;
  if tg_op = 'INSERT' and new.asset_url is not null then what := concat_ws(', ', what, 'asset link'); end if;
  if coalesce(what, '') <> '' then
    insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
    values (auth.uid(), dept, 'update', 'lesson', null, new.lesson_id || ': ' || what);
  end if;
  return null;
end $$;
create trigger academy_lessons_log after insert or update on public.academy_lessons
  for each row execute function public.log_lesson_activity();

revoke execute on function public.academy_lessons_stamp() from public, anon, authenticated;
revoke execute on function public.log_lesson_activity() from public, anon, authenticated;
