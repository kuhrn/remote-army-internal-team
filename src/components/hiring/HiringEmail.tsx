import { useEffect, useState } from 'react';
import type { Done, EmailSettings } from '../../lib/hiring';
import { useApp } from '../../lib/context';
import { Section } from '../ui';
import { Loaded, Page, said, useHiring } from './common';

/** Applications → Email settings: the account that sends applicants their status emails. */
export default function HiringEmail() {
  const { data, error, reload } = useHiring<EmailSettings>('email');
  return (
    <Page title="Email settings" text="The account that sends status emails to applicants.">
      <Loaded data={data} error={error}>{(d) => <Form key={JSON.stringify(d)} d={d} onSaved={reload} />}</Loaded>
    </Page>
  );
}

function Form({ d, onSaved }: { d: EmailSettings; onSaved: () => void }) {
  const { backend, run, store } = useApp();
  const [v, setV] = useState({ ...d, password: '' });
  const [to, setTo] = useState(store.me.email);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<Done | null>(null);
  useEffect(() => setTest(null), [v]);
  const set = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const { has_password: _, ...data } = v;
    if (await run(() => backend.hiring<Done>({ path: 'email', method: 'PUT', data }), said)) onSaved();
    setBusy(false);
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { setTest(await backend.hiring<Done>({ path: 'email/test', method: 'POST', data: { recipient: to } })); } catch (x) { setTest({ ok: false, message: (x as Error).message }); }
    setBusy(false);
  };
  return (
    <div className="dept-grid">
      <Section title="Sending account">
        <form className="stack" onSubmit={save} autoComplete="off">
          <div className="form-row">
            <label>SMTP host *<input required maxLength={253} placeholder="smtp.gmail.com" value={v.host} onChange={(e) => set({ host: e.target.value })} /></label>
            <label>Port *<input type="number" required min={1} max={65535} value={v.port} onChange={(e) => set({ port: Number(e.target.value) })} /></label>
            <label>Encryption<select value={v.encryption} onChange={(e) => set({ encryption: e.target.value as EmailSettings['encryption'] })}><option value="tls">STARTTLS (usually 587)</option><option value="ssl">TLS / SSL (usually 465)</option><option value="none">None (local mail only)</option></select></label>
          </div>
          <div className="form-row">
            <label>Username<input maxLength={255} autoComplete="off" value={v.username} onChange={(e) => set({ username: e.target.value })} /></label>
            <label>Password or app password<input type="password" maxLength={4096} autoComplete="new-password" placeholder={d.has_password ? 'Saved. Leave blank to keep it' : ''} value={v.password} onChange={(e) => set({ password: e.target.value })} /></label>
          </div>
          <div className="form-row">
            <label>Sender email *<input type="email" required maxLength={160} value={v.from_address} onChange={(e) => set({ from_address: e.target.value })} /></label>
            <label>Sender name *<input required maxLength={120} value={v.from_name} onChange={(e) => set({ from_name: e.target.value })} /></label>
            <label>Reply-to (optional)<input type="email" maxLength={160} value={v.reply_to} onChange={(e) => set({ reply_to: e.target.value })} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={v.enabled} onChange={(e) => set({ enabled: e.target.checked })} /> Send emails to applicants when a status is confirmed</label>
          <p className="muted small">The password is stored encrypted and never shown again.</p>
          <div className="row-end"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save email settings'}</button></div>
        </form>
      </Section>
      <Section title="Send a test">
        <form className="stack" onSubmit={send}>
          <label>Send to<input type="email" required maxLength={160} value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button className="btn btn-ghost" disabled={busy || !d.enabled}>Send test email</button>
          <p className="muted small">{d.enabled ? 'Uses the saved settings.' : 'Save and switch on sending first.'}</p>
          {test && <p className={test.ok ? 'small' : 'error'} role="status">{test.message}</p>}
        </form>
      </Section>
    </div>
  );
}
