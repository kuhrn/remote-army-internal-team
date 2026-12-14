// Personal look settings: light/dark mode, a background picture and how see-through the glass is.
// Saved only in this browser (localStorage); nothing is uploaded.

import { setSoundPrefs } from './sounds';

export type Theme = 'light' | 'dark' | 'system';

export interface Appearance {
  theme: Theme;         // light, dark, or follow the computer's setting
  image: string | null; // downscaled JPEG data URL
  veil: number;         // 0..1 white wash over the picture (light mode), computed so text stays readable
  veilDark?: number;    // 0..1 black wash over the picture (dark mode)
  clarity: number;      // 0 = frosted … 1 = almost clear
  sounds: boolean;      // interface sounds on/off
  volume: number;       // 0..1
}

const KEY = 'ra-dashboard-appearance-v1';
export const DEFAULT_APPEARANCE: Appearance = { theme: 'light', image: null, veil: 0, veilDark: 0, clarity: 0.6, sounds: true, volume: 0.6 };

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_APPEARANCE, ...JSON.parse(raw) };
  } catch { /* fall back to default */ }
  return DEFAULT_APPEARANCE;
}

export function saveAppearance(a: Appearance) {
  try { localStorage.setItem(KEY, JSON.stringify(a)); }
  catch { throw new Error('That picture is too large to save in this browser. Try a smaller one.'); }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const darkQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
let current: Appearance | null = null;
// "Match my computer" follows the Mac/Windows setting live, e.g. when it switches to dark at night.
darkQuery?.addEventListener?.('change', () => { if (current?.theme === 'system') applyAppearance(current); });

export const resolveTheme = (t: Theme): 'light' | 'dark' => (t === 'system' ? (darkQuery?.matches ? 'dark' : 'light') : t);

/** Push the settings into CSS variables used by styles.css. */
export function applyAppearance(a: Appearance) {
  current = a;
  const root = document.documentElement;
  const r = root.style;
  const dark = resolveTheme(a.theme ?? 'light') === 'dark';
  root.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101114' : '#F4F5F7');
  const c = Math.min(1, Math.max(0, a.clarity));
  // Light glass is white; dark glass is a neutral charcoal that stays dark enough for light text.
  const rgb = dark ? '24, 25, 30' : '255, 255, 255';
  const glass = dark ? lerp(0.72, 0.22, c) : lerp(0.55, 0.06, c);
  r.setProperty('--glass', `rgba(${rgb}, ${glass.toFixed(3)})`);
  r.setProperty('--glass-strong', `rgba(${rgb}, ${Math.min(dark ? 0.85 : 0.75, glass + 0.16).toFixed(3)})`);
  r.setProperty('--glass-fill', dark ? `rgba(var(--hl), ${lerp(0.22, 0.12, c).toFixed(3)})` : `rgba(255, 255, 255, ${Math.max(0.08, glass * 0.85).toFixed(3)})`);
  r.setProperty('--ctl-bg', dark ? `rgba(8, 9, 12, ${lerp(0.55, 0.3, c).toFixed(3)})` : `rgba(255, 255, 255, ${lerp(0.6, 0.24, c).toFixed(3)})`);
  r.setProperty('--glass-blur', `blur(${Math.round(lerp(30, 14, c))}px) saturate(${Math.round(lerp(170, 200, c))}%)`);
  const veil = dark ? (a.veilDark ?? 0.6) : a.veil;
  r.setProperty('--wall-veil', a.image ? veil.toFixed(3) : '0');
  r.setProperty('--wall-image', a.image ? `url("${a.image}")` : 'none');
  document.documentElement.classList.toggle('has-wall', !!a.image);
  setSoundPrefs(a.sounds, a.volume);
}

// --- Picture handling -------------------------------------------------------

/** WCAG relative luminance of an sRGB colour (0–255 channels). */
function luminance(r: number, g: number, b: number) {
  const f = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/**
 * Smallest white wash (0..1) that keeps the darker parts of the picture light enough
 * for the dashboard's secondary text (#4E5038) to stay at WCAG AA contrast (4.5:1).
 */
function readableVeil(px: Uint8ClampedArray): number {
  const TARGET = 0.56; // background luminance needed: (0.078 + 0.05) * 4.5 - 0.05 ≈ 0.53, plus margin
  const samples: [number, number, number][] = [];
  for (let i = 0; i < px.length; i += 4) samples.push([px[i], px[i + 1], px[i + 2]]);
  const darkPercentile = (v: number) => {
    const lums = samples.map(([r, g, b]) => luminance(r + (255 - r) * v, g + (255 - g) * v, b + (255 - b) * v)).sort((a, b) => a - b);
    return lums[Math.floor(lums.length * 0.08)];
  };
  if (darkPercentile(0) >= TARGET) return 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (darkPercentile(mid) >= TARGET) hi = mid; else lo = mid; }
  return hi;
}

/**
 * Smallest black wash (0..1) that keeps the lighter parts of the picture dark enough for
 * dark mode's secondary text (#B7BA9F) to stay at WCAG AA contrast (4.5:1).
 */
function readableVeilDark(px: Uint8ClampedArray): number {
  const TARGET = 0.06; // background luminance allowed: (0.47 + 0.05) / 4.5 - 0.05 ≈ 0.066, minus margin
  const samples: [number, number, number][] = [];
  for (let i = 0; i < px.length; i += 4) samples.push([px[i], px[i + 1], px[i + 2]]);
  const lightPercentile = (v: number) => {
    const lums = samples.map(([r, g, b]) => luminance(r * (1 - v), g * (1 - v), b * (1 - v))).sort((a, b) => a - b);
    return lums[Math.floor(lums.length * 0.92)];
  };
  if (lightPercentile(0) <= TARGET) return 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; if (lightPercentile(mid) <= TARGET) hi = mid; else lo = mid; }
  return hi;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That file could not be opened as a picture.'));
    img.src = src;
  });
}

/** Downscale the chosen file and work out how much to lighten it. */
export async function preparePicture(file: File): Promise<{ image: string; veil: number; veilDark: number }> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose a picture file (JPG, PNG, HEIC exported as JPG, …).');
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const MAX = 2400;
    const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    let image = canvas.toDataURL('image/jpeg', 0.82);
    if (image.length > 3_500_000) image = canvas.toDataURL('image/jpeg', 0.6);

    // Sample a small, blurred copy — roughly what sits behind text after the glass blur.
    const s = document.createElement('canvas');
    s.width = 48; s.height = 30;
    const sctx = s.getContext('2d')!;
    sctx.filter = 'blur(2px)';
    sctx.drawImage(img, 0, 0, s.width, s.height);
    const px = sctx.getImageData(0, 0, s.width, s.height).data;
    return { image, veil: readableVeil(px), veilDark: readableVeilDark(px) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
