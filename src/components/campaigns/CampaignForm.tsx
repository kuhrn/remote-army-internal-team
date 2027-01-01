import { useState } from 'react';
import { BLANKS, CHANNELS, NURTURE_DAYS, PLAN_DAYS, type Campaign, type Channel, type Step } from '../../lib/campaigns';
import { useApp } from '../../lib/context';
import { Loaded } from '../hiring/common';
import { useLoad } from '../leads/common';
import { FormModal } from '../leads/dialogs';

export const BLANKS_TEXT = `The dashboard fills in ${BLANKS.map((b) => `{${b}}`).join(', ')}.`;

/** Name, pace and steps. A new campaign starts with the team's day 1, 3, 7 and 14 plan and the first four templates. */
export default function CampaignForm({ c, nurture = !!c?.nurture, onClose, onSaved }: { c?: Campaign; nurture?: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const { backend, run } = useApp();
  const { data, error } = useLoad('templates', () => backend.messageTemplates());
  const start = { name: c?.name ?? (nurture ? 'Monthly nurture' : ''), perDay: String(c?.per_day ?? 12) };
  const [name, setName] = useState(start.name), [perDay, setPerDay] = useState(start.perDay), [edited, setSteps] = useState<Step[] | null>(null);
  const [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const started = !!c && c.state !== 'draft', fixed = started && !nurture, most = nurture ? 24 : 10;
  const changed = name !== start.name || perDay !== start.perDay || !!edited;
  return (
    <FormModal title={nurture ? (c ? 'Edit nurture' : 'Set up nurture') : c ? 'Edit campaign' : 'New campaign'} changed={changed} onClose={onClose}>{(close) => (
      <Loaded data={data} error={error}>{(all) => {
        // The templates whose name starts with "Nurture" are the starting emails of nurture; the others are for campaigns.
        const own = all.filter((t) => /^nurture/i.test(t.name) === nurture), templates = [...own, ...all.filter((t) => !own.includes(t))];
        const steps = edited ?? c?.steps ?? (nurture ? (own.length ? own.slice(0, most) : [null]) : PLAN_DAYS.map((_, i) => own[i])).map((t, i) => ({ day: nurture ? 1 + NURTURE_DAYS * i : PLAN_DAYS[i], channel: 'email' as Channel, subject: t?.subject ?? '', body: t?.body ?? '' }));
        const change = (at: number, x: Partial<Step>) => setSteps(steps.map((s, i) => (i === at ? { ...s, ...x } : s)));
        const save = async () => {
          setBusy(true); setWhy(''); let id = '';
          const ok = await run(async () => { try { id = await backend.saveCampaign(c?.id ?? null, { name, per_day: Number(perDay), steps, nurture }); } catch (e) { setWhy((e as Error).message); throw e; } }, c ? 'Saved' : nurture ? 'Nurture is set up' : 'Campaign made. Now add leads');
          setBusy(false); if (ok) onSaved(id);
        };
        return (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="form-row">
              <label>Name<input required maxLength={120} value={name} placeholder="e.g. January: marketing agencies" onChange={(e) => setName(e.target.value)} /></label>
              <label>{nurture ? 'Emails a day, at most' : 'New leads a day'}<input type="number" required min={1} max={100} value={perDay} onChange={(e) => setPerDay(e.target.value)} /></label>
            </div>
            <p className="muted small">{nurture ? `One email a month for each lead. 12 a day reaches about 250 leads a month. ${started ? 'You can add emails at any time; leads who got all the others get the new one too.' : 'You can add more emails later.'}` : '12 a day is about 60 a week. Follow-ups come on top.'} {BLANKS_TEXT}{fixed && ' This campaign has started, so steps can be reworded but not added or removed.'}</p>
            {steps.map((s, i) => (
              <fieldset key={i} className="camp-step" aria-label={`${nurture ? 'Email' : 'Step'} ${i + 1}`}>
                <div className="form-row camp-step-top">
                  {nurture ? <strong>Month {i + 1}</strong> : <><label>Day<input type="number" required min={1} max={999} value={s.day || ''} disabled={i === 0} onChange={(e) => change(i, { day: Number(e.target.value) })} /></label>
                  <label>What<select value={s.channel} disabled={fixed} onChange={(e) => change(i, { channel: e.target.value as Channel })}>{(Object.keys(CHANNELS) as Channel[]).map((k) => <option key={k} value={k}>{CHANNELS[k].label}</option>)}</select></label></>}
                  <label>Start from a template<select value="" onChange={(e) => { const t = templates.find((x) => x.id === e.target.value); if (t) change(i, { subject: t.subject, body: t.body }); }}><option value="">Pick one…</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                </div>
                {s.channel === 'email' && <label>Subject<input required maxLength={200} value={s.subject} onChange={(e) => change(i, { subject: e.target.value })} /></label>}
                <label>{s.channel === 'call' ? 'What to say' : 'Message'}<textarea required rows={6} maxLength={3000} value={s.body} onChange={(e) => change(i, { body: e.target.value })} /></label>
                {!fixed && i > 0 && !(started && i < c.steps.length) && <button type="button" className="link small lead-from" onClick={() => setSteps(steps.filter((_, n) => n !== i))}>Remove {nurture ? 'email' : 'step'} {i + 1}</button>}
              </fieldset>
            ))}
            {!fixed && steps.length < most && <button type="button" className="btn btn-ghost btn-sm lead-from" onClick={() => setSteps([...steps, { day: steps[steps.length - 1].day + (nurture ? NURTURE_DAYS : 7), channel: 'email', subject: '', body: '' }])}>+ Add {nurture ? 'email' : 'step'}</button>}
            {why && <p className="error" role="alert">{why}</p>}
            <div className="row-end"><button type="button" className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : nurture ? 'Save nurture' : 'Save campaign'}</button></div>
          </form>
        );
      }}</Loaded>
    )}</FormModal>
  );
}
