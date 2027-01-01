import { useState } from 'react';
import { leadKey, readLeadRows, readLeadsCsv, type LeadFile, type LeadImport } from '../../lib/leads';
import { useApp } from '../../lib/context';
import { Modal } from '../ui';

/** Import, from a CSV file (the usual way) or straight from Notion with a key: shows what's there first. Leads that are already here are skipped, never merged or changed. */
export default function ImportLeads({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { backend, run } = useApp();
  const [from, setFrom] = useState<'csv' | 'notion'>('csv');
  const [key, setKey] = useState(''); // kept only while this window is open
  const [file, setFile] = useState<(LeadFile & { fresh: LeadImport[] }) | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const read = async (get: () => Promise<LeadFile>) => {
    setFile(null); setError(''); setBusy('Reading…');
    try {
      const d = await get(), taken = new Set(await backend.leadKeysTaken([...new Set(d.rows.map(leadKey))]));
      setFile({ ...d, fresh: d.rows.filter((r) => !taken.has(leadKey(r))) });
    } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };
  const readCsv = (f?: File) => read(async () => {
    if (!f) throw new Error('Choose a CSV file.');
    if (f.size > 10 * 1024 * 1024) throw new Error('This file is over 10 MB. Split it into smaller files.');
    return readLeadsCsv(await f.text());
  });
  const readNotion = () => read(async () => readLeadRows(await backend.notionLeads(key, (n) => setBusy(`Read ${n.toLocaleString('en-US')} leads…`))));
  const save = async () => {
    const rows = file!.fresh; setBusy('Adding…');
    const ok = await run(() => backend.importLeads(rows, (n) => setBusy(`Added ${n} of ${rows.length}…`)), `${rows.length} ${rows.length === 1 ? 'lead' : 'leads'} added`);
    setBusy(''); if (ok) onDone(); else { setFile(null); setError('The import stopped before the end. Read it again: the leads already added are skipped.'); }
  };
  const here = file ? file.rows.length - file.fresh.length : 0;
  return (
    <Modal title="Import leads" wide onClose={() => { if (!busy) onClose(); }}>
      <div className="stack">
        <div className="seg lead-from" role="group" aria-label="Import from">{([['csv', 'CSV file'], ['notion', 'Notion key']] as const).map(([v, t]) => <button key={v} type="button" className={v === from ? 'on' : ''} aria-pressed={v === from} disabled={!!busy} onClick={() => { setFrom(v); setFile(null); setError(''); }}>{t}</button>)}</div>
        {from === 'csv' ? <>
          <p>Choose a CSV exported from the Notion lead tracker or from this page. You see what it holds before anything is saved.</p>
          <input type="file" accept=".csv,text/csv" aria-label="CSV file" disabled={!!busy} onChange={(e) => readCsv(e.target.files?.[0])} />
        </> : <>
          <p>Reads the Lead Generation Tracker straight from Notion. You see what it holds before anything is saved, and nothing in Notion changes.</p>
          <form className="form-row lead-key" onSubmit={(e) => { e.preventDefault(); readNotion(); }}>
            <label>Notion key<input type="password" autoComplete="off" spellCheck={false} required maxLength={210} placeholder="ntn_…" value={key} onChange={(e) => setKey(e.target.value)} /></label>
            <button className="btn btn-ghost" disabled={!!busy || !key.trim()}>Read from Notion</button>
          </form>
          <p className="muted small">The key is used for this import only and isn’t saved.</p>
          <details><summary className="small">How to get a key</summary><ol className="lead-problems small">
            <li>Open <a href="https://www.notion.so/profile/integrations" target="_blank" rel="noopener noreferrer">Notion integrations</a> and create an internal integration with <strong>Read content</strong> only.</li>
            <li>In Notion, open Lead Generation Tracker → <strong>⋯</strong> → <strong>Connections</strong>, and add that integration.</li>
            <li>Copy the integration’s secret and paste it above.</li>
          </ol></details>
        </>}
        {error && <p className="error" role="alert">{error}</p>}
        {file && (
          <div className="stack" aria-live="polite">
            <p><strong>{file.fresh.length} new {file.fresh.length === 1 ? 'lead' : 'leads'}</strong> to add{here > 0 && `, ${here} already here (skipped, nothing about them changes)`}.</p>
            {file.repeated > 0 && <p className="muted small">{file.repeated} {file.repeated === 1 ? 'row repeats' : 'rows repeat'} another one (same email, or same name and company). New ones are all added, so you can decide which to keep.</p>}
            {file.ignored.length > 0 && <p className="muted small">Columns not imported: {file.ignored.join(', ')}.</p>}
            {file.problems.length > 0 && <details><summary className="small">{file.problems.length} {file.problems.length === 1 ? 'thing' : 'things'} to check</summary><ul className="lead-problems small">{file.problems.slice(0, 200).map((p) => <li key={p}>{p}</li>)}{file.problems.length > 200 && <li>…and {file.problems.length - 200} more.</li>}</ul></details>}
          </div>
        )}
        <div className="row-end"><button className="btn btn-ghost" disabled={!!busy} onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!!busy || !file?.fresh.length} onClick={save}>{busy || (file ? `Add ${file.fresh.length} ${file.fresh.length === 1 ? 'lead' : 'leads'}` : 'Add leads')}</button></div>
      </div>
    </Modal>
  );
}
