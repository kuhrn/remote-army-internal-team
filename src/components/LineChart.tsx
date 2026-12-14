import { useMemo, useRef, useState } from 'react';
import type { Series } from '../lib/social';
import { fmtCount } from '../lib/social';
import { addDays, fmtDay } from '../lib/time';

/** Small dependency-free line chart: one line per platform, dates on x, hover to read values. */
export default function LineChart({ series, from, to, label }: { series: Series[]; from: string; to: string; label: string }) {
  const W = 640, H = 200, L = 44, R = 12, T = 10, B = 26;
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const days = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 864e5));
  const x = (d: string) => L + ((Date.parse(d) - Date.parse(from)) / 864e5 / days) * (W - L - R);

  const { lo, hi, ticks } = useMemo(() => {
    const ys = series.flatMap((s) => s.points.map((p) => p.y));
    let lo = Math.min(...ys), hi = Math.max(...ys);
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    // Follower totals sit far from zero, so the axis starts near the data; counts start at zero.
    if (lo > 0 && (hi - lo) / hi > 0.5) lo = 0;
    const pad = (hi - lo) * 0.1 || Math.max(1, hi * 0.1);
    lo = Math.max(0, lo - pad); hi = hi + pad;
    const step = niceStep((hi - lo) / 4);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const ticks: number[] = []; for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);
    return { lo, hi, ticks };
  }, [series]);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);

  const xTicks = useMemo(() => {
    const n = Math.min(6, days + 1); const out: string[] = [];
    for (let i = 0; i < n; i++) out.push(addDays(from, Math.round((i * days) / Math.max(1, n - 1))));
    return [...new Set(out)];
  }, [from, days]);
  const allDates = useMemo(() => [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort(), [series]);

  const onMove = (e: React.PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best: string | null = null, dist = Infinity;
    for (const d of allDates) { const dd = Math.abs(x(d) - px); if (dd < dist) { dist = dd; best = d; } }
    setHover(best);
  };
  const hoverVals = hover ? series.map((s) => ({ s, p: s.points.find((p) => p.x === hover) })).filter((v) => v.p) : [];

  return (
    <figure className="chart">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="chart-grid" />
            <text x={L - 6} y={y(t) + 3} className="chart-tick" textAnchor="end">{fmtCount(t)}</text>
          </g>
        ))}
        {xTicks.map((d) => <text key={d} x={x(d)} y={H - 8} className="chart-tick" textAnchor="middle">{fmtDay(d)}</text>)}
        {hover && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="chart-guide" />}
        {series.map((s) => (
          <g key={s.key} className={`chart-line c-${s.key}`}>
            <polyline points={s.points.map((p) => `${x(p.x)},${y(p.y)}`).join(' ')} fill="none" />
            {s.points.length <= 40 && s.points.map((p) => <circle key={p.x} cx={x(p.x)} cy={y(p.y)} r={p.x === hover ? 4 : 2.5} />)}
          </g>
        ))}
      </svg>
      <figcaption className="chart-legend">
        {hover ? (
          <><strong>{fmtDay(hover)}</strong>{hoverVals.map(({ s, p }) => <span key={s.key} className={`chart-key c-${s.key}`}><i />{s.label} {fmtCount(p!.y)}</span>)}</>
        ) : series.map((s) => <span key={s.key} className={`chart-key c-${s.key}`}><i />{s.label}</span>)}
      </figcaption>
    </figure>
  );
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
