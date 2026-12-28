import { useState } from 'react';
import type { Answer, ApplicantDetail, Done, Stage, StatusEmail, StatusPreview } from '../../lib/hiring';
import { useApp } from '../../lib/context';
import { fmtWhen } from '../../lib/time';
import { Badge, Empty, Modal, Section } from '../ui';
import { Loaded, StageBadge, link, said, saveFile, useHiring } from './common';

const DELIVERY = { sent: ['done', 'Sent'], pending: ['muted', 'Pending'], sending: ['progress', 'Sending'], failed: ['alert', 'Failed'] } as const;

/** One application: answers, files, notes, status changes with their emails. */
export default function Applicant({ reference }: { reference: string }) {
  const { backend, run } = useApp();
  const { data, error, reload } = useHiring<ApplicantDetail>(`applicants/${reference}`);
  const [status, setStatus] = useState('');
  const [preview, setPreview] = useState<StatusPreview | null>(null);
  const [retry, setRetry] = useState<StatusEmail | null>(null);
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<Done>) => { setBusy(true); const ok = await run(fn, said); setBusy(false); if (ok) reload(); return ok; };

  const review = async () => {
    setBusy(true);
    await run(async () => setPreview(await backend.hiring<StatusPreview>({ path: `applicants/${reference}/status`, query: { status } })));
    setBusy(false);
  };
  const file = (a: Answer) => a.file && (
    <button className="link" onClick={() => run(async () => saveFile(await backend.hiringFile({ path: `applicants/${reference}/files/${a.field}` }), a.file!.name))}>{a.file.name}</button>
  );

  return (
    <div className="stack-lg">
      <p><a href={link('applicants')}>‹ All applicants</a></p>
      <Loaded data={data} error={error}>{(d) => (
        <>
          <div className="row-between">
            <div className="page-head">
              <h1>{d.name}</h1>
              <p className="muted">{d.reference}{d.applied_at && ` · applied ${fmtWhen(d.applied_at)}`}</p>
            </div>
            <div className="chips">
              <StageBadge s={d.status} />
              {d.can.update && <button className="btn btn-ghost btn-sm" onClick={() => setOpen('edit')}>Edit</button>}
              {d.can.delete && <button className="btn btn-ghost btn-sm" onClick={() => setOpen('delete')}>Delete</button>}
            </div>
          </div>
          {d.can.update && (
            <Section title="Change status">
              <form className="form-row" onSubmit={(e) => { e.preventDefault(); review(); }}>
                <label>New status
                  <select value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">Choose a status</option>{d.statuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                  </select>
                </label>
                <button className="btn btn-primary" disabled={!status || busy}>Review message</button>
                <p className="muted small">You see the exact email first. Nothing is saved or sent until you confirm.</p>
              </form>
            </Section>
          )}
          <div className="dept-grid">
            <Section title="Application answers">
              <div className="stack">
                {d.answers.map((a) => (
                  <div key={a.field} className="report">
                    <h5>{a.label}</h5>
                    {a.type === 'file' ? <p>{file(a) ?? <span className="muted">Not provided</span>}{a.file && <span className="muted small"> · {Math.ceil(a.file.size / 1024)} KB</span>}</p>
                      : a.type === 'url' && a.value?.startsWith('https://') ? <p><a href={a.value} target="_blank" rel="noopener noreferrer">Open video in Google Drive</a></p>
                      : <p className="pre">{a.text || <span className="muted">Not provided</span>}</p>}
                  </div>
                ))}
              </div>
            </Section>
            <div className="stack-lg">
              <Section title="Summary">
                <div className="stack">
                  {([['Position', d.position], ['Weekly hours', d.hours], ['Expected rate', d.rate], ['WhatsApp', d.mobile], ['Heard about us', d.referral]] as const).map(([k, v]) => (
                    v || k !== 'Heard about us' ? <div key={k} className="row-between small"><span className="muted">{k}</span><strong>{v || '—'}</strong></div> : null
                  ))}
                  <a className="btn btn-ghost btn-sm" href={`mailto:${d.email}`}>{d.email}</a>
                </div>
              </Section>
              <Section title="Internal notes" action={<Badge kind="muted">Admins only</Badge>}>
                <div className="stack">
                  {d.can.update && (
                    <form className="stack" onSubmit={async (e) => { e.preventDefault(); if (await act(() => backend.hiring({ path: `applicants/${reference}/notes`, method: 'POST', data: { note } }))) setNote(''); }}>
                      <textarea aria-label="New note" rows={3} maxLength={1000} required placeholder="Add a note for the team…" value={note} onChange={(e) => setNote(e.target.value)} />
                      <button className="btn btn-ghost btn-sm" disabled={busy || !note.trim()}>Add note</button>
                    </form>
                  )}
                  {d.notes.length === 0 ? <Empty>No notes yet.</Empty> : d.notes.map((n) => <div key={n.id} className="report"><p className="pre">{n.note}</p><div className="muted small">{n.author} · {fmtWhen(n.created_at)}</div></div>)}
                </div>
              </Section>
              <Section title="Status emails">
                <div className="stack">
                  {d.changes.length === 0 ? <Empty>No status messages yet.</Empty> : d.changes.map((c) => (
                    <div key={c.id} className="report">
                      <div className="chips"><StageBadge s={c.status} /><Badge kind={DELIVERY[c.delivery][0]}>{DELIVERY[c.delivery][1]}</Badge></div>
                      <p>{c.recipient}</p>
                      <div className="muted small">{c.actor} · {fmtWhen(c.created_at)}{c.sent_at && ` · sent ${fmtWhen(c.sent_at)}`}</div>
                      <details><summary className="small muted">Read the message</summary><p><strong>{c.subject}</strong></p><p className="pre">{c.message}</p></details>
                      {c.can_retry && d.can.update && <button className="link small" onClick={() => setRetry(c)}>Review &amp; send again</button>}
                    </div>
                  ))}
                  <p className="muted small">Sent means the mail service accepted it; check spam if the applicant can’t find it.</p>
                </div>
              </Section>
              <Section title="Privacy & consent">
                <div className="stack small">
                  <div className="row-between"><span className="muted">Application processing</span><strong>{d.consent.privacy ? 'Yes' : 'No'}{d.consent.privacy_at && ` · ${fmtWhen(d.consent.privacy_at)}`}</strong></div>
                  <div className="row-between"><span className="muted">Marketing messages</span><strong>{d.consent.marketing ? 'Opted in' : 'Not opted in'}{d.consent.marketing_at && ` · ${fmtWhen(d.consent.marketing_at)}`}</strong></div>
                  <div className="row-between"><span className="muted">Notice version</span><strong>{d.consent.version ?? 'Not recorded'}</strong></div>
                </div>
              </Section>
            </div>
          </div>
          {preview && <ConfirmStatus name={d.name} p={preview} busy={busy} onClose={() => setPreview(null)} onConfirm={async (message) => {
            if (await act(() => backend.hiring({ path: `applicants/${reference}/status`, method: 'POST', data: { confirmation: preview.confirmation, confirm_send: true, message } }))) { setPreview(null); setStatus(''); }
          }} />}
          {retry && (
            <Modal title="Send this email again?" onClose={() => setRetry(null)}>
              <div className="stack">
                <EmailHead to={retry.recipient} subject={retry.subject} stage={retry.status} />
                <div className="report"><p className="pre">{retry.message}</p></div>
                <p className="muted small">If the last try reached the mail service before it failed, the applicant may get it twice.{!d.mail_ready && ' Outgoing email isn’t set up yet, so it stays pending.'}</p>
                <div className="row-end"><button className="btn btn-ghost" onClick={() => setRetry(null)}>Cancel</button>
                  <button className="btn btn-primary" disabled={busy} onClick={async () => { if (await act(() => backend.hiring({ path: `applicants/${reference}/emails/${retry.id}/retry`, method: 'POST', data: { confirm_send: true } }))) setRetry(null); }}>{busy ? 'Sending…' : 'Send again'}</button></div>
              </div>
            </Modal>
          )}
          {open === 'edit' && <Edit d={d} busy={busy} onClose={() => setOpen(null)} onSave={async (form) => { if (await act(() => backend.hiring(form))) setOpen(null); }} />}
          {open === 'delete' && (
            <Modal title="Delete this application?" onClose={() => setOpen(null)}>
              <div className="stack">
                <p><strong>{d.name}</strong> · {d.reference} · {d.email}</p>
                <p>This permanently deletes the application, its files and its notes. It can’t be undone.</p>
                <div className="row-end"><button className="btn btn-ghost" onClick={() => setOpen(null)}>Cancel</button>
                  <button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); const ok = await run(() => backend.hiring<Done>({ path: `applicants/${reference}`, method: 'DELETE' }), said); setBusy(false); if (ok) window.location.hash = link('applicants'); }}>Delete permanently</button></div>
              </div>
            </Modal>
          )}
        </>
      )}</Loaded>
    </div>
  );
}

const EmailHead = ({ to, subject, stage }: { to: string; subject: string; stage: Stage }) => (
  <div className="stack small">
    <div className="row-between"><span className="muted">New status</span><StageBadge s={stage} /></div>
    <div className="row-between"><span className="muted">To</span><strong>{to}</strong></div>
    <div className="row-between"><span className="muted">Subject</span><strong>{subject}</strong></div>
  </div>
);

function ConfirmStatus({ name, p, busy, onClose, onConfirm }: { name: string; p: StatusPreview; busy: boolean; onClose: () => void; onConfirm: (message: string) => void }) {
  const [message, setMessage] = useState(p.message);
  const [sure, setSure] = useState(false);
  return (
    <Modal title={`Confirm status & email for ${name}`} wide onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onConfirm(message); }}>
        <EmailHead to={p.to} subject={p.subject} stage={p.status} />
        <div className="report"><h3 style={{ color: p.color }}>{p.heading}</h3>
          <textarea aria-label="Email message" rows={12} maxLength={10000} required value={message} onChange={(e) => setMessage(e.target.value)} />
          {p.footer && <p className="muted small pre">{p.footer}</p>}
        </div>
        <p className="muted small">You can edit this message. Changes apply to this email only; the template stays the same.{' '}
          {message !== p.message && <button type="button" className="link small" onClick={() => setMessage(p.message)}>Reset to template</button>}</p>
        {!p.mail_ready && <p className="error" role="status">Outgoing email isn’t set up yet. Confirming saves the status and keeps this message pending. <a href={link('email')}>Open Email settings</a></p>}
        <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} required /> I confirm this status update and email to the applicant.</label>
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!sure || busy || !message.trim()}>{busy ? 'Sending…' : p.mail_ready ? 'Confirm & send email' : 'Confirm status'}</button></div>
      </form>
    </Modal>
  );
}

function Edit({ d, busy, onClose, onSave }: { d: ApplicantDetail; busy: boolean; onClose: () => void; onSave: (f: FormData) => void }) {
  const [big, setBig] = useState('');
  return (
    <Modal title={`Edit ${d.name}`} wide onClose={onClose}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        for (const a of d.answers) if (a.type === 'file' && !(f.get(a.field) as File | null)?.size) f.delete(a.field); // keep the current file
        f.set('_path', `applicants/${d.reference}`); f.set('_method', 'PUT');
        onSave(f);
      }}>
        {d.answers.map((a) => {
          const common = { name: a.field, required: a.required, maxLength: a.max ?? undefined, defaultValue: a.value ?? '' };
          return (
            <label key={a.field}>{a.label}{a.required && ' *'}
              {a.type === 'file' ? (
                <><input type="file" name={a.field} accept={a.accept || undefined} onChange={(e) => { const x = e.target.files?.[0]; setBig(x && x.size > 10 * 1024 * 1024 ? `${x.name} is larger than 10 MB.` : ''); }} />
                  <span className="muted small">{a.file ? `Current: ${a.file.name}. Choose a file only to replace it.` : 'Nothing uploaded.'} 10 MB at most.</span></>
              ) : a.options ? <select name={a.field} defaultValue={a.value ?? ''}><option value="">Not provided</option>{a.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
                : a.type === 'textarea' ? <textarea rows={3} {...common} />
                : <input type={a.type === 'url' ? 'text' : a.type} {...common} />}
            </label>
          );
        })}
        {big && <p className="error" role="alert">{big}</p>}
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !!big}>{busy ? 'Saving…' : 'Save changes'}</button></div>
      </form>
    </Modal>
  );
}
