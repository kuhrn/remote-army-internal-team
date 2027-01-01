-- Leads: a page left open can't undo a colleague's change, and the page can list everyone who still has leads.
-- Only replaces two functions of 0011_leads.sql; no data changes.

drop function public.lead_log(uuid, text, text, text, date);
-- Logs an activity and moves the lead on, together or not at all. p_seen_…: what the page showed. If the lead has
-- another status or follow-up by now, nothing is saved, so the person can look first.
create function public.lead_log(p_lead uuid, p_activity text, p_body text, p_status text, p_follow_up date, p_seen_status text, p_seen_follow_up date) returns void
language plpgsql set search_path = public as $$
declare now_ leads;
begin
  select * into now_ from leads where id = p_lead for update;
  if not found then raise exception 'This lead is no longer there.'; end if;
  if now_.status is distinct from p_seen_status or now_.next_follow_up is distinct from p_seen_follow_up then
    raise exception 'This lead has changed since you opened it. Check the new status and follow-up, then save again.';
  end if;
  insert into lead_events (lead_id, activity, body) values (p_lead, p_activity, p_body);
  update leads set status = p_status, next_follow_up = p_follow_up,
    first_contact = case when p_activity in ('email', 'linkedin', 'call', 'meeting') then coalesce(first_contact, today_manila()) else first_contact end
    where id = p_lead;
end $$;
revoke execute on function public.lead_log(uuid, text, text, text, date, text, date) from public, anon;
grant execute on function public.lead_log(uuid, text, text, text, date, text, date) to authenticated;

-- As before, plus 'owners': everyone who has leads, also people who have left.
create or replace function public.lead_counts() returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'statuses', coalesce((select jsonb_object_agg(status, n) from (select status, count(*) n from leads group by status) s), '{}'),
    'owners', (select coalesce(jsonb_agg(distinct owner), '[]') from leads where owner is not null),
    'missing', (select count(*) from leads where email is null and phone is null and links is null),
    'overdue', count(*) filter (where next_follow_up < today_manila()),
    'today', count(*) filter (where next_follow_up = today_manila()),
    'week', count(*) filter (where next_follow_up > today_manila() and next_follow_up <= today_manila() + 7))
  from leads where next_follow_up is not null and status not in ('Booked', 'Closed', 'Not Interested');
$$;
