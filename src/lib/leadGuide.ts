// Lead Generation → Leads → Guide: what each status means and what each KPI counts. Page: src/components/leads/Guide.tsx.
import type { LeadStatus } from './leads';

/** What a status means, and what to do next. */
export const STATUS_HELP: Record<LeadStatus, [means: string, next: string]> = {
  New: ['Added, not contacted yet.', 'Contact them, or add them to a campaign.'],
  'Contacted - LinkedIn': ['You sent a LinkedIn message and are waiting for an answer.', 'Follow up on the date that’s set.'],
  'Contacted - Email': ['You sent an email and are waiting for an answer.', 'Follow up on the date that’s set.'],
  'Follow-up Needed': ['It’s your turn to write. “Not now” also sets this, a month ahead.', 'Contact them on the follow-up date.'],
  Replied: ['They answered.', 'Reply within a day and find out what they need.'],
  Qualified: ['They replied and have a real need for a VA.', 'Offer a discovery call.'],
  Booked: ['A call is booked. Their follow-up dates no longer count.', 'After the call, set Closed or Not Interested.'],
  Closed: ['They became a client.', 'Nothing more to do here.'],
  'Not Interested': ['They said no.', 'If they asked you to stop, also press “Do not contact”.'],
};

/** `counts`: what goes into the number, in the words of supabase/migrations/0015_lead_kpis.sql, which does the counting. `look` and `to`: where Leads or Campaigns shows it. */
export interface KpiHelp { counts: string; look: string; open: string; to: ['leads', { view?: 'follow-ups'; status?: LeadStatus; missing?: '1' }] | ['campaigns', { view: 'results' }] }
/** By a word in the KPI's name, because an admin can rename a KPI. */
const KPI_HELP: [RegExp, KpiHelp][] = [
  [/new leads/i, { counts: 'Leads you added, by hand or by import. An imported lead counts on the day it was first added.', look: 'The list shows the newest first, with the day each was added.', open: 'Open the list', to: ['leads', {}] }],
  [/contacted|next stage/i, { counts: 'People you emailed, messaged or called for the first time.', look: 'A lead’s page shows its first contact date. Results counts the people each campaign contacted.', open: 'Open Results', to: ['campaigns', { view: 'results' }] }],
  [/tracker/i, { counts: 'The share of all leads that have an email, company, niche and lead source.', look: '“No contact info” lists the leads with nothing to reach them by. Fix those first.', open: 'Open those leads', to: ['leads', { missing: '1' }] }],
  [/emails? sent/i, { counts: 'Every email you marked as sent or logged on a lead’s page: first emails and follow-ups.', look: 'Results shows the messages each campaign sent.', open: 'Open Results', to: ['campaigns', { view: 'results' }] }],
  [/reply rate/i, { counts: 'People who replied, divided by the people you contacted in the same period.', look: 'Results shows the replies of each campaign as a percentage.', open: 'Open Results', to: ['campaigns', { view: 'results' }] }],
  [/positive/i, { counts: 'People who replied, except those marked “Not now” or Not Interested.', look: 'Set Not Interested for a reply that says no, so it doesn’t count here.', open: 'Open replies', to: ['leads', { status: 'Replied' }] }],
  [/qualified/i, { counts: 'Leads you moved to Qualified: they replied and have a real need for a VA. One put back to an earlier status doesn’t count.', look: 'Leads with the status Qualified.', open: 'Open qualified leads', to: ['leads', { status: 'Qualified' }] }],
  [/booked/i, { counts: 'Leads you moved to Booked, when a discovery call is set.', look: 'Leads with the status Booked.', open: 'Open booked leads', to: ['leads', { status: 'Booked' }] }],
  [/conversion|client/i, { counts: 'Leads you moved to Closed, when they became clients.', look: 'Leads with the status Closed.', open: 'Open clients', to: ['leads', { status: 'Closed' }] }],
  [/follow-?ups?/i, { counts: 'Of the follow-ups that were due in the period, the share you sent on or before their date. Older overdue ones aren’t counted here.', look: 'Follow-ups lists what’s overdue. Keep that list close to empty.', open: 'Open Follow-ups', to: ['leads', { view: 'follow-ups' }] }],
  [/warm|24/i, { counts: 'The share of replies you answered within a day: with an email, message, call or meeting, or by moving the lead on from Replied.', look: 'A lead’s history shows when they replied and when you answered.', open: 'Open replies', to: ['leads', { status: 'Replied' }] }],
];
export const kpiHelp = (name: string): KpiHelp | undefined => KPI_HELP.find(([word]) => word.test(name))?.[1];

/** "20 leads a week", "80% a week", "1 call a month". */
export const targetText = (target: number, unit: string, period: 'daily' | 'weekly' | 'monthly') => {
  const n = Number.isInteger(target) ? String(target) : target.toFixed(1), what = unit === '%' ? '%' : unit ? ` ${target === 1 ? unit.replace(/s$/, '') : unit}` : '';
  return `${n}${what} ${{ daily: 'a day', weekly: 'a week', monthly: 'a month' }[period]}`;
};
