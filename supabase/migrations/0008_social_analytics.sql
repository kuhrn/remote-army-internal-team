-- Social Analytics for the Marketing tab (additive only: new tables, nothing existing changes).
-- Organic social only — no ad spend, budgets or other finance data.
--   • Four accounts: the Facebook Page, Instagram business account, LinkedIn company page, TikTok @remotearmyph.
--   • Every platform works in "manual" mode on day one (weekly numbers typed in, or a CSV upload) and
--     switches to "api" once Kern connects it; both write to the same tables, so the charts don't change.
--     API rows win: a manual/CSV row for the same account and date is kept but marked superseded.
--   • Only Kern (admin) and the Marketing head can see or enter any of it.
--   • API tokens never live in these tables (Meta's token is an Edge Function secret; LinkedIn/TikTok
--     OAuth tokens go in social_secrets, which has no policies, so only the server can read them).

-- Kern or the Marketing head (who, like every head, needs a connected calendar — see 0007).
create function public.can_see_social() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or exists (select 1 from departments d where d.slug = 'marketing' and public.can_access_department(d.id));
$$;

create table public.social_accounts (
  id              uuid primary key default gen_random_uuid(),
  platform        text not null unique check (platform in ('facebook', 'instagram', 'linkedin', 'tiktok')),
  handle          text,
  display_name    text not null,
  external_id     text,   -- Page ID / IG user ID / organization ID / TikTok open_id, filled in when connected
  mode            text not null default 'manual' check (mode in ('manual', 'api')),
  status          text not null default 'not_connected'
                  check (status in ('not_connected', 'connected', 'needs_reconnect', 'error', 'pending_approval')),
  last_synced_at  timestamptz,
  last_error      text,
  sort_order      int not null default 0,
  created_at      timestamptz not null default now()
);

-- One row per account per day per source. Weekly manual numbers are stored on the last day of the week.
create table public.social_daily_metrics (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.social_accounts (id) on delete cascade,
  date             date not null,
  followers        int check (followers >= 0),         -- total at the end of the day/week
  follower_change  int,                                -- net new followers in the day/week
  reach            int check (reach >= 0),
  views            int check (views >= 0),
  engagements      int check (engagements >= 0),       -- reactions/likes + comments + shares + saves
  profile_views    int check (profile_views >= 0),
  link_clicks      int check (link_clicks >= 0),       -- clicks to remotearmyph.com where available
  comments         int check (comments >= 0),
  dms_received     int check (dms_received >= 0),
  source           text not null check (source in ('api', 'manual', 'csv')),
  entered_by       uuid references public.profiles (id) on delete set null,   -- null for API rows
  superseded       boolean not null default false,
  created_at       timestamptz not null default now(),
  unique (account_id, date, source)
);
create index social_daily_metrics_date on public.social_daily_metrics (date);

create table public.social_posts (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.social_accounts (id) on delete cascade,
  external_post_id  text,
  posted_at         timestamptz not null,
  post_type         text not null default 'post' check (post_type in ('post', 'reel', 'video', 'story', 'article')),
  caption_excerpt   text,
  permalink         text,
  owner             text,     -- who made it: Kai, Sierra, Alec, Kern… (free text: not everyone is a dashboard user)
  task_id           uuid references public.tasks (id) on delete set null,
  source            text not null default 'manual' check (source in ('api', 'manual', 'csv')),
  created_at        timestamptz not null default now(),
  unique (account_id, external_post_id)
);
create index social_posts_posted on public.social_posts (posted_at);

create table public.social_post_metrics (
  id               uuid primary key default gen_random_uuid(),
  post_id          uuid not null references public.social_posts (id) on delete cascade,
  date             date not null,      -- the day these lifetime totals were read
  views            int check (views >= 0),
  reach            int check (reach >= 0),
  likes_reactions  int check (likes_reactions >= 0),
  comments         int check (comments >= 0),
  shares           int check (shares >= 0),
  saves            int check (saves >= 0),
  clicks           int check (clicks >= 0),
  source           text not null check (source in ('api', 'manual', 'csv')),
  created_at       timestamptz not null default now(),
  unique (post_id, date, source)
);

-- Comments and DMs with their first reply; response time = first_reply_at − received_at.
create table public.social_responses (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references public.social_accounts (id) on delete cascade,
  channel         text not null check (channel in ('comment', 'dm')),
  received_at     timestamptz not null,
  first_reply_at  timestamptz,
  replied_by      text,
  source          text not null default 'manual' check (source in ('api', 'manual')),
  entered_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  check (first_reply_at is null or first_reply_at >= received_at)
);

create table public.social_leads (
  id                     uuid primary key default gen_random_uuid(),
  date                   date not null,
  platform               text not null check (platform in ('facebook', 'instagram', 'linkedin_company', 'linkedin_kern_personal', 'tiktok', 'other')),
  lead_name_or_company   text not null check (length(trim(lead_name_or_company)) > 0),
  notes                  text,
  utm_source             text,
  entered_by             uuid references public.profiles (id) on delete set null,
  created_at             timestamptz not null default now()
);

create table public.sync_runs (
  id             uuid primary key default gen_random_uuid(),
  platform       text not null,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  status         text not null default 'running' check (status in ('running', 'ok', 'error', 'skipped')),
  rows_written   int not null default 0,
  error_message  text
);
create index sync_runs_started on public.sync_runs (started_at desc);

-- LinkedIn/TikTok OAuth tokens (server only: no policies).
create table public.social_secrets (
  platform        text primary key references public.social_accounts (platform) on delete cascade,
  access_token    text not null,
  refresh_token   text,
  expires_at      timestamptz,
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Access: Kern and the Marketing head read everything; they can add/edit their own manual and CSV
-- numbers, posts, response times and leads. API rows, account status and sync runs are written
-- by the server (service role) only.
-- ---------------------------------------------------------------------------
alter table public.social_accounts enable row level security;
alter table public.social_daily_metrics enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_post_metrics enable row level security;
alter table public.social_responses enable row level security;
alter table public.social_leads enable row level security;
alter table public.sync_runs enable row level security;
alter table public.social_secrets enable row level security;

create policy social_accounts_select on public.social_accounts for select to authenticated using (public.can_see_social());
-- Kern can fix a handle or display name; status and mode are changed by the server.
create policy social_accounts_admin_update on public.social_accounts for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy social_metrics_select on public.social_daily_metrics for select to authenticated using (public.can_see_social());
create policy social_metrics_write on public.social_daily_metrics for insert to authenticated
  with check (public.can_see_social() and source in ('manual', 'csv'));
create policy social_metrics_update on public.social_daily_metrics for update to authenticated
  using (public.can_see_social() and source in ('manual', 'csv')) with check (public.can_see_social() and source in ('manual', 'csv'));
create policy social_metrics_delete on public.social_daily_metrics for delete to authenticated
  using (public.can_see_social() and source in ('manual', 'csv'));

create policy social_posts_select on public.social_posts for select to authenticated using (public.can_see_social());
create policy social_posts_insert on public.social_posts for insert to authenticated
  with check (public.can_see_social() and source in ('manual', 'csv'));
-- Owner and task link can be set on any post (including API ones); the trigger below keeps API fields fixed.
create policy social_posts_update on public.social_posts for update to authenticated
  using (public.can_see_social()) with check (public.can_see_social());
create policy social_posts_delete on public.social_posts for delete to authenticated
  using (public.can_see_social() and source in ('manual', 'csv'));

create policy social_post_metrics_select on public.social_post_metrics for select to authenticated using (public.can_see_social());
create policy social_post_metrics_write on public.social_post_metrics for insert to authenticated
  with check (public.can_see_social() and source in ('manual', 'csv'));
create policy social_post_metrics_update on public.social_post_metrics for update to authenticated
  using (public.can_see_social() and source in ('manual', 'csv')) with check (public.can_see_social() and source in ('manual', 'csv'));
create policy social_post_metrics_delete on public.social_post_metrics for delete to authenticated
  using (public.can_see_social() and source in ('manual', 'csv'));

create policy social_responses_select on public.social_responses for select to authenticated using (public.can_see_social());
create policy social_responses_insert on public.social_responses for insert to authenticated
  with check (public.can_see_social() and source = 'manual');
create policy social_responses_update on public.social_responses for update to authenticated
  using (public.can_see_social() and source = 'manual') with check (public.can_see_social() and source = 'manual');
create policy social_responses_delete on public.social_responses for delete to authenticated
  using (public.can_see_social() and source = 'manual');

create policy social_leads_select on public.social_leads for select to authenticated using (public.can_see_social());
create policy social_leads_insert on public.social_leads for insert to authenticated with check (public.can_see_social());
create policy social_leads_update on public.social_leads for update to authenticated
  using (public.can_see_social()) with check (public.can_see_social());
create policy social_leads_delete on public.social_leads for delete to authenticated using (public.can_see_social());

create policy sync_runs_select on public.sync_runs for select to authenticated using (public.can_see_social());

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
-- Who entered it is set by the database, never by the browser (null for server/API writes).
create function public.social_stamp_entered_by() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.entered_by := auth.uid();
  return new;
end $$;
create trigger social_metrics_stamp before insert or update on public.social_daily_metrics
  for each row execute function public.social_stamp_entered_by();
create trigger social_responses_stamp before insert or update on public.social_responses
  for each row execute function public.social_stamp_entered_by();
create trigger social_leads_stamp before insert or update on public.social_leads
  for each row execute function public.social_stamp_entered_by();

-- API data wins: an API row for a date marks the manual/CSV rows for that date superseded,
-- and a manual/CSV row added after the API row arrives superseded.
create function public.social_supersede() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'api' then
    new.superseded := false;
    update social_daily_metrics set superseded = true
     where account_id = new.account_id and date = new.date and source <> 'api' and not superseded;
  else
    new.superseded := exists (select 1 from social_daily_metrics
                               where account_id = new.account_id and date = new.date and source = 'api');
  end if;
  return new;
end $$;
create trigger social_metrics_supersede before insert or update of account_id, date, source on public.social_daily_metrics
  for each row execute function public.social_supersede();

-- People may set a post's owner or task link, but not rewrite what the platform reported.
create function public.social_posts_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.source = 'api' then
    new.account_id := old.account_id; new.external_post_id := old.external_post_id; new.posted_at := old.posted_at;
    new.post_type := old.post_type; new.caption_excerpt := old.caption_excerpt; new.permalink := old.permalink;
    new.source := old.source;
  end if;
  return new;
end $$;
create trigger social_posts_guard before update on public.social_posts
  for each row execute function public.social_posts_guard();

-- Activity log entries (Marketing department) for things people enter by hand.
create function public.log_social_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  dept uuid := (select id from departments where slug = 'marketing');
  plat text;
begin
  if auth.uid() is null then return null; end if;  -- API syncs are logged in sync_runs instead
  if tg_table_name = 'social_daily_metrics' then
    select display_name into plat from social_accounts where id = new.account_id;
    insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
    values (auth.uid(), dept, 'entered', 'social', new.id,
            plat || ' numbers for ' || to_char(new.date, 'Mon DD') || case when new.source = 'csv' then ' (CSV)' else '' end);
  elsif tg_table_name = 'social_leads' then
    insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
    values (auth.uid(), dept, 'created', 'lead', new.id, new.lead_name_or_company);
  elsif tg_table_name = 'social_posts' then
    select display_name into plat from social_accounts where id = new.account_id;
    insert into activity_log (user_id, department_id, action, entity, entity_id, summary)
    values (auth.uid(), dept, 'created', 'post', new.id, plat || coalesce(' · ' || left(new.caption_excerpt, 60), ''));
  end if;
  return null;
end $$;
create trigger social_metrics_log after insert on public.social_daily_metrics
  for each row execute function public.log_social_activity();
create trigger social_leads_log after insert on public.social_leads
  for each row execute function public.log_social_activity();
create trigger social_posts_log after insert on public.social_posts
  for each row execute function public.log_social_activity();

revoke execute on function public.social_supersede() from public, anon, authenticated;
revoke execute on function public.social_posts_guard() from public, anon, authenticated;
revoke execute on function public.social_stamp_entered_by() from public, anon, authenticated;
revoke execute on function public.log_social_activity() from public, anon, authenticated;

-- The four accounts. LinkedIn and TikTok need the platforms' approval before their APIs can be used.
-- Handles are placeholders until Kern confirms them (Settings → Social connections).
insert into public.social_accounts (platform, handle, display_name, status, sort_order) values
  ('facebook',  null,            'Facebook',  'not_connected',    1),
  ('instagram', null,            'Instagram', 'not_connected',    2),
  ('linkedin',  null,            'LinkedIn',  'pending_approval', 3),
  ('tiktok',    '@remotearmyph', 'TikTok',    'pending_approval', 4);

-- Live updates on the Marketing tab when a sync finishes.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.social_accounts;
  end if;
end $$;
