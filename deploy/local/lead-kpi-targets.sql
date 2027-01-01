-- Lead Generation targets proposed by Mark on 2 January 2027, for Kern to approve.
-- They come from the Notion lead tracker: about 40 new people contacted in a usual week, and 28 replies from 1,035 people contacted.
-- Safe to run again. Run it on a local trial with:  . deploy/lib.sh; pg < "$OLDPWD/deploy/local/lead-kpi-targets.sql"
-- Kern can set the same numbers by hand instead: Lead Generation → Edit KPIs & targets.

-- One card is renamed: "moved to next stage" was never counted the same way twice.
-- Under its new name the database counts it by itself (migration 0015).
update metrics set name = 'New people contacted', unit = 'people', auto = 'contacted'
  where name = 'Leads moved to next stage' and department_id = (select id from departments where slug = 'lead-generation');

-- Replies, qualified leads and calls are too few to judge by the week, so they are counted by the month.
update metrics set period = 'monthly'
  where name in ('Reply rate', 'Positive replies', 'Leads qualified', 'Calls booked') and department_id = (select id from departments where slug = 'lead-generation');

-- Conversions has no target yet: two clients in nine months is too few to set one.
insert into targets (metric_id, period_start, target_value)
  select m.id, date '2027-01-01', t.target
  from (values ('New leads added', 20), ('New people contacted', 40), ('Lead tracker complete', 80), ('Emails sent', 100), ('Follow-ups sent on schedule', 80),
    ('Warm replies handled within 24h', 100), ('Reply rate', 5), ('Positive replies', 4), ('Leads qualified', 2), ('Calls booked', 1)) t(name, target)
  join metrics m on m.name = t.name and m.department_id = (select id from departments where slug = 'lead-generation')
  where not exists (select 1 from targets x where x.metric_id = m.id);
