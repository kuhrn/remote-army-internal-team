import { useState } from 'react';
import { leadKey, readLeadsCsv, type LeadFile, type LeadImport } from '../../lib/leads';
import { useApp } from '../../lib/context';
import { Modal } from '../ui';

/** Import: shows what a CSV holds first. Leads that are already here are skipped, never merged or changed. */
export default function ImportLeads({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { backend, run } = useApp();
  const [file, setFile] = useState<(LeadFile & { fresh: LeadImport[] }) | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const read = async (f?: File) => {
    setFile(null); setError(''); if (!f) return;
    if (f.size > 10 * 1024 * 1024) { setError('This file is over 10 MB. Split it into smaller files.'); return; }
    setBusy('Reading…');
    try {
      const d = readLeadsCsv(await f.text()), taken = new Set(await backend.leadKeysTaken([...new Set(d.rows.map(leadKey))]));
      setFile({ ...d, fresh: d.rows.filter((r) => !taken.has(leadKey(r))) });
    } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };
  const save = async () => {
    const rows = file!.fresh; setBusy('Adding…');
    const ok = await run(() => backend.importLeads(rows, (n) => setBusy(`Added ${n} of ${rows.length}…`)), `${rows.length} ${rows.length === 1 ? 'lead' : 'leads'} added`);
    setBusy(''); if (ok) onDone(); else { setFile(null); setError('The import stopped before the end. Choose the file again: the leads already added are skipped.'); }
  };
  const here = file ? file.rows.length - file.fresh.length : 0;
  return (
    <Modal title="Import leads" wide onClose={() => { if (!busy) onClose(); }}>
      <div className="stack">
        <p>Choose a CSV exported from the Notion lead tracker or from this page. You see what it holds before anything is saved.</p>
        <input type="file" accept=".csv,text/csv" aria-label="CSV file" disabled={!!busy} onChange={(e) => read(e.target.files?.[0])} />
        {error && <p className="error" role="alert">{error}</p>}
        {file && (
          <div className="stack" aria-live="polite">
            <p><strong>{file.fresh.length} new {file.fresh.length === 1 ? 'lead' : 'leads'}</strong> to add{here > 0 && `, ${here} already here (skipped, nothing about them changes)`}.</p>
            {file.repeated > 0 && <p className="muted small">{file.repeated} {file.repeated === 1 ? 'row repeats' : 'rows repeat'} another row in the file (same email, or same name and company). New ones are all added, so you can decide which to keep.</p>}
            {file.ignored.length > 0 && <p className="muted small">Columns not imported: {file.ignored.join(', ')}.</p>}
            {file.problems.length > 0 && <details><summary className="small">{file.problems.length} {file.problems.length === 1 ? 'thing' : 'things'} to check</summary><ul className="lead-problems small">{file.problems.slice(0, 200).map((p) => <li key={p}>{p}</li>)}{file.problems.length > 200 && <li>…and {file.problems.length - 200} more.</li>}</ul></details>}
          </div>
        )}
        <div className="row-end"><button className="btn btn-ghost" disabled={!!busy} onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!!busy || !file?.fresh.length} onClick={save}>{busy || (file ? `Add ${file.fresh.length} ${file.fresh.length === 1 ? 'lead' : 'leads'}` : 'Add leads')}</button></div>
      </div>
    </Modal>
  );
}
