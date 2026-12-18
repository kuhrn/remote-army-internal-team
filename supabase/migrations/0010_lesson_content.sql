-- VA Academy Lesson Plan: every lesson can be edited on the page (Academy → Lesson Plan). Additive only.
-- `content` holds the whole edited lesson (title, objective, stage, format, audience, length, outline, talking
-- points, demo ideas, activity, quick check, format notes, checklists, resources, related lessons).
-- Null means the lesson uses its original content from src/lib/lessonPlanData.ts ("Restore original").
-- Run after 0009_lesson_plan.sql.

alter table public.academy_lessons add column if not exists content jsonb
  check (content is null or (jsonb_typeof(content) = 'object'
    and char_length(coalesce(content->>'title', '')) between 1 and 200
    and char_length(coalesce(content->>'objective', '')) between 1 and 500
    and content->>'stage' in ('Start Here', 'Get Hired', 'Thrive', 'Level Up', 'All stages')
    and content->>'format' in ('Video', 'Guide', 'Template', 'Interactive Tool', 'Worksheet', 'Live Session', 'Bot Practice')
    and content->>'audience' in ('Beginner', 'Intermediate', 'Beginner + Intermediate')
    and pg_column_size(content) <= 65536));

-- Activity log: same as 0009, plus "content edited" / "content restored".
create or replace function public.log_lesson_activity() returns trigger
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
    case when tg_op = 'UPDATE' and new.asset_url is distinct from old.asset_url then 'asset link' end,
    case when tg_op = 'UPDATE' and new.content is distinct from old.content
      then case when new.content is null then 'content restored' else 'content edited' end end);
  if tg_op = 'INSERT' and new.owner <> 'Carol' then what := concat_ws(', ', what, 'owner ' || new.owner); end if;
  if tg_op = 'INSERT' and new.notes is not null then what := concat_ws(', ', what, 'notes'); end if;
  if tg_op = 'INSERT' and new.asset_url is not null then what := concat_ws(', ', what, 'asset link'); end if;
  if tg_op = 'INSERT' and new.content is not null then what := concat_ws(', ', what, 'content edited'); end if;
  if coalesce(what, '') <> '' then
    insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
    values (auth.uid(), dept, 'update', 'lesson', null, new.lesson_id || ': ' || what);
  end if;
  return null;
end $$;
revoke execute on function public.log_lesson_activity() from public, anon, authenticated;
