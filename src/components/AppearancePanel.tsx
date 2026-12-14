import { useRef, useState } from 'react';
import { DEFAULT_APPEARANCE, applyAppearance, loadAppearance, preparePicture, resolveTheme, saveAppearance, type Appearance, type Theme } from '../lib/appearance';
import { Modal } from './ui';
import { play } from '../lib/sounds';

export default function AppearancePanel({ onClose }: { onClose: () => void }) {
  const [a, setA] = useState<Appearance>(loadAppearance);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const update = (next: Appearance) => {
    setError('');
    applyAppearance(next);
    try { saveAppearance(next); setA(next); }
    catch (e) { setError((e as Error).message); applyAppearance(a); }
  };

  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true); setError('');
    try { update({ ...a, ...(await preparePicture(f)) }); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); if (file.current) file.current.value = ''; }
  }

  const pct = Math.round(a.clarity * 100);
  return (
    <Modal title="Appearance" onClose={onClose}>
      <div className="stack">
        <p className="muted small">Saved only in this browser, so each person can choose their own look. Nothing is uploaded.</p>

        <h4 className="sub">Mode</h4>
        <div className="seg" role="radiogroup" aria-label="Light or dark mode">
          {([['light', '☀︎ Light'], ['dark', '☾ Dark'], ['system', 'Match my computer']] as [Theme, string][]).map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={(a.theme ?? 'light') === v} className={(a.theme ?? 'light') === v ? 'on' : ''}
              onClick={() => update({ ...a, theme: v })}>{label}</button>
          ))}
        </div>
        {a.theme === 'system' && <p className="muted small">Your computer is set to {resolveTheme('system')} mode right now. The dashboard switches when it does.</p>}

        <h4 className="sub">Background picture</h4>
        <div className="wall-row">
          <div className="wall-thumb" style={a.image ? { backgroundImage: `url("${a.image}")` } : undefined} aria-hidden="true">
            {!a.image && <span>Default</span>}
          </div>
          <div className="stack grow">
            <div className="row-end wrap" style={{ justifyContent: 'flex-start' }}>
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => file.current?.click()}>
                {busy ? 'Preparing…' : a.image ? 'Choose another picture' : 'Choose a picture'}
              </button>
              {a.image && <button className="btn btn-ghost btn-sm" onClick={() => update({ ...a, image: null, veil: 0, veilDark: 0 })}>Use default</button>}
            </div>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
            <p className="muted small">
              Use the same picture as your desktop wallpaper to make the dashboard feel see-through. On a Mac, built-in wallpapers are in
              {' '}<code>/System/Library/Desktop Pictures</code>: in the file picker, press ⌘⇧G and paste that path.
            </p>
            {a.image && resolveTheme(a.theme ?? 'light') === 'light' && a.veil > 0.2 && (
              <p className="small">This picture is quite dark, so it’s lightened {Math.round(a.veil * 100)}% to keep text readable.</p>
            )}
            {a.image && resolveTheme(a.theme ?? 'light') === 'dark' && (a.veilDark ?? 0.6) > 0.3 && (
              <p className="small">This picture is quite bright, so it’s darkened {Math.round((a.veilDark ?? 0.6) * 100)}% to keep text readable in dark mode.</p>
            )}
          </div>
        </div>

        <h4 className="sub">Transparency</h4>
        <label className="slider-label">
          <span className="sr-only">Glass transparency</span>
          <span className="small muted">Frosted</span>
          <input type="range" min={0} max={100} step={1} value={pct}
            aria-valuetext={`${pct}% clear`}
            onChange={(e) => update({ ...a, clarity: Number(e.target.value) / 100 })} />
          <span className="small muted">Almost clear</span>
        </label>
        <p className="muted small">Text stays readable at every setting. If you can’t make something out, move the slider toward Frosted.</p>

        <h4 className="sub">Sounds</h4>
        <label className="check"><input type="checkbox" checked={a.sounds} onChange={(e) => update({ ...a, sounds: e.target.checked })} /> Play sounds on clicks and when tasks are ticked off</label>
        {a.sounds && (
          <div className="slider-label">
            <span className="small muted">Quiet</span>
            <input type="range" min={0} max={100} step={1} value={Math.round(a.volume * 100)} aria-label="Sound volume"
              onChange={(e) => update({ ...a, volume: Number(e.target.value) / 100 })}
              onPointerUp={() => play('tap')} onKeyUp={() => play('tap')} />
            <span className="small muted">Louder</span>
            <button type="button" className="btn btn-ghost btn-sm" data-sound="off" onClick={() => play('complete')}>Test</button>
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <div className="row-between">
          <button className="link small" onClick={() => update(DEFAULT_APPEARANCE)}>Reset to default</button>
          <button className="btn btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </Modal>
  );
}
