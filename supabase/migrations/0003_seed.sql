-- Starter departments and editable example metrics. No targets are hard-coded in the app:
-- everything here can be changed or removed from the dashboard by the admin.

insert into public.departments (name, slug, sort_order) values
  ('Marketing', 'marketing', 1),
  ('Academy', 'academy-coaching', 2),
  ('Lead Generation', 'lead-generation', 3);  -- includes email outreach; headed by Mark

insert into public.metrics (department_id, name, unit, period, aggregation, higher_is_better, sort_order)
select d.id, m.name, m.unit, m.period, m.aggregation, m.hib, m.ord
from (values
  ('marketing', 'Content published', 'posts', 'weekly', 'sum', true, 1),
  ('marketing', 'Deadlines met on time', '%', 'weekly', 'average', true, 2),
  ('marketing', 'Response rate', '%', 'weekly', 'average', true, 3),
  ('marketing', 'Application / form touch-base done', 'touch-bases', 'weekly', 'sum', true, 4),
  ('marketing', 'Posts scheduled for next week', 'posts', 'weekly', 'latest', true, 5),
  ('academy-coaching', 'Slack response time', 'min', 'daily', 'average', false, 1),
  ('academy-coaching', 'Confirmed coaching sessions', 'sessions', 'weekly', 'sum', true, 2),
  ('academy-coaching', 'Members Notion tab up to date', '%', 'weekly', 'latest', true, 3),
  ('academy-coaching', 'New VA Academy members', 'members', 'weekly', 'sum', true, 4),
  ('lead-generation', 'New leads added', 'leads', 'weekly', 'sum', true, 1),
  ('lead-generation', 'Leads moved to next stage', 'leads', 'weekly', 'sum', true, 2),
  ('lead-generation', 'Lead tracker complete', '%', 'weekly', 'latest', true, 3),
  ('lead-generation', 'Emails sent', 'emails', 'weekly', 'sum', true, 4),
  ('lead-generation', 'Reply rate', '%', 'weekly', 'average', true, 5),
  ('lead-generation', 'Positive replies', 'replies', 'weekly', 'sum', true, 6),
  ('lead-generation', 'Calls booked', 'calls', 'weekly', 'sum', true, 7),
  ('lead-generation', 'Follow-ups sent on schedule', '%', 'weekly', 'average', true, 8)
) as m(slug, name, unit, period, aggregation, hib, ord)
join public.departments d on d.slug = m.slug;

-- The one confirmed target: Marketing publishes 3 pieces of content per week.
insert into public.targets (metric_id, period_start, target_value)
select id, date '2026-12-01', 3 from public.metrics where name = 'Content published';
