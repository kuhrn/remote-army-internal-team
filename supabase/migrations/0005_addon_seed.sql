-- Add-on seed: suggested staff KPIs and starter recurring tasks.
-- Adds each item only if nothing matching already exists. Targets are left empty for
-- Kern to set. Templates are added PAUSED and unassigned: assign an owner and tick
-- "Active" in the dashboard once the staff sign-ins exist.

-- KPIs ------------------------------------------------------------------------
insert into public.metrics (department_id, name, unit, period, aggregation, higher_is_better, sort_order)
select d.id, m.name, m.unit, m.period, m.aggregation, m.hib, 100 + m.ord
from (values
  -- Kai (Marketing)
  ('marketing', 'Drafts reviewed on time', '%', 'weekly', 'average', true, 1, '%drafts reviewed%'),
  ('marketing', 'Comment & DM response time', 'min', 'daily', 'average', false, 2, '%dm response%'),
  ('marketing', 'Weekly performance note sent', 'notes', 'weekly', 'sum', true, 3, '%performance note%'),
  -- Carol (Academy Coaching)
  ('academy-coaching', 'Sessions held', 'sessions', 'weekly', 'sum', true, 1, '%sessions held%'),
  ('academy-coaching', 'Active students', 'students', 'weekly', 'latest', true, 2, '%active students%'),
  ('academy-coaching', 'Student wins collected', 'wins', 'weekly', 'sum', true, 3, '%wins%'),
  ('academy-coaching', 'Students placed or ready to apply', 'students', 'monthly', 'sum', true, 4, '%placed%'),
  -- Mark (Lead Generation, including email outreach) — "Calls booked" already exists there
  ('lead-generation', 'Leads qualified', 'leads', 'weekly', 'sum', true, 1, '%qualified%'),
  ('lead-generation', 'Conversions', 'clients', 'monthly', 'sum', true, 2, '%conversion%'),
  ('lead-generation', 'Warm replies handled within 24h', '%', 'weekly', 'average', true, 3, '%within 24%')
) as m(slug, name, unit, period, aggregation, hib, ord, pattern)
join public.departments d on d.slug = m.slug
where not exists (select 1 from public.metrics x where x.department_id = d.id and x.name ilike m.pattern);

-- Starter recurring tasks (paused) ----------------------------------------------
insert into public.task_templates (department_id, title, recurrence, days_of_week, active, sort_order)
select d.id, t.title, t.recurrence, t.dow::smallint[], false, 100 + t.ord
from (values
  ('marketing', 'Review and polish today''s drafts', 'weekdays', '{}', 1, '%review%draft%'),
  ('marketing', 'Reply to new comments and DMs', 'weekdays', '{}', 2, '%comments and dms%'),
  ('marketing', 'Write a short note on what performed this week', 'specific_days', '{5}', 3, '%what performed%'),
  ('academy-coaching', 'Run or prepare today''s coaching or mock interview sessions', 'weekdays', '{}', 1, '%mock interview%'),
  ('academy-coaching', 'Complete student check-ins', 'weekdays', '{}', 2, '%check-in%'),
  ('academy-coaching', 'Record new student wins or testimonials, and flag anyone falling behind', 'weekdays', '{}', 3, '%student wins%'),
  ('lead-generation', 'Qualify new leads', 'weekdays', '{}', 1, '%qualify%'),
  ('lead-generation', 'Book discovery calls and update the lead list', 'weekdays', '{}', 2, '%discovery call%'),
  ('lead-generation', 'Handle warm replies from hello@ and support@ (within 24 hours)', 'weekdays', '{}', 3, '%warm repl%')
) as t(slug, title, recurrence, dow, ord, pattern)
join public.departments d on d.slug = t.slug
where not exists (select 1 from public.task_templates x where x.department_id = d.id and x.title ilike t.pattern);
