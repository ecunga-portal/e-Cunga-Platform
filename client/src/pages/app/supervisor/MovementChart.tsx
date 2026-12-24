/*
 * Stock over time: units in stock (plum line with a soft fill), units added and units used.
 * Drawn in pixels for the width it gets, so text and lines never stretch.
 */
import { useEffect, useRef, useState } from 'react';
import { cx, styles as s } from '../workspace/ui.tsx';

export interface MovementPoint {
  label: string;
  /** Full date for the tooltip. */
  title: string;
  /** Units in stock at the end of this step; null for steps still in the future. */
  balance: number | null;
  added: number;
  used: number;
}

const H = 280;
const PAD = { top: 16, right: 16, bottom: 32, left: 56 };

function niceMax(v: number) {
  if (v <= 0) return 10;
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return step * exp;
}

export default function MovementChart({ points, unit }: { points: MovementPoint[]; unit: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = points.length;
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = H - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(0, ...points.map((p) => Math.max(p.balance ?? 0, p.added, p.used))));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;

  const known = points.map((p, i) => ({ p, i })).filter(({ p }) => p.balance != null);
  const lastKnown = known.length ? known[known.length - 1].i : -1;
  const path = (vals: { i: number; v: number }[]) => vals.map(({ i, v }, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const balancePath = path(known.map(({ p, i }) => ({ i, v: p.balance as number })));
  const areaPath = known.length ? `${balancePath} L${x(known[known.length - 1].i).toFixed(1)},${y(0)} L${x(known[0].i).toFixed(1)},${y(0)} Z` : '';
  const upTo = (key: 'added' | 'used') => path(points.slice(0, lastKnown + 1).map((p, i) => ({ i, v: p[key] })));

  /* Label every step when they fit, else an even spread of about eight. */
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 56))));
  const fmt = (v: number) => (v >= 10000 ? `${Math.round(v / 1000)}k` : Math.round(v).toLocaleString());

  function onMove(e: React.MouseEvent<SVGSVGElement>) {
    if (!n || !plotW) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left - PAD.left;
    const i = Math.round((px / plotW) * (n - 1));
    setHover(Math.min(lastKnown < 0 ? n - 1 : lastKnown, Math.max(0, i)));
  }

  const h = hover != null ? points[hover] : null;

  return (
    <div className={s.mvChart}>
      <ul className={s.mvLegend}>
        <li>
          <span className={cx(s.mvKey, s.mvKeyStock)} aria-hidden="true" />
          In stock
        </li>
        <li>
          <span className={cx(s.mvKey, s.mvKeyAdded)} aria-hidden="true" />
          Added
        </li>
        <li>
          <span className={cx(s.mvKey, s.mvKeyUsed)} aria-hidden="true" />
          Used
        </li>
      </ul>
      <div ref={wrapRef} className={s.mvPlot}>
        {width ? (
          <svg
            width={width}
            height={H}
            role="img"
            aria-label={`Stock over time in ${unit}: ${known.length ? `${fmt(known[known.length - 1].p.balance as number)} in stock at the end` : 'no data'}`}
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={s.mvGrid} />
                <text x={PAD.left - 10} y={y(t)} className={s.mvAxis} textAnchor="end" dominantBaseline="middle">
                  {fmt(t)}
                </text>
              </g>
            ))}
            {points.map((p, i) =>
              i % every === 0 || i === n - 1 ? (
                <text key={`${p.label}-${i}`} x={x(i)} y={H - 10} className={s.mvAxis} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
                  {p.label}
                </text>
              ) : null
            )}
            {areaPath ? <path d={areaPath} className={s.mvArea} /> : null}
            {lastKnown >= 0 ? (
              <>
                <path d={upTo('used')} className={cx(s.mvLine, s.mvLineUsed)} />
                <path d={upTo('added')} className={cx(s.mvLine, s.mvLineAdded)} />
              </>
            ) : null}
            {balancePath ? <path d={balancePath} className={cx(s.mvLine, s.mvLineStock)} /> : null}
            {h && hover != null ? (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} className={s.mvGuide} />
                {h.balance != null ? <circle cx={x(hover)} cy={y(h.balance)} r={4} className={cx(s.mvDot, s.mvDotStock)} /> : null}
                <circle cx={x(hover)} cy={y(h.added)} r={3.5} className={cx(s.mvDot, s.mvDotAdded)} />
                <circle cx={x(hover)} cy={y(h.used)} r={3.5} className={cx(s.mvDot, s.mvDotUsed)} />
              </g>
            ) : null}
          </svg>
        ) : null}
        {h && hover != null ? (
          <div className={cx(s.mvTip, x(hover) > width * 0.66 && s.mvTipLeft)} style={{ left: x(hover) }}>
            <span className={s.mvTipDate}>{h.title}</span>
            <span className={s.mvTipRow}>
              <span className={cx(s.mvKey, s.mvKeyStock)} aria-hidden="true" /> In stock <b>{h.balance != null ? h.balance.toLocaleString() : 'Not yet'}</b>
            </span>
            <span className={s.mvTipRow}>
              <span className={cx(s.mvKey, s.mvKeyAdded)} aria-hidden="true" /> Added <b>{h.added.toLocaleString()}</b>
            </span>
            <span className={s.mvTipRow}>
              <span className={cx(s.mvKey, s.mvKeyUsed)} aria-hidden="true" /> Used <b>{h.used.toLocaleString()}</b>
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
