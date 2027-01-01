-- Timed jobs that call the server programs (times in UTC; Manila is UTC+8). Same name = replaced, so this is safe to rerun.
-- The 5:00 AM daily tasks job is in supabase/migrations/0002.
create extension if not exists pg_net with schema extensions;
select cron.schedule('calendar-sync', '*/15 * * * *', format($job$
  select net.http_post(url := 'http://functions:9000/calendar', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', %L),
    body := '{"action":"sync_all"}'::jsonb, timeout_milliseconds := 140000) $job$, :'cron_secret'));
select cron.schedule('social-sync', '0 22 * * *', format($job$
  select net.http_post(url := 'http://functions:9000/social', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', %L),
    body := '{"action":"sync_all"}'::jsonb, timeout_milliseconds := 140000) $job$, :'cron_secret'));
