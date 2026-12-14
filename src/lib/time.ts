// All "days" are Asia/Manila calendar days, as YYYY-MM-DD strings.
export const TZ = 'Asia/Manila';

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-PH', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const shortDateFmt = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const longDateFmt = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });

export const manilaDay = (iso: string | Date) => dayFmt.format(typeof iso === 'string' ? new Date(iso) : iso);
export const today = () => manilaDay(new Date());

const toUtc = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);

export const addDays = (day: string, n: number) => { const d = toUtc(day); d.setUTCDate(d.getUTCDate() + n); return fromUtc(d); };
export const dayOfWeek = (day: string) => toUtc(day).getUTCDay();
export const weekStart = (day: string) => addDays(day, -((dayOfWeek(day) + 6) % 7)); // Monday
export const monthStart = (day: string) => day.slice(0, 8) + '01';
export const monthEnd = (day: string) => { const d = toUtc(monthStart(day)); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return fromUtc(d); };

export function periodRange(period: 'daily' | 'weekly' | 'monthly', day: string): [string, string] {
  if (period === 'daily') return [day, day];
  if (period === 'weekly') { const s = weekStart(day); return [s, addDays(s, 6)]; }
  return [monthStart(day), monthEnd(day)];
}

export const fmtTime = (iso: string | null) => (iso ? timeFmt.format(new Date(iso)) : '—');
export const fmtDay = (day: string | null) => (day ? shortDateFmt.format(toUtc(day)) : '—');
export const fmtLongDay = (day: string) => longDateFmt.format(toUtc(day));
export function fmtWhen(iso: string) {
  const d = manilaDay(iso);
  const t = today();
  if (d === t) return fmtTime(iso);
  if (d === addDays(t, -1)) return `Yesterday ${fmtTime(iso)}`;
  return `${fmtDay(d)} ${fmtTime(iso)}`;
}
export function fmtDuration(seconds: number | null | undefined) {
  if (seconds == null || seconds < 0) return '—';
  const m = Math.round(seconds / 60);
  if (m < 1) return '<1m';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}
export const periodLabel = { daily: 'Today', weekly: 'This week', monthly: 'This month' } as const;
export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
