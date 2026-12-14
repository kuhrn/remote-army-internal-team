-- Role names Kern creates in the dashboard (e.g. "Founder", "Team Lead", "Head Coach").
-- Each role name has an access level, and a person's access follows their role:
--   'admin' = full access (every department, people and setup)
--   'head'  = own departments only
-- Additive: profiles.role stays the access level that all access rules already use.

create table public.role_names (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(trim(name)) > 0),
  access      text not null check (access in ('admin', 'head')),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
create unique index role_names_name_unique on public.role_names (lower(trim(name)));

insert into public.role_names (name, access, sort_order) values
  ('Admin', 'admin', 1),
  ('Department head', 'head', 2),                -- default for new sign-ins
  ('Marketing Head', 'head', 3),                 -- Kai
  ('Academy Coach', 'head', 4),                  -- Carol
  ('Lead Generation Specialist', 'head', 5);     -- Mark
-- Pick these in People & setup when inviting Kai, Carol and Mark (or under Manage afterwards).

alter table public.profiles
  add column role_name_id uuid references public.role_names (id) on delete restrict;
update public.profiles p
   set role_name_id = (select r.id from public.role_names r where r.access = p.role order by r.sort_order limit 1);

alter table public.role_names enable row level security;
create policy role_names_select on public.role_names for select to authenticated using (true);
create policy role_names_admin_all on public.role_names for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- A person's access level always comes from their role name.
create function public.profiles_role_from_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role_name_id is null then
    select id into new.role_name_id from role_names where access = new.role order by sort_order, created_at limit 1;
  elsif tg_op = 'INSERT' or new.role_name_id is distinct from old.role_name_id then
    select access into new.role from role_names where id = new.role_name_id;
  else
    -- role changed directly without a new role name: pick the first role name with that access
    if new.role is distinct from old.role then
      select id into new.role_name_id from role_names where access = new.role order by sort_order, created_at limit 1;
    end if;
  end if;
  return new;
end $$;
create trigger profiles_role_from_name before insert or update on public.profiles
  for each row execute function public.profiles_role_from_name();

-- Changing a role name's access level updates everyone who has it.
create function public.role_names_sync_access() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.access is distinct from old.access then
    update profiles set role = new.access where role_name_id = new.id;
  end if;
  return null;
end $$;
create trigger role_names_sync_access after update of access on public.role_names
  for each row execute function public.role_names_sync_access();

-- Never leave the dashboard without an active person who has full access.
create function public.keep_an_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles) and not exists (select 1 from profiles where role = 'admin' and active) then
    raise exception 'At least one active person must keep full access.' using errcode = '23514';
  end if;
  if not exists (select 1 from role_names where access = 'admin') then
    raise exception 'Keep at least one role with full access.' using errcode = '23514';
  end if;
  return null;
end $$;
create trigger profiles_keep_an_admin after update on public.profiles
  for each statement execute function public.keep_an_admin();
create trigger role_names_keep_an_admin after update or delete on public.role_names
  for each statement execute function public.keep_an_admin();

-- Log role-name changes for the admin.
create trigger role_names_log after insert or update or delete on public.role_names
  for each row execute function public.log_setup_activity();
