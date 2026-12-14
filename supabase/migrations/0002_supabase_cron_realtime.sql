-- Supabase-only pieces (not available in the local test database).

-- Generate each day's recurring tasks at 05:00 Asia/Manila (21:00 UTC the day before).
create extension if not exists pg_cron;
select cron.schedule('generate-daily-tasks', '0 21 * * *', $$select public.generate_daily_tasks()$$);

-- Live updates in the dashboard when tasks change (still filtered by row-level security).
alter publication supabase_realtime add table public.tasks;
