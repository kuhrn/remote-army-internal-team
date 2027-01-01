import { useCallback, useEffect, useRef, useState } from 'react';
import { ANY_LEAD, LEAD_DONE, contactMissing, textParts, type Lead, type LeadQuery, type LeadStatus } from '../../lib/leads';
import { useApp } from '../../lib/context';
import { fmtDay, today } from '../../lib/time';
import { Badge } from '../ui';
import './leads.css';

export type View = '' | 'board' | 'follow-ups' | 'guide';
/** The view, filters, page and open lead live in the link, so they can be shared and Back works. `to`: the campaign leads are being picked for. */
export const leadLink = (q: Partial<LeadQuery> & { view?: View; page?: number; lead?: string; to?: string } = {}) => {
  const p = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v && !(k === 'page' && v === 1)) p.set(k, String(v));
  return `#/d/lead-generation/leads${p.size ? `?${p}` : ''}`;
};
export const readQuery = (p: URLSearchParams) => Object.fromEntries(Object.keys(ANY_LEAD).map((k) => [k, p.get(k) ?? ''])) as unknown as LeadQuery;
/** To the guide: the day's routine, the statuses and what each KPI counts. */
export const GuideLink = () => <a className="link" href={leadLink({ view: 'guide' })}>New here? Read the guide.</a>;
/** Where "All leads" goes back to: the list as it was left, at the lead that was opened. */
export const lastList = { link: leadLink(), lead: '' };
/** Back on the list: shows the lead that was opened again, once the list is there. */
export function useReturn(ready: boolean) {
  useEffect(() => {
    if (!ready || !lastList.lead) return;
    const at = document.querySelector<HTMLElement>(`[data-lead="${CSS.escape(lastList.lead)}"]`); lastList.lead = '';
    at?.scrollIntoView({ block: 'center', inline: 'center' }); at?.focus({ preventScroll: true });
  }, [ready]);
}

/** Loads again whenever `key` changes or reload() is called; an older, slower answer never replaces a newer one. */
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState(''), [turn, setTurn] = useState(0);
  const latest = useRef(load); latest.current = load;
  useEffect(() => {
    let live = true;
    setError('');
    latest.current().then((d) => live && setData(d), (e) => live && setError((e as Error).message));
    return () => { live = false; };
  }, [key, turn]);
  return { data, error, reload: useCallback(() => setTurn((n) => n + 1), []) };
}

const KIND: Record<LeadStatus, 'done' | 'alert' | 'progress' | 'muted' | 'olive'> = {
  New: 'muted', 'Contacted - LinkedIn': 'progress', 'Contacted - Email': 'progress', 'Follow-up Needed': 'alert', Replied: 'olive', Qualified: 'olive', Booked: 'done', Closed: 'muted', 'Not Interested': 'muted',
};
export const LeadBadge = ({ s }: { s: LeadStatus }) => <Badge kind={KIND[s]}>{s}</Badge>;
export const NoContact = ({ l }: { l: Lead }) => (contactMissing(l) ? <Badge kind="alert">No contact info</Badge> : null);
/** The follow-up date, marked when it's late and the lead is still open. */
export function FollowUp({ l }: { l: Lead }) {
  if (!l.next_follow_up) return <span className="muted">—</span>;
  const open = !LEAD_DONE.includes(l.status), day = fmtDay(l.next_follow_up);
  return open && l.next_follow_up < today() ? <Badge kind="alert">{day} · late</Badge> : open && l.next_follow_up === today() ? <Badge kind="progress">Today</Badge> : <>{day}</>;
}
/** Text with its web links clickable. */
export const Linked = ({ text }: { text: string }) => <>{textParts(text).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noopener noreferrer">{t}</a> : t))}</>;

/** Who a lead can be assigned to: the Lead Generation head and the admins. `also`: people to list even if they have left. */
export function useOwners(also: readonly (string | null | undefined)[] = []): { id: string; full_name: string }[] {
  const { store, headsOf } = useApp();
  const dept = store.departments.find((d) => d.slug === 'lead-generation');
  const heads = dept ? headsOf(dept.id) : [];
  const known = store.profiles.filter((p) => also.includes(p.id) || heads.some((h) => h.id === p.id) || (p.active && p.role === 'admin'));
  const hidden = [...new Set(also)].filter((id): id is string => !!id && !known.some((p) => p.id === id)); // someone this person can't see any more
  return [...known, ...hidden.map((id) => ({ id, full_name: 'Someone' }))].sort((a, b) => a.full_name.localeCompare(b.full_name));
}
export const Options = ({ list, now }: { list: readonly string[]; now?: string | null }) => <>{(now && !list.includes(now) ? [now, ...list] : list).map((x) => <option key={x}>{x}</option>)}</>;
