import type { ReactNode } from 'react';
import { cx } from './ui.tsx';
import type { Bucket } from './format.ts';
import c from './charts.module.css';

/* ── Ring ────────────────────────────────────────────────────────────────── */

/** Colour steps for ring segments: the first one is the accent, the rest neutral steps. */
const SEG = [c.seg0, c.seg1, c.seg2, c.seg3, c.seg4];
export const segClass = (i: number) => SEG[Math.min(i, SEG.length - 1)];

const R = 42;
const CIRC = 2 * Math.PI * R;

/**
 * A share of one whole, drawn as a ring. Used for who you owe, share of spend and how much of a
 * bill is paid, so the same shape always means "part of a total".
 */
export function Ring({
  parts,
  total: whole,
  size = 'md',
  done = false,
  label,
  children,
}: {
  /** Values in the order of the legend; each gets the colour step of its index. */
  parts: number[];
  /** The whole the parts are measured against; defaults to their sum. Any rest shows as track. */
  total?: number;
  size?: 'sm' | 'md';
  /** Paints the first segment in the success colour (a fully paid bill). */
  done?: boolean;
  label: string;
  children?: ReactNode;
}) {
  const sum = parts.reduce((a, v) => a + Math.max(0, v), 0);
  const total = Math.max(whole ?? 0, sum);
  const shown = parts.filter((v) => v > 0).length;
  const gap = shown > 1 ? 1.6 : 0;
  let offset = 0;
  return (
    <div className={cx(c.ring, size === 'sm' && c.ringSm)} role="img" aria-label={label}>
      <svg viewBox="0 0 100 100" className={c.ringSvg} aria-hidden="true">
        <circle cx="50" cy="50" r={R} className={c.ringTrack} />
        {total > 0
          ? parts.map((v, i) => {
              if (v <= 0) return null;
              const len = (v / total) * CIRC;
              const dash = Math.max(0.01, len - gap);
              const el = (
                <circle
                  key={i}
                  cx="50"
                  cy="50"
                  r={R}
                  className={cx(c.ringSeg, done && i === 0 ? c.segDone : segClass(i))}
                  strokeDasharray={`${dash} ${CIRC - dash}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return el;
            })
          : null}
      </svg>
      {children ? <div className={c.ringCenter}>{children}</div> : null}
    </div>
  );
}

export interface ShareItem {
  key: string;
  name: string;
  value: number;
  onOpen?: () => void;
}

/** Up to four named slices; the rest are folded into "Others" so the ring stays readable. */
export function ShareRing({
  items,
  format,
  formatShort,
  caption,
  label,
  unit,
  limit = 4,
}: {
  items: ShareItem[];
  format: (n: number) => string;
  formatShort: (n: number) => string;
  caption: string;
  label: string;
  /** Currency for the centre: shown on its own line so the full amount fits the ring. */
  unit?: string;
  limit?: number;
}) {
  const total = items.reduce((a, r) => a + r.value, 0);
  const centre = unit ? Math.round(total).toLocaleString() : formatShort(total);
  const head = items.slice(0, limit);
  const rest = items.slice(limit);
  const rows: ShareItem[] = rest.length
    ? [
        ...head,
        {
          key: '__others',
          name: `${rest.length} other${rest.length === 1 ? '' : 's'}`,
          value: rest.reduce((a, r) => a + r.value, 0),
        },
      ]
    : head;
  const pct = (v: number) => (total ? `${Math.round((v / total) * 100)}%` : '—');
  return (
    <div className={c.shareWrap}>
      <div className={c.share}>
        <Ring parts={rows.map((r) => r.value)} label={`${label}: ${rows.map((r) => `${r.name} ${pct(r.value)}`).join(', ')}`}>
          {unit ? <span className={c.ringCaption}>{unit}</span> : null}
          <span className={cx(c.ringValue, centre.length > 9 && c.ringValueLong)}>{centre}</span>
          <span className={c.ringCaption}>{caption}</span>
        </Ring>
        <ul className={c.legend}>
          {rows.map((r, i) => {
            const body = (
              <>
                <span className={cx(c.key, segClass(i))} aria-hidden="true" />
                <span className={c.legendName}>{r.name}</span>
                <span className={c.legendValue} title={format(r.value)}>
                  {formatShort(r.value)}
                </span>
                <span className={c.legendPct}>{pct(r.value)}</span>
              </>
            );
            return (
              <li key={r.key} className={c.legendItemRow}>
                {r.onOpen ? (
                  <button type="button" className={c.legendRow} onClick={r.onOpen}>
                    {body}
                  </button>
                ) : (
                  <div className={c.legendRow}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* ── Paid over time ──────────────────────────────────────────────────────── */

const W = 1000;
const H = 200;
const TOP = 16;

/** Monotone cubic path (Fritsch–Carlson): smooth, never overshoots below zero or past a peak. */
function smoothPath(pts: [number, number][]): string {
  if (!pts.length) return '';
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const n = pts.length;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    m.push((pts[i + 1][1] - pts[i][1]) / dx[i]);
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const h = a * a + b * b;
    if (h > 9) {
      const k = 3 / Math.sqrt(h);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${pts[i][0] + h},${pts[i][1] + t[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - t[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

function running(buckets: Bucket[]) {
  let sum = 0;
  return buckets.map((b) => (sum += b.value));
}

/**
 * A running total through the period (money paid, orders received, requests made), with the
 * previous period dashed behind it, so "more or less than last time" reads at a glance.
 */
export function RunningLine({
  buckets,
  previous,
  now,
  format,
  formatShort,
  periodName,
  previousName = 'Previous period',
  describe = (v) => (v ? `Paid ${format(v)}` : 'Nothing paid'),
  totalName = 'Paid so far',
}: {
  buckets: Bucket[];
  previous: Bucket[];
  now: number;
  format: (n: number) => string;
  formatShort: (n: number) => string;
  periodName: string;
  previousName?: string;
  /** What one bucket's value means, for the hover note: "Paid RWF 3.2M", "4 orders". */
  describe?: (value: number) => string;
  /** Names the running total, for the hover note and screen readers. */
  totalName?: string;
}) {
  const n = buckets.length;
  const cur = running(buckets);
  const prev = running(previous);
  /* Days still to come are not drawn: the line stops today. */
  const lastIdx = Math.max(
    0,
    buckets.reduce((last, b, i) => (b.start <= now ? i : last), 0),
  );
  const max = Math.max(1, cur[lastIdx] || 0, prev[prev.length - 1] || 0);
  const x = (i: number, len = n) => (len <= 1 ? W / 2 : (i / (len - 1)) * W);
  const y = (v: number) => H - (v / max) * (H - TOP);

  const curPts = cur.slice(0, lastIdx + 1).map((v, i) => [x(i), y(v)] as [number, number]);
  const prevPts = prev.map((v, i) => [x(i, prev.length), y(v)] as [number, number]);
  const line = smoothPath(curPts);
  const area = curPts.length ? `${line} L${curPts[curPts.length - 1][0]},${H} L${curPts[0][0]},${H} Z` : '';
  const end = curPts[curPts.length - 1];
  const step = n > 16 ? Math.ceil(n / 8) : 1;

  return (
    <div className={c.line}>
      <div className={c.lineLegend}>
        <span className={c.legendItem}>
          <span className={c.keySolid} aria-hidden="true" /> {periodName}
        </span>
        {previous.length ? (
          <span className={c.legendItem}>
            <span className={c.keyDashed} aria-hidden="true" /> {previousName}
          </span>
        ) : null}
      </div>
      <div className={c.plot} role="img" aria-label={`${totalName}: ${format(cur[lastIdx] || 0)}; ${previousName.toLowerCase()}: ${format(prev[prev.length - 1] || 0)}`}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={c.plotSvg} aria-hidden="true">
          {[0.25, 0.5, 0.75].map((f) => (
            <line key={f} x1="0" x2={W} y1={TOP + (H - TOP) * f} y2={TOP + (H - TOP) * f} className={c.grid} vectorEffect="non-scaling-stroke" />
          ))}
          <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className={c.base} vectorEffect="non-scaling-stroke" />
          {prevPts.length > 1 ? <path d={smoothPath(prevPts)} className={c.prevLine} vectorEffect="non-scaling-stroke" /> : null}
          {area ? <path d={area} className={c.area} /> : null}
          {line ? <path d={line} className={c.curLine} vectorEffect="non-scaling-stroke" /> : null}
        </svg>
        {end ? (
          <>
            <span
              className={c.endDot}
              style={{
                left: `${(end[0] / W) * 100}%`,
                top: `${(end[1] / H) * 100}%`,
              }}
              aria-hidden="true"
            />
            <span
              className={cx(c.endTag, end[0] / W > 0.8 && c.endTagLeft)}
              style={{
                left: `${(end[0] / W) * 100}%`,
                top: `${(end[1] / H) * 100}%`,
              }}
              aria-hidden="true"
            >
              {formatShort(cur[lastIdx] || 0)}
            </span>
          </>
        ) : null}
        <div className={c.hits} aria-hidden="true">
          {buckets.map((b, i) => (
            <span
              key={`${b.label}-${i}`}
              className={cx(c.hit, b.start > now && c.hitFuture)}
              style={{
                left: `${Math.max(0, ((i - 0.5) / Math.max(1, n - 1)) * 100)}%`,
                right: `${Math.max(0, 100 - ((i + 0.5) / Math.max(1, n - 1)) * 100)}%`,
              }}
            >
              {b.start <= now ? (
                <span className={cx(c.tip, i > n * 0.7 && c.tipLeft)}>
                  <span className={c.tipLabel}>{b.label}</span>
                  <span>{describe(b.value)}</span>
                  <span className={c.tipMuted}>
                    {totalName}: {format(cur[i])}
                  </span>
                </span>
              ) : null}
            </span>
          ))}
        </div>
      </div>
      <div className={c.axis} aria-hidden="true">
        {buckets.map((b, i) =>
          i % step === 0 || i === lastIdx ? (
            <span
              key={`${b.label}-${i}`}
              className={cx(c.tick, i === lastIdx && c.tickNow, i === 0 && c.tickFirst, i === n - 1 && c.tickLast)}
              style={{ left: `${(x(i) / W) * 100}%` }}
            >
              {b.label}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
