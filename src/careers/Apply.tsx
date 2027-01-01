import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_FILE, check, checkField, fullLink, groups, type Errors, type Field, type FormInfo, type Values } from './form';
import { useForm } from './Pages';

const DRAFT = 'ra-application-draft';
// Some browsers block storage. The form then works the same, only without keeping a draft.
const readDraft = (): Values => { try { return JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}'); } catch { return {}; } };
const saveDraft = (v: Values | null) => { try { if (v) sessionStorage.setItem(DRAFT, JSON.stringify(v)); else sessionStorage.removeItem(DRAFT); } catch { /* blocked */ } };

export default function Apply() {
  const { info, wait } = useForm();
  return (
    <div className="ca-wrap ca-page">
      <div className="ca-intro"><h1>Remote Army <span>Application Form</span></h1><p>Tell us about your experience and the work you’re looking for. Questions marked * are required.</p></div>
      {info ? <Form info={info} /> : wait}
    </div>
  );
}

function Form({ info }: { info: FormInfo }) {
  const parts = useMemo(() => groups(info.fields), [info]);
  const [v, setV] = useState<Values>(readDraft); // typed answers survive a refresh, in this tab only
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [consent, setConsent] = useState(false);
  const [news, setNews] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [listed, setListed] = useState<string[]>([]); // what the last try found; stays put while it's being fixed, so the page doesn't jump
  const [problem, setProblem] = useState('');
  const [tries, setTries] = useState(0); // failed tries: only these move the cursor to the summary, never typing
  const [sent, setSent] = useState<number | null>(null); // % uploaded while sending
  const trap = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => saveDraft(v), [v]);
  useEffect(() => { if (tries) summary.current?.focus(); }, [tries]);
  const fail = (found: Errors, message = '') => { setSent(null); setErrors(found); setListed(Object.keys(found)); setProblem(message); setTries((n) => n + 1); };

  const recheck = (f: Field, value?: string, file?: File) => setErrors((e) => {
    if (!(f.field in e) && !listed.includes(f.field)) return e; // only once it has been marked
    const m = checkField(f, value, file), next = { ...e }; if (m) next[f.field] = m; else delete next[f.field]; return next;
  });
  const set = (f: Field, x: string) => { setV((o) => ({ ...o, [f.field]: x })); recheck(f, x); };
  const pick = (f: Field, file?: File) => {
    setFiles((o) => ({ ...o, [f.field]: file }));
    const m = file ? checkField(f, '', file) : ''; // say straight away when a file is too big or the wrong kind
    setErrors((e) => { const n = { ...e }; if (m) n[f.field] = m; else delete n[f.field]; return n; });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const found = check(parts.flatMap((g) => g.fields), v, files, consent); // in page order
    if (Object.keys(found).length) { fail(found); return; }
    setListed([]); setProblem('');
    const body = new FormData();
    for (const f of info.fields) {
      if (f.type === 'file') { const x = files[f.field]; if (x) body.set(f.field, x); }
      else if (v[f.field]?.trim()) body.set(f.field, f.type === 'url' ? fullLink(v[f.field]) : v[f.field]);
    }
    body.set('privacy_consent', '1'); if (news) body.set('marketing_consent', '1');
    if (trap.current?.value) body.set('leave_empty', trap.current.value);
    const x = new XMLHttpRequest(); // fetch can't report upload progress, and files can be 30 MB
    const stop = (m: string) => fail({}, m);
    x.upload.onprogress = (p) => p.lengthComputable && setSent(Math.round((p.loaded / p.total) * 100));
    x.onerror = () => stop('Your application didn’t reach us. Check your internet connection and send it again. If that doesn’t help, choose your files again. Your answers are still here.');
    x.onload = () => {
      let r: { reference?: string; errors?: Record<string, string[]> } = {};
      try { r = JSON.parse(x.responseText); } catch { /* not JSON */ }
      if (x.status === 201 && r.reference) {
        saveDraft(null);
        window.location.replace(`/thank-you#${r.reference}`); return; // replace: Back must not reopen the sent form
      }
      if (x.status === 422 && r.errors) {
        const { form, ...rest } = r.errors;
        fail(Object.fromEntries(Object.entries(rest).map(([k, m]) => [k, m[0]])), form?.[0]); return;
      }
      stop(x.status === 413 ? 'Your files are too large together. Each one must be 10 MB or smaller.'
        : x.status === 429 ? 'That was several tries in a row. Wait a minute, then send it again. Your answers are still here.'
        : 'Something went wrong on our side. Please send it again in a few minutes. Your answers are still here.');
    };
    x.open('POST', '/form-api/apply'); setSent(0); x.send(body);
  };

  const answered = (f: Field) => (f.type === 'file' ? !!files[f.field] : !!v[f.field]?.trim());
  const labels = new Map(info.fields.map((f) => [f.field, f.label]));
  const left = listed.filter((k) => errors[k]).length;
  const slug = (t: string) => t.toLowerCase().replace(/[^a-z]+/g, '-');

  return (
    <div className="ca-form-grid">
      <form className="ca-form" onSubmit={submit} noValidate aria-busy={sent !== null}>
        <div ref={summary} tabIndex={-1} role="group" aria-label="What to fix" className={!listed.length && !problem ? 'ca-sr' : left || problem ? 'ca-errors' : 'ca-errors ca-fixed'}>
          {problem && <p>{problem}</p>}
          {listed.length > 0 && <><h2>{left === 0 ? 'All fixed. You can submit now.' : left === 1 ? 'One answer needs a look' : `${left} answers need a look`}</h2>
            <ul>{listed.map((k) => <li key={k}><a href={`#q-${k}`} onClick={(e) => { e.preventDefault(); const q = document.getElementById(`q-${k}`); q?.scrollIntoView({ block: 'center' }); q?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true }); }}>{labels.get(k) ?? 'Your consent'}</a>: {errors[k] ?? 'Fixed.'}</li>)}</ul></>}
        </div>
        {parts.map((g) => (
          <section key={g.title} id={slug(g.title)} className="ca-sec" aria-labelledby={`h-${slug(g.title)}`}>
            <h2 id={`h-${slug(g.title)}`}>{g.title}</h2>
            {g.fields.map((f) => <Question key={f.field} f={f} value={v[f.field] ?? ''} file={files[f.field]} error={errors[f.field]} set={(x) => set(f, x)} pick={(x) => pick(f, x)} />)}
          </section>
        ))}
        <section id="consent" className="ca-sec" aria-labelledby="h-consent">
          <h2 id="h-consent">Privacy and consent</h2>
          <p>We use your answers and attachments to review your application and contact you about recruitment. <a className="ca-link" href="/privacy" target="_blank" rel="noreferrer">Read our Privacy Notice</a> (opens in a new tab).</p>
          <div id="q-privacy_consent">
            <label className="ca-check"><input type="checkbox" checked={consent} aria-invalid={!!errors.privacy_consent} aria-describedby="e-privacy_consent" onChange={(e) => { setConsent(e.target.checked); setErrors(({ privacy_consent: _, ...rest }) => rest); }} /> <span>{info.privacy.required_consent_text} *</span></label>
            <p id="e-privacy_consent" className="ca-error">{errors.privacy_consent}</p>
          </div>
          <label className="ca-check"><input type="checkbox" checked={news} onChange={(e) => setNews(e.target.checked)} /> <span>I would also like to receive Remote Army PH news and opportunities. (Optional)</span></label>
          <div className="ca-trap" aria-hidden="true"><label>Leave this empty<input ref={trap} tabIndex={-1} autoComplete="off" /></label></div>
          <button className="ca-btn ca-olive ca-wide" disabled={sent !== null}>{sent === null ? 'Submit application' : sent < 100 ? `Sending… ${sent}%` : 'Almost done…'}</button>
          {sent !== null && <div className="ca-progress" role="progressbar" aria-label="Sending your application" aria-valuenow={sent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${sent}%` }} /></div>}
        </section>
      </form>
      <aside className="ca-side" aria-label="Your progress">
        <h2>Your application</h2>
        <ol>{parts.map((g) => { const need = g.fields.filter((f) => f.required), n = need.filter(answered).length; return <li key={g.title}><a href={`#${slug(g.title)}`}>{g.title}</a><span className={n === need.length ? 'ca-count ca-count-done' : 'ca-count'}>{n} of {need.length}</span></li>; })}
          <li><a href="#consent">Privacy and consent</a><span className={consent ? 'ca-count ca-count-done' : 'ca-count'}>{consent ? 1 : 0} of 1</span></li></ol>
        <p className="ca-muted ca-small">What you type is kept in this browser tab until you submit. Files need to be chosen again if you refresh.</p>
      </aside>
    </div>
  );
}

function Question({ f, value, file, error, set, pick }: { f: Field; value: string; file?: File; error?: string; set: (v: string) => void; pick: (f?: File) => void }) {
  const id = `i-${f.field}`, star = f.required ? ' *' : ' (optional)';
  const help = f.help && <p id={`p-${f.field}`} className="ca-muted">{f.help}{f.field === 'internet_speed' && <> You can test it at <a className="ca-link" href="https://www.speedtest.net" target="_blank" rel="noreferrer">speedtest.net</a>.</>}</p>;
  const about = { 'aria-invalid': !!error, 'aria-describedby': `${f.help ? `p-${f.field} ` : ''}e-${f.field}`, 'aria-required': f.required };
  const common = { id, name: f.field, value, maxLength: f.max ?? undefined, placeholder: f.placeholder ?? undefined, autoComplete: f.autocomplete ?? 'off', ...about };
  const err = <p id={`e-${f.field}`} className="ca-error">{error}</p>;
  if (f.type === 'radio') {
    return (
      <fieldset id={`q-${f.field}`} className="ca-q" aria-describedby={`e-${f.field}`}><legend>{f.label}{star}</legend>{help}
        <div className="ca-choices">{f.options?.map((o) => <label key={o.key} className="ca-check"><input type="radio" name={f.field} checked={value === o.key} onChange={() => set(o.key)} /> <span>{o.label}</span></label>)}</div>{err}
      </fieldset>
    );
  }
  return (
    <div id={`q-${f.field}`} className="ca-q">
      <label htmlFor={id}>{f.label}{star}</label>{help}
      {f.type === 'select' ? <select {...common} onChange={(e) => set(e.target.value)}><option value="">Choose one</option>{f.options?.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
        : f.type === 'textarea' ? <textarea {...common} rows={4} onChange={(e) => set(e.target.value)} />
        : f.type === 'file' ? <><input id={id} type="file" accept={f.accept || undefined} {...about} onChange={(e) => pick(e.target.files?.[0])} /><p className="ca-muted">{f.formats}, {MAX_FILE / 1024 / 1024} MB at most.</p>{file && <p className="ca-file">Chosen: {file.name}</p>}</>
        : <input {...common} type={f.type === 'url' ? 'text' : f.type} inputMode={f.type === 'url' ? 'url' : undefined} autoCapitalize={f.type === 'url' ? 'off' : undefined} onChange={(e) => set(e.target.value)} />}
      {err}
    </div>
  );
}
