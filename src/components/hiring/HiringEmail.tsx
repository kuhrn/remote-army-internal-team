import { useEffect, useState } from 'react';
import type { Done, EmailSettings } from '../../lib/hiring';
import { useApp } from '../../lib/context';
import { Section } from '../ui';
import { Loaded, Page, said, useHiring } from './common';
import './settings.css';

/** Applications → Email settings: the account that sends applicants their status emails. */
export default function HiringEmail() {
  const { data, error, reload } = useHiring<EmailSettings>('email');
  return (
    <Page title="Email settings" text="Configure the sending account for applicant notifications and test delivery.">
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
          <div className="mail-fields">
            <label>SMTP host *<input required maxLength={253} placeholder="smtp.your-provider.com" value={v.host} onChange={(e) => set({ host: e.target.value })} /></label>
            <label>Port *<input type="number" required min={1} max={65535} value={v.port} onChange={(e) => set({ port: Number(e.target.value) })} /></label>
            <label>Encryption<select value={v.encryption} onChange={(e) => set({ encryption: e.target.value as EmailSettings['encryption'] })}><option value="tls">STARTTLS (usually port 587)</option><option value="ssl">TLS / SSL (usually port 465)</option><option value="none">None (local mail server only)</option></select></label>
            <label>SMTP username<input maxLength={255} autoComplete="off" value={v.username} onChange={(e) => set({ username: e.target.value })} /></label>
            <label>SMTP password / app password<input type="password" maxLength={4096} autoComplete="new-password" value={v.password} onChange={(e) => set({ password: e.target.value })} />
              <small>{d.has_password ? 'A password is saved. Leave blank to keep it.' : 'Enter the password provided by your email service.'} Stored encrypted; never shown in this form.</small></label>
            <label>Sender email *<input type="email" required maxLength={160} value={v.from_address} onChange={(e) => set({ from_address: e.target.value })} />
              <small>Use an address approved by your email provider.</small></label>
            <label>Sender name *<input required maxLength={120} value={v.from_name} onChange={(e) => set({ from_name: e.target.value })} /></label>
            <label>Reply-to email (optional)<input type="email" maxLength={160} value={v.reply_to} onChange={(e) => set({ reply_to: e.target.value })} /></label>
          </div>
          <label className="check mail-switch"><input type="checkbox" checked={v.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
            <span>Enable outgoing email<small>Confirmed status updates will send applicant messages using this SMTP account.</small></span></label>
          <div className="row-end"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save email settings'}</button></div>
        </form>
      </Section>
      <Section title="Test saved settings">
        <form className="stack" onSubmit={send}>
          <label>Test recipient<input type="email" required maxLength={160} value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button className="btn btn-ghost" disabled={busy || !d.enabled}>Send test email</button>
          <p className="muted small">{d.enabled ? 'Save your configuration first. This sends one test email using the saved settings.' : 'Save your configuration with outgoing email enabled first.'}</p>
          {test && <p className={test.ok ? 'small' : 'error'} role="status">{test.message}</p>}
        </form>
      </Section>
    </div>
  );
}
