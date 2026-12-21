/** Workspace pages (supplier, supervisor) — periods, chart buckets and display formatting. */

export type Tone = 'info' | 'ok' | 'warn' | 'bad' | 'brand' | 'neutral';

export function ts(value: string | undefined | null): number {
  if (!value) return 0;
  const n = new Date(value).getTime();
  return Number.isFinite(n) ? n : 0;
}

/* ── Periods ─────────────────────────────────────────────────────────────── */

export type PeriodKey = 'today' | 'week' | 'month' | 'year' | 'custom';

export const PERIOD_OPTIONS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'year', label: 'This year' },
  { key: 'custom', label: 'Custom range' },
];

export interface PeriodRange {
  start: Date;
  end: Date;
  label: string;
}

export function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

export function toInputDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function periodRange(key: PeriodKey, customFrom?: string, customTo?: string, now = new Date()): PeriodRange {
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  if (key === 'today') {
    return { start: startOfDay(now), end: endOfDay(now), label: fmt(now) };
  }
  if (key === 'week') {
    const s = startOfDay(now);
    const dow = (s.getDay() + 6) % 7; // Monday = 0
    s.setDate(s.getDate() - dow);
    const e = endOfDay(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6));
    return { start: s, end: e, label: `${fmt(s)} – ${fmt(e)}` };
  }
  if (key === 'month') {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    const e = endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    return { start: s, end: e, label: s.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) };
  }
  if (key === 'year') {
    const s = new Date(now.getFullYear(), 0, 1);
    const e = endOfDay(new Date(now.getFullYear(), 11, 31));
    return { start: s, end: e, label: String(now.getFullYear()) };
  }
  const from = customFrom ? startOfDay(new Date(`${customFrom}T00:00:00`)) : startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
  const to = customTo ? endOfDay(new Date(`${customTo}T00:00:00`)) : endOfDay(now);
  const [s, e] = from <= to ? [from, to] : [startOfDay(to), endOfDay(from)];
  return { start: s, end: e, label: `${fmt(s)} – ${fmt(e)}` };
}

/** The equally long window just before `range`, for "vs previous period" deltas. */
export function previousRange(range: PeriodRange): PeriodRange {
  const len = range.end.getTime() - range.start.getTime();
  const end = new Date(range.start.getTime() - 1);
  const start = new Date(end.getTime() - len);
  return { start, end, label: 'previous period' };
}

export function inRange(value: string | undefined | null, range: PeriodRange): boolean {
  const t = ts(value);
  return t >= range.start.getTime() && t <= range.end.getTime();
}

export interface Bucket {
  label: string;
  start: number;
  end: number;
  count: number;
  value: number;
}

/** Splits a range into chart buckets: hours (today), days (≤ 45 days) or months. */
export function makeBuckets(range: PeriodRange, key: PeriodKey): Bucket[] {
  const out: Bucket[] = [];
  const s = range.start;
  const days = Math.round((range.end.getTime() - range.start.getTime()) / 86400000);
  if (key === 'today') {
    for (let h = 0; h < 24; h += 2) {
      const a = new Date(s.getFullYear(), s.getMonth(), s.getDate(), h);
      const b = new Date(s.getFullYear(), s.getMonth(), s.getDate(), h + 2);
      out.push({ label: `${String(h).padStart(2, '0')}h`, start: a.getTime(), end: b.getTime() - 1, count: 0, value: 0 });
    }
    return out;
  }
  if (days <= 45) {
    for (let i = 0; i <= days; i++) {
      const a = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i);
      const b = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i + 1);
      const label =
        key === 'week'
          ? a.toLocaleDateString(undefined, { weekday: 'short' })
          : String(a.getDate());
      out.push({ label, start: a.getTime(), end: b.getTime() - 1, count: 0, value: 0 });
    }
    return out;
  }
  let cursor = new Date(s.getFullYear(), s.getMonth(), 1);
  while (cursor <= range.end) {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    out.push({
      label: cursor.toLocaleDateString(undefined, { month: 'short' }),
      start: cursor.getTime(),
      end: next.getTime() - 1,
      count: 0,
      value: 0,
    });
    cursor = next;
  }
  return out;
}

export function fillBuckets<T>(buckets: Bucket[], rows: T[], dateOf: (r: T) => string, valueOf?: (r: T) => number): Bucket[] {
  const copy = buckets.map((b) => ({ ...b }));
  for (const r of rows) {
    const t = ts(dateOf(r));
    const b = copy.find((x) => t >= x.start && t <= x.end);
    if (!b) continue;
    b.count += 1;
    b.value += valueOf ? valueOf(r) : 0;
  }
  return copy;
}

/* ── Formatting ──────────────────────────────────────────────────────────── */

export function money(value: number, currency = 'RWF'): string {
  const n = Number(value) || 0;
  return `${currency} ${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function compactMoney(value: number, currency = 'RWF'): string {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${currency} ${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
  if (abs >= 1e6) return `${currency} ${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1e4) return `${currency} ${(n / 1e3).toFixed(0)}K`;
  return money(n, currency);
}

export function shortDate(value: string | undefined | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function dateTime(value: string | undefined | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function relativeTime(value: string | undefined | null, now = Date.now()): string {
  const t = ts(value);
  if (!t) return '—';
  const diff = Math.round((now - t) / 1000);
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 86400 * 31) {
    const d = Math.floor(diff / 86400);
    return d === 1 ? 'Yesterday' : `${d} days ago`;
  }
  return shortDate(value);
}

export function initials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '·';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

export function quantityLabel(n: number, unit: string): string {
  const v = Number(n) || 0;
  return `${v.toLocaleString()} ${unit || 'units'}`;
}
