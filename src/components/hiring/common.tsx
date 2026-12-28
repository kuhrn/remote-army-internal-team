import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Done, Stage } from '../../lib/hiring';
import { useApp } from '../../lib/context';
import { Badge } from '../ui';

const KIND = { green: 'done', red: 'alert', blue: 'olive', amber: 'progress', olive: 'olive', purple: 'olive', gray: 'muted' } as const;
/** A hiring stage in the dashboard's own badge styles. */
export const StageBadge = ({ s }: { s: Stage }) => <Badge kind={KIND[s.tone as keyof typeof KIND] ?? 'muted'}>{s.label}</Badge>;

/** Filters and the open applicant live in the link (#/applications/applicants?status=hired), so they can be shared and Back works. */
export const params = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '');
export const link = (page: string, q: Record<string, string | number> = {}) => {
  const p = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v !== '') p.set(k, String(v));
  return `#/applications${page ? `/${page}` : ''}${p.size ? `?${p}` : ''}`;
};

/** Reads one page of the hiring app, and again whenever `query` changes or reload() is called. */
export function useHiring<T>(path: string, query: Record<string, string | number> = {}) {
  const { backend } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [turn, setTurn] = useState(0);
  const key = JSON.stringify(query);
  useEffect(() => {
    let live = true; // an older, slower answer must not replace a newer one
    setLoading(true); setError('');
    backend.hiring<T>({ path, query: JSON.parse(key) }).then((d) => live && setData(d), (e) => live && setError((e as Error).message)).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [backend, path, key, turn]);
  return { data, error, loading, reload: useCallback(() => setTurn((n) => n + 1), []) };
}

/** The toast for an action: the hiring app's own words. */
export const said = (r: Done) => (r.ok && !r.attention ? r.message : { error: r.message });

export function Page({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return <div className="stack-lg"><div className="page-head"><h1>{title}</h1><p className="muted">{text}</p></div>{children}</div>;
}

/** The error, a loading placeholder, or the content once it's there. */
export function Loaded<T>({ data, error, children }: { data: T | null; error: string; children: (d: T) => ReactNode }) {
  return <>{error && <p className="error" role="alert">{error}</p>}{data ? children(data) : !error && <div className="skeleton academy-skeleton" aria-busy="true"><span /><span /><span /></div>}</>;
}

export function Pager({ page, pages, go }: { page: number; pages: number; go: (n: number) => void }) {
  if (pages < 2) return null;
  return (
    <div className="row-end">
      <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => go(page - 1)}>‹ Previous</button>
      <span className="muted small">Page {page} of {pages}</span>
      <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => go(page + 1)}>Next ›</button>
    </div>
  );
}

export async function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
