import { useState } from 'react';
import { BLANKS, CHANNELS, PLAN_DAYS, type Campaign, type Channel, type Step } from '../../lib/campaigns';
import { useApp } from '../../lib/context';
import { Modal } from '../ui';
import { Loaded } from '../hiring/common';
import { useLoad } from '../leads/common';

export const BLANKS_TEXT = `The dashboard fills in ${BLANKS.map((b) => `{${b}}`).join(', ')}.`;

/** Name, pace and steps. A new campaign starts with the team's day 1, 3, 7 and 14 plan and the first four templates. */
export default function CampaignForm({ c, onClose, onSaved }: { c?: Campaign; onClose: () => void; onSaved: (id: string) => void }) {
  const { backend, run } = useApp();
  const { data, error } = useLoad('templates', () => backend.messageTemplates());
  const [name, setName] = useState(c?.name ?? ''), [perDay, setPerDay] = useState(String(c?.per_day ?? 12)), [edited, setSteps] = useState<Step[] | null>(c?.steps ?? null);
  const [busy, setBusy] = useState(false), [why, setWhy] = useState('');
  const fixed = !!c && c.state !== 'draft';
  return (
    <Modal title={c ? 'Edit campaign' : 'New campaign'} onClose={onClose} wide>
      <Loaded data={data} error={error}>{(templates) => {
        const steps = edited ?? PLAN_DAYS.map((day, i) => ({ day, channel: 'email' as Channel, subject: templates[i]?.subject ?? '', body: templates[i]?.body ?? '' }));
        const change = (at: number, x: Partial<Step>) => setSteps(steps.map((s, i) => (i === at ? { ...s, ...x } : s)));
        const save = async () => {
          setBusy(true); setWhy(''); let id = '';
          const ok = await run(async () => { try { id = await backend.saveCampaign(c?.id ?? null, { name, per_day: Number(perDay), steps }); } catch (e) { setWhy((e as Error).message); throw e; } }, c ? 'Campaign saved' : 'Campaign made. Now add leads');
          setBusy(false); if (ok) onSaved(id);
        };
        return (
          <form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div className="form-row">
              <label>Name<input required maxLength={120} value={name} placeholder="e.g. January: marketing agencies" onChange={(e) => setName(e.target.value)} /></label>
              <label>New leads a day<input type="number" required min={1} max={100} value={perDay} onChange={(e) => setPerDay(e.target.value)} /></label>
            </div>
            <p className="muted small">12 a day is about 60 a week. Follow-ups come on top. {BLANKS_TEXT}{fixed && ' This campaign has started, so steps can be reworded but not added or removed.'}</p>
            {steps.map((s, i) => (
              <fieldset key={i} className="camp-step" aria-label={`Step ${i + 1}`}>
                <div className="form-row camp-step-top">
                  <label>Day<input type="number" required min={1} max={999} value={s.day || ''} disabled={i === 0} onChange={(e) => change(i, { day: Number(e.target.value) })} /></label>
                  <label>What<select value={s.channel} disabled={fixed} onChange={(e) => change(i, { channel: e.target.value as Channel })}>{(Object.keys(CHANNELS) as Channel[]).map((k) => <option key={k} value={k}>{CHANNELS[k].label}</option>)}</select></label>
                  <label>Start from a template<select value="" onChange={(e) => { const t = templates.find((x) => x.id === e.target.value); if (t) change(i, { subject: t.subject, body: t.body }); }}><option value="">Pick one…</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                </div>
                {s.channel === 'email' && <label>Subject<input required maxLength={200} value={s.subject} onChange={(e) => change(i, { subject: e.target.value })} /></label>}
                <label>{s.channel === 'call' ? 'What to say' : 'Message'}<textarea required rows={6} maxLength={3000} value={s.body} onChange={(e) => change(i, { body: e.target.value })} /></label>
                {!fixed && steps.length > 1 && i > 0 && <button type="button" className="link small lead-from" onClick={() => setSteps(steps.filter((_, n) => n !== i))}>Remove step {i + 1}</button>}
              </fieldset>
            ))}
            {!fixed && steps.length < 10 && <button type="button" className="btn btn-ghost btn-sm lead-from" onClick={() => setSteps([...steps, { day: steps[steps.length - 1].day + 7, channel: 'email', subject: '', body: '' }])}>+ Add step</button>}
            {why && <p className="error" role="alert">{why}</p>}
            <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save campaign'}</button></div>
          </form>
        );
      }}</Loaded>
    </Modal>
  );
}
