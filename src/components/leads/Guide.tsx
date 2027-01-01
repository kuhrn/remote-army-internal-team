import { useEffect } from 'react';
import { LEAD_ACTIVITIES, LEAD_STATUSES } from '../../lib/leads';
import { STATUS_HELP, kpiHelp, targetText } from '../../lib/leadGuide';
import { CHANNELS } from '../../lib/campaigns';
import { kpi } from '../../lib/stats';
import { useApp } from '../../lib/context';
import { Badge, Section } from '../ui';
import { campaignLink, count } from '../campaigns/common';
import { LeadBadge, lastList, leadLink, useLoad } from './common';

const logs = new Intl.ListFormat('en', { type: 'disjunction' }).format(Object.values(LEAD_ACTIVITIES).map((a) => a.label));

/** Lead Generation → Leads → Guide: the day's routine, the statuses, and what each KPI counts. It only reads; the KPI cards stay on the department page.
 *  A KPI with `auto` set is counted by the database (migration 0015); the others are still typed in or come from a linked task. */
export default function Guide() {
  const { backend, store, isAdmin } = useApp();
  const c = useLoad('counts', () => backend.leadCounts()).data, waiting = useLoad('today', () => backend.campaignToday()).data?.length;
  const dept = store.departments.find((d) => d.slug === 'lead-generation');
  const kpis = store.metrics.filter((m) => m.department_id === dept?.id && m.active).sort((a, b) => a.sort_order - b.sort_order).map((m) => kpi(store, m));
  const byHand = kpis.filter((k) => !k.metric.auto).map((k) => k.metric.name), someAuto = byHand.length < kpis.length;
  const handList = new Intl.ListFormat('en').format(byHand);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const steps: { title: string; text: string; now?: string | false | null; href?: string; open?: string }[] = [
    { title: 'Start with Follow-ups', text: 'Overdue comes first, then Today. Contact each person, then log it on their page.',
      now: c && `${count(c.overdue, 'follow-up')} overdue · ${c.today} due today`, href: leadLink({ view: 'follow-ups' }), open: 'Open Follow-ups' },
    { title: 'Send today’s campaign messages', text: `Campaigns lists who to contact today and writes the message. Open it, send it yourself, then press “${CHANNELS.email.done}”. Nothing goes out by itself.`,
      now: waiting != null && `${count(waiting, 'message')} waiting today`, href: campaignLink(), open: 'Open Campaigns' },
    { title: 'Log every contact', text: `On a lead’s page, under “Log what happened”, pick ${logs}. The status and the next follow-up date are filled in for you; change them if you need to.` },
    { title: 'Answer replies within a day', text: 'Press “They replied”, so their follow-ups stop. Then set the status: Qualified when they have a real need, Booked when a call is set, Closed when they become a client. “Not now” brings them back in a month.',
      now: c && `${count(c.statuses.Replied ?? 0, 'lead')} marked Replied`, href: leadLink({ status: 'Replied' }), open: 'Open replies' },
    { title: 'Add new leads, with their details', text: 'Use “+ Add lead” or Import. Fill in the email, company, niche and lead source. Then tick them in the list and press “Add to campaign…”.',
      now: c && `${count(c.statuses.New ?? 0, 'new lead')} not contacted yet · ${c.missing} with no contact info`, href: leadLink({ status: 'New' }), open: 'Open new leads' },
    !someAuto
      ? { title: 'On Friday, report your numbers', text: isAdmin ? 'Count the week with the KPI list below, then enter each number on its card with “Details · Enter”.' : 'Count the week with the KPI list below and send the numbers to Kern, who enters them on the KPI cards.',
        href: '#/d/lead-generation', open: 'Open the KPI cards' }
      : { title: 'On Friday, check your numbers', text: `The KPI cards count themselves from what you log here, so there’s nothing to add up. Compare each card with its target.${byHand.length ? ` Still by hand: ${handList}. ${isAdmin ? 'Enter those with “Details · Enter”.' : 'Send those to Kern.'}` : ''}`,
        href: '#/d/lead-generation', open: 'Open the KPI cards' },
  ];

  return (
    <div className="stack-lg">
      <p><a href={lastList.link}>‹ All leads</a></p>
      <div className="page-head"><h1>Lead Generation guide</h1><p className="muted">How to work through Leads and Campaigns each day, what each status means, and what each KPI counts.</p></div>
      <Section title="Your day, in this order">
        <ol className="list guide-list">
          {steps.map((s, i) => (
            <li key={s.title} className="list-row">
              <span className="guide-n" aria-hidden="true">{i + 1}</span>
              <div className="grow"><strong>{s.title}</strong><p className="small">{s.text}</p>{s.now && <p className="small muted">Right now: {s.now}</p>}</div>
              {s.href && <a className="btn btn-ghost btn-sm" href={s.href}>{s.open}</a>}
            </li>
          ))}
        </ol>
      </Section>
      <Section title="What each status means">
        <ul className="list guide-list">
          {LEAD_STATUSES.map((s) => (
            <li key={s} className="list-row">
              <div className="guide-key"><LeadBadge s={s} /></div>
              <p className="grow small">{STATUS_HELP[s][0]} <span className="muted">Next: {STATUS_HELP[s][1]}</span></p>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Targets & KPIs: what each one counts">
        {kpis.length === 0 ? <p className="muted small">No KPIs are set up for Lead Generation yet.</p> : (
          <ul className="list guide-list">
            {kpis.map(({ metric: m, target }) => {
              const h = kpiHelp(m.name);
              return (
                <li key={m.id} className="list-row">
                  <div className="guide-key"><strong>{m.name}</strong><div className="muted small">{target == null ? 'No target yet' : `Target: ${targetText(target, m.unit, m.period)}`}</div>
                    {someAuto && <Badge kind={m.auto ? 'olive' : 'muted'}>{m.auto ? 'Automatic' : 'By hand'}</Badge>}</div>
                  <p className="grow small">{h ? <>{h.counts} <span className="muted">{h.look}</span></> : <span className="muted">This KPI was added later. Ask Kern what it counts.</span>}</p>
                  {h && <a className="btn btn-ghost btn-sm" href={h.to[0] === 'leads' ? leadLink(h.to[1]) : campaignLink(h.to[1])}>{h.open}</a>}
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      <Section title="How a number reaches a KPI card">
        <div className="stack small">
          {someAuto ? <>
            <p>The KPI cards are on the Lead Generation page. The ones marked <strong>Automatic</strong> above count themselves from Leads and Campaigns. They update right after every change, and once more just after midnight.</p>
            <p><strong>Only what’s logged here counts.</strong> An email you sent but didn’t mark as sent, or a reply you didn’t log, isn’t in the number. Leads that were imported with an older status count from the day you change them here.</p>
            {byHand.length > 0 && <p>A card marked <strong>By hand</strong> gets its number in one of two ways:</p>}
          </> : <p>The KPI cards are on the Lead Generation page. Nothing on Leads or Campaigns fills them in by itself yet, so a number gets there in one of two ways:</p>}
          {(byHand.length > 0 || !someAuto) && <>
            <p><strong>A task linked to a KPI.</strong> When the task is ticked off, it adds a fixed amount or asks “how many?”. Only an admin can link a task to a KPI.</p>
            <p><strong>Typed in by an admin.</strong> “Details · Enter” on the card. Entering again for the same day replaces the earlier entry.</p>
          </>}
          <p className="muted">Weekly cards start again every Monday, monthly ones on the 1st.</p>
        </div>
      </Section>
    </div>
  );
}
