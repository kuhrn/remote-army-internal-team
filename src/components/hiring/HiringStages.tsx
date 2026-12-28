import { useRef, useState } from 'react';
import { fillSample, type Done, type StageList, type StageSettings } from '../../lib/hiring';
import { useApp } from '../../lib/context';
import { Badge, Modal } from '../ui';
import { Loaded, Page, StageBadge, link, said, useHiring } from './common';

const NEW: Omit<StageSettings, 'id' | 'key' | 'count' | 'version'> = {
  label: '', tone: 'olive', enabled: true, is_default: false, sort_order: 70, email_heading: 'Remote Army PH', email_footer: '', subject_template: '{{company}} — {{status}} ({{reference}})',
  message_template: 'Hello {{applicant_name}},\n\nYour application status is now {{status}}.\n\nApplication reference: {{reference}}\n\nIf you have questions, reply to this email.\n\nRemote Army PH Hiring Team',
};

/** Applications → Stages & emails: the steps an application goes through, and the email each one sends. */
export default function HiringStages() {
  const { data, error, reload } = useHiring<StageList>('stages');
  const [open, setOpen] = useState<StageSettings | 'new' | null>(null);
  return (
    <Page title="Stages & emails" text="The steps an application goes through, and the email each one sends once a reviewer confirms it.">
      <section className="card glass" aria-label="Stages">
        <div className="card-head">
          <p className="muted small">New applications start at the starting stage. Switching a stage off hides it from the list but keeps its applicants.</p>
          {data?.can.manage && <button className="btn btn-primary btn-sm nowrap" onClick={() => setOpen('new')}>+ Add stage</button>}
        </div>
        <Loaded data={data} error={error}>{(d) => (
          <div className="table-wrap">
            <table className="table academy-table enrollee-table">
              <thead><tr>{['Stage', 'Order', 'Available', 'Applicants', 'Email subject'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>
                {d.stages.map((s) => (
                  <tr key={s.id} tabIndex={0} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) setOpen(s); }} onKeyDown={(e) => { if (e.target === e.currentTarget && e.key === 'Enter') setOpen(s); }}>
                    <td className="nowrap"><StageBadge s={s} /> {s.is_default && <Badge kind="muted">Starting stage</Badge>}</td>
                    <td>{s.sort_order}</td><td>{s.enabled ? 'On' : 'Off'}</td>
                    <td><a href={link('applicants', { status: s.key })}>{s.count}</a></td><td>{s.subject_template}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}</Loaded>
      </section>
      {open && data && <Editor list={data} stage={open === 'new' ? null : data.stages.find((s) => s.id === open.id) ?? open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
    </Page>
  );
}

function Editor({ list, stage, onClose, onSaved }: { list: StageList; stage: StageSettings | null; onClose: () => void; onSaved: () => void }) {
  const { backend, run, store } = useApp();
  const [v, setV] = useState(stage ?? NEW);
  const [busy, setBusy] = useState(false);
  const [to, setTo] = useState(store.me.email);
  const [test, setTest] = useState<Done | null>(null);
  const last = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const manage = list.can.manage;
  const dirty = !stage || JSON.stringify(v) !== JSON.stringify(stage);
  const set = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const text = (k: 'email_heading' | 'subject_template' | 'message_template' | 'email_footer') => ({
    name: k, value: v[k] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set({ [k]: e.target.value }), onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { last.current = e.target; },
  });
  const insert = (token: string) => {
    const el = last.current; const k = (el?.name || 'message_template') as 'message_template'; const cur = v[k] ?? '';
    const at = el?.selectionStart ?? cur.length, end = el?.selectionEnd ?? at;
    set({ [k]: `${cur.slice(0, at)}{{${token}}}${cur.slice(end)}` });
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const words = { tone: v.tone, email_heading: v.email_heading, email_footer: v.email_footer ?? '', subject_template: v.subject_template, message_template: v.message_template };
    const data = { ...words, ...(manage ? { label: v.label, sort_order: v.sort_order, enabled: v.enabled, is_default: v.is_default } : {}), ...(stage ? { version: stage.version } : {}) };
    const ok = await run(() => backend.hiring<Done>({ path: stage ? `stages/${stage.id}` : 'stages', method: stage ? 'PUT' : 'POST', data }), said);
    setBusy(false); if (ok) onSaved();
  };
  const sendTest = async () => {
    setBusy(true); setTest(null);
    try { setTest(await backend.hiring<Done>({ path: `stages/${stage!.id}/test`, method: 'POST', data: { recipient: to, version: stage!.version } })); } catch (e) { setTest({ ok: false, message: (e as Error).message }); }
    setBusy(false);
  };
  const s = (t: string | null) => fillSample(t ?? '', v.label);
  const color = list.tones.find((t) => t.key === v.tone)?.color;

  return (
    <Modal title={stage ? `Edit ${stage.label}` : 'Add a stage'} wide onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="form-row">
          {manage && <label>Stage name *<input required maxLength={80} value={v.label} onChange={(e) => set({ label: e.target.value })} /></label>}
          <label>Email color<select value={v.tone} onChange={(e) => set({ tone: e.target.value })}>{list.tones.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
          {manage && <label>Order (lower comes first)<input type="number" min={0} max={9999} required value={v.sort_order} onChange={(e) => set({ sort_order: Number(e.target.value) })} /></label>}
        </div>
        {manage && <div className="chips">
          <label className="check"><input type="checkbox" checked={v.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> Reviewers can choose this stage</label>
          <label className="check"><input type="checkbox" checked={v.is_default} onChange={(e) => set({ is_default: e.target.checked })} /> New applications start here</label>
        </div>}
        <label>Email heading *<input required maxLength={120} {...text('email_heading')} /></label>
        <label>Subject *<input required maxLength={160} {...text('subject_template')} /></label>
        <label>Message *<textarea required rows={10} maxLength={10000} {...text('message_template')} /></label>
        <label>Footer (optional)<textarea rows={2} maxLength={1000} {...text('email_footer')} /></label>
        <div className="chips"><span className="muted small">Insert:</span>{list.tokens.map((t) => <button key={t} type="button" className="chip" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(t)}>{t.replace('_', ' ')}</button>)}</div>
        <p className="muted small">For a clickable link write [Link title](https://example.com). Saving never sends an email.</p>
        <details><summary className="small muted">Preview with a sample applicant</summary>
          <div className="report"><p className="muted small">Subject: {s(v.subject_template)}</p><h3 style={{ color }}>{s(v.email_heading)}</h3><p className="pre">{s(v.message_template)}</p>{v.email_footer && <p className="muted small pre">{s(v.email_footer)}</p>}</div>
        </details>
        {stage && <details><summary className="small muted">Send a test email</summary>
          <div className="stack">
            <div className="row-start"><input type="email" aria-label="Test recipient" maxLength={160} value={to} onChange={(e) => setTo(e.target.value)} /><button type="button" className="btn btn-ghost btn-sm" disabled={busy || dirty || !list.mail_ready || !to} onClick={sendTest}>Send test</button></div>
            <p className="muted small">{!list.mail_ready ? <>Outgoing email isn’t set up yet. <a href={link('email')}>Open Email settings</a></> : dirty ? 'Save your changes first; the test uses the saved message.' : 'The subject starts with [TEST].'}</p>
            {test && <p className={test.ok ? 'small' : 'error'} role="status">{test.message}</p>}
          </div>
        </details>}
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !dirty}>{busy ? 'Saving…' : stage ? 'Save stage' : 'Add stage'}</button></div>
      </form>
    </Modal>
  );
}
