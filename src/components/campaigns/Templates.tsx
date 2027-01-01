import { useState } from 'react';
import type { CampaignSettings, Template } from '../../lib/campaigns';
import { useApp } from '../../lib/context';
import { Empty } from '../ui';
import { Loaded } from '../hiring/common';
import { useLoad } from '../leads/common';
import { FormModal } from '../leads/dialogs';
import { BLANKS_TEXT } from './CampaignForm';

/** Ready-made messages to start a step from, and what goes under every email. */
export default function Templates() {
  const { backend } = useApp();
  const { data, error, reload } = useLoad('templates', () => Promise.all([backend.messageTemplates(), backend.campaignSettings()]));
  const [open, setOpen] = useState<Template | 'new' | null>(null);
  return (
    <Loaded data={data} error={error}>{([list, settings]) => (
      <div className="stack-lg">
        <div className="stack">
          <div className="row-between"><p className="muted small">{BLANKS_TEXT} Changing a template doesn’t change campaigns that already use it.</p><button className="btn btn-ghost btn-sm camp-nowrap" onClick={() => setOpen('new')}>+ Add template</button></div>
          {list.length === 0 && <Empty>No templates yet.</Empty>}
          {list.map((t) => (
            <div key={t.id} className="report camp-item">
              <div className="row-between"><div className="camp-who"><strong>{t.name}</strong>{t.subject && <span className="muted small"> · {t.subject}</span>}</div><button className="btn btn-ghost btn-xs" aria-label={`Edit ${t.name}`} onClick={() => setOpen(t)}>Edit</button></div>
              <details><summary className="small">Read the message</summary><p className="pre small camp-text">{t.body}</p></details>
            </div>
          ))}
        </div>
        <Settings s={settings} onSaved={reload} />
        {open && <TemplateForm t={open === 'new' ? undefined : open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
      </div>
    )}</Loaded>
  );
}

function Settings({ s, onSaved }: { s: CampaignSettings; onSaved: () => void }) {
  const { backend, run } = useApp();
  const [footer, setFooter] = useState(s.footer), [from, setFrom] = useState(s.send_from), [busy, setBusy] = useState(false);
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); if (await run(() => backend.saveCampaignSettings({ footer, send_from: from }), 'Saved')) onSaved(); setBusy(false); }}>
      <h3>Under every email</h3>
      <label>Footer<textarea rows={4} maxLength={1000} value={footer} placeholder="Your name, your business address, and how to opt out, for example: Reply “unsubscribe” and we won’t email you again." onChange={(e) => setFooter(e.target.value)} /></label>
      <label>Gmail account to send from<input type="email" maxLength={320} value={from} placeholder="Empty: the account you’re signed in to" onChange={(e) => setFrom(e.target.value)} /></label>
      <p className="muted small">Don’t use support@, because applicants rely on it and cold emails can get an address marked as spam.</p>
      <div className="row-end"><button className="btn btn-primary btn-sm" disabled={busy || (footer === s.footer && from === s.send_from)}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  );
}

function TemplateForm({ t, onClose, onSaved }: { t?: Template; onClose: () => void; onSaved: () => void }) {
  const { backend, run } = useApp();
  const [name, setName] = useState(t?.name ?? ''), [subject, setSubject] = useState(t?.subject ?? ''), [body, setBody] = useState(t?.body ?? ''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  const act = async (fn: () => Promise<unknown>, said: string) => { setBusy(true); const ok = await run(fn, said); setBusy(false); if (ok) onSaved(); };
  return (
    <FormModal title={t ? 'Edit template' : 'New template'} changed={name !== (t?.name ?? '') || subject !== (t?.subject ?? '') || body !== (t?.body ?? '')} onClose={onClose}>{(close) => (
      <form className="stack" onSubmit={(e) => { e.preventDefault(); act(() => backend.saveMessage(t?.id ?? null, { name, subject, body }), 'Template saved'); }}>
        <label>Name<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Subject<input maxLength={200} value={subject} placeholder="Only for emails" onChange={(e) => setSubject(e.target.value)} /></label>
        <label>Message<textarea required rows={10} maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} /></label>
        <p className="muted small">{BLANKS_TEXT}</p>
        <div className="row-between">
          {t ? (sure ? <button type="button" className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => act(() => backend.deleteMessage(t.id), 'Template deleted')}>Yes, delete it</button> : <button type="button" className="link small danger" onClick={() => setSure(true)}>Delete template</button>) : <span />}
          <div className="row-end"><button type="button" className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save template'}</button></div>
        </div>
      </form>
    )}</FormModal>
  );
}
