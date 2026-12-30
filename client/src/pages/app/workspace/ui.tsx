/* Workspace pages (supplier, supervisor) — shared presentational building blocks. */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import s from './workspace.module.css';
import type { Tone } from './format.ts';
import { initials } from './format.ts';

export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

export const toneClass: Record<Tone, string> = {
  info: s.toneInfo,
  ok: s.toneOk,
  warn: s.toneWarn,
  bad: s.toneBad,
  brand: s.toneBrand,
  neutral: s.toneNeutral,
};

/* ── Icons (24px grid, stroke) ───────────────────────────────────────────── */

const ICON_PATHS = {
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
  check: 'M20 6 9 17l-5-5',
  checkCircle: 'M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  box: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.27 6.96 12 12.01l8.73-5.05M12 22.08V12',
  chart: 'M18 20V10M12 20V4M6 20v-6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6 6 18M6 6l12 12',
  chevronRight: 'm9 18 6-6-6-6',
  chevronDown: 'm6 9 6 6 6-6',
  alert: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22',
  arrowUp: 'M12 19V5M5 12l7-7 7 7',
  arrowDown: 'M12 5v14M19 12l-7 7-7-7',
  trash: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6',
  edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  more: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
  building: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 12v.01M9 15v.01M9 18v.01',
  calendar: 'M19 4H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM16 2v4M8 2v4M3 10h18',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
  wallet: 'M20 12V8H6a2 2 0 0 1 0-4h12v4M4 6v12a2 2 0 0 0 2 2h14v-4M18 12a2 2 0 0 0 0 4h4v-4z',
  truck: 'M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  flask: 'M9 3h6M10 3v6.5L4.5 19a1.5 1.5 0 0 0 1.3 2.25h12.4A1.5 1.5 0 0 0 19.5 19L14 9.5V3M7.5 15h9',
  receipt: 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1zM16 8H8M16 12H8M12 16H8',
  ban: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM4.93 4.93l14.14 14.14',
  layers: 'M12 2 2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  printer: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  external: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3',
  mail: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM22 7l-10 6L2 7',
  refresh: 'M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

/* ── Page header ─────────────────────────────────────────────────────────── */

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className={s.header}>
      <div className={s.headerText}>
        {eyebrow ? <span className={s.eyebrow}>{eyebrow}</span> : null}
        <h1 className={s.title}>{title}</h1>
        {subtitle ? <p className={s.subtitle}>{subtitle}</p> : null}
      </div>
      {actions ? <div className={s.headerActions}>{actions}</div> : null}
    </header>
  );
}

/* ── Stat tile ───────────────────────────────────────────────────────────── */

export function StatTile({
  label,
  value,
  unit,
  hint,
  tone = 'brand',
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  /** Kept for call-site compatibility; stat tiles are numbers only. */
  icon?: IconName;
  tone?: Tone;
}) {
  return (
    <div className={cx(s.stat, toneClass[tone])}>
      <div className={s.statTop}>
        <span className={s.statLabel}>{label}</span>
      </div>
      <div className={s.statValue}>
        {value}
        {unit ? <span className={s.statUnit}>{unit}</span> : null}
      </div>
      {hint ? <div className={s.statHint}>{hint}</div> : null}
    </div>
  );
}

export function Delta({ current, previous, suffix = 'vs previous period' }: { current: number; previous: number; suffix?: string }) {
  if (!previous && !current) return <span>No activity yet</span>;
  if (!previous) return <span><span className={s.deltaUp}>New activity</span> {suffix}</span>;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return <span>Same as {suffix.replace(/^vs /, '')}</span>;
  return (
    <span>
      <span className={pct > 0 ? s.deltaUp : s.deltaDown}>
        {pct > 0 ? '▲' : '▼'} {Math.abs(pct)}%
      </span>{' '}
      {suffix}
    </span>
  );
}

/* ── Pills ───────────────────────────────────────────────────────────────── */

export function Pill({ tone = 'neutral', children, dot = true }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cx(s.pill, toneClass[tone])}>
      {dot ? <span className={s.pillDot} /> : null}
      {children}
    </span>
  );
}

/* ── Tabs / segmented ───────────────────────────────────────────────────── */

export interface TabItem<K extends string> {
  key: K;
  label: string;
  count?: number;
}

export function Tabs<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: TabItem<K>[];
  value: K;
  onChange: (key: K) => void;
  label: string;
}) {
  return (
    <div className={s.tabs} role="tablist" aria-label={label}>
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          role="tab"
          aria-selected={it.key === value}
          className={cx(s.tab, it.key === value && s.tabActive)}
          onClick={() => onChange(it.key)}
        >
          {it.label}
          {it.count != null ? <span className={s.tabCount}>{it.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Segmented<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  label: string;
}) {
  return (
    <div className={s.segmented} role="radiogroup" aria-label={label}>
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          role="radio"
          aria-checked={it.key === value}
          className={cx(s.segBtn, it.key === value && s.segBtnActive)}
          onClick={() => onChange(it.key)}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/* ── Pagination ──────────────────────────────────────────────────────────── */

/**
 * Pages a list. The page returns to 1 whenever `resetKey` changes (a new search or filter),
 * and is clamped when rows disappear (e.g. after a delete on the last page).
 */
export function usePaged<T>(rows: T[], pageSize = 10, resetKey: unknown = '') {
  const key = JSON.stringify(resetKey);
  const [state, setState] = useState({ key, page: 1 });
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = state.key === key ? Math.min(state.page, pages) : 1;
  const setPage = useCallback((p: number) => setState({ key, page: p }), [key]);
  const start = (page - 1) * pageSize;
  return { page, pages, setPage, pageSize, total: rows.length, items: rows.slice(start, start + pageSize) };
}

/**
 * A list that shows `size` rows at a time with page buttons under it, so nothing is cut off.
 * `children` renders the rows of the current page.
 */
export function Paged<T>({
  rows,
  size = 8,
  noun,
  resetKey = '',
  children,
}: {
  rows: T[];
  size?: number;
  noun: string;
  resetKey?: unknown;
  children: (items: T[]) => ReactNode;
}) {
  const paged = usePaged(rows, size, resetKey);
  return (
    <>
      {children(paged.items)}
      <Pagination {...paged} noun={noun} />
    </>
  );
}

/** Page numbers with gaps: 1 … 4 5 6 … 12 */
function pageList(page: number, pages: number): (number | '…')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | '…')[] = [1];
  const from = Math.max(2, page - 1);
  const to = Math.min(pages - 1, page + 1);
  if (from > 2) out.push('…');
  for (let i = from; i <= to; i += 1) out.push(i);
  if (to < pages - 1) out.push('…');
  out.push(pages);
  return out;
}

export function Pagination({
  page,
  pages,
  total,
  pageSize,
  setPage,
  noun = 'row',
}: {
  page: number;
  pages: number;
  total: number;
  pageSize: number;
  setPage: (p: number) => void;
  noun?: string;
}) {
  if (total <= pageSize) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className={s.pager} aria-label="Pagination">
      <span className={s.pagerInfo}>
        {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()} {total === 1 ? noun : noun.endsWith('y') ? `${noun.slice(0, -1)}ies` : `${noun}s`}
      </span>
      <div className={s.pagerBtns}>
        <button type="button" className={s.pagerBtn} onClick={() => setPage(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <Icon name="chevronRight" size={16} className={s.pagerPrev} />
        </button>
        {pageList(page, pages).map((p, i) =>
          p === '…' ? (
            <span key={`gap-${i}`} className={s.pagerGap} aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              className={cx(s.pagerBtn, p === page && s.pagerActive)}
              onClick={() => setPage(p)}
              aria-label={`Page ${p}`}
              aria-current={p === page ? 'page' : undefined}
            >
              {p}
            </button>
          )
        )}
        <button type="button" className={s.pagerBtn} onClick={() => setPage(page + 1)} disabled={page >= pages} aria-label="Next page">
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </nav>
  );
}

/* ── Empty state ─────────────────────────────────────────────────────────── */

export function EmptyState({
  icon = 'inbox',
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={s.empty}>
      <span className={s.emptyIcon}>
        <Icon name={icon} size={24} />
      </span>
      <p className={s.emptyTitle}>{title}</p>
      {body ? <p className={s.emptyBody}>{body}</p> : null}
      {action ? <div style={{ marginTop: '0.6em' }}>{action}</div> : null}
    </div>
  );
}

/* ── Overlay plumbing ───────────────────────────────────────────────────── */

function useEscape(open: boolean, onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') ref.current();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  footer,
  children,
  width,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  width?: number;
}) {
  useEscape(open, onClose);
  const titleId = useId();
  if (!open) return null;
  return createPortal(
    <>
      <div className={cx(s.overlay, s.modalOverlay)} onClick={onClose} aria-hidden="true" />
      <div
        className={s.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={width ? { width: `min(${width}px, calc(100vw - 2rem))` } : undefined}
      >
        <div className={s.drawerHead}>
          <div style={{ display: 'grid', gap: '0.25em' }}>
            <h2 id={titleId} className={s.modalTitle}>
              {title}
            </h2>
            {subtitle ? <p className={s.muted}>{subtitle}</p> : null}
          </div>
          <button type="button" className={s.iconBtn} onClick={onClose} aria-label="Close">
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className={s.modalBody}>{children}</div>
        {footer ? <div className={s.drawerFoot}>{footer}</div> : null}
      </div>
    </>,
    document.body
  );
}

/* ── Form bits ───────────────────────────────────────────────────────────── */

export function Field({
  label,
  optional,
  hint,
  children,
  span2,
  htmlFor,
}: {
  label: string;
  optional?: boolean;
  hint?: ReactNode;
  children: ReactNode;
  span2?: boolean;
  htmlFor?: string;
}) {
  return (
    <div className={cx(s.field, span2 && s.span2)}>
      <label className={s.fieldLabel} htmlFor={htmlFor}>
        {label}
        {optional ? <span className={s.fieldOptional}> (optional)</span> : null}
      </label>
      {children}
      {hint ? <span className={s.fieldHint}>{hint}</span> : null}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={cx(s.switch, checked && s.switchOn)}
      onClick={() => onChange(!checked)}
    >
      <span className={s.switchTrack} />
      {label ? <span>{label}</span> : null}
    </button>
  );
}

export function Avatar({ name, src, className }: { name: string; src?: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={cx(s.avatar, className)} aria-hidden="true">
      {src && !broken ? <img src={src} alt="" onError={() => setBroken(true)} /> : initials(name)}
    </span>
  );
}

/** Drag-and-drop / click PDF picker. */
export function PdfDropzone({
  onFile,
  disabled,
  title = 'Drop a PDF here or click to browse',
  hint = 'PDF only · up to 10 MB',
  accept = 'application/pdf,.pdf',
}: {
  onFile: (file: File) => void;
  disabled?: boolean;
  title?: string;
  hint?: string;
  /** File types the picker offers (an `accept` attribute); PDF by default. */
  accept?: string;
}) {
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-disabled={disabled}
      className={cx(s.dropzone, over && s.dropzoneActive)}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f && !disabled) onFile(f);
      }}
    >
      <span className={s.statIcon}>
        <Icon name="upload" />
      </span>
      <span className={s.strong}>{title}</span>
      <span className={cx(s.small, s.muted)}>{hint}</span>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
    </div>
  );
}

export function UploadProgress({ percent }: { percent: number }) {
  return (
    <div className={s.progress} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div className={s.progressBar} style={{ width: `${Math.max(4, Math.min(100, percent))}%` }} />
    </div>
  );
}

export function DocLink({ title, sub, href }: { title: string; sub?: string; href: string }) {
  return (
    <div className={s.docChip}>
      <span className={s.docIcon}>
        <Icon name="file" />
      </span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className={s.strong}>{title}</div>
        {sub ? <div className={cx(s.small, s.muted)}>{sub}</div> : null}
      </div>
      <a className={s.btnSm} href={href} target="_blank" rel="noreferrer">
        <Icon name="external" size={15} /> Open
      </a>
    </div>
  );
}

export function Callout({
  tone = 'info',
  icon = 'info',
  title,
  children,
}: {
  tone?: Tone;
  icon?: IconName;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={cx(s.callout, toneClass[tone])}>
      <Icon name={icon} size={20} />
      <div>
        <div className={s.calloutTitle}>{title}</div>
        {children ? <div className={s.calloutText}>{children}</div> : null}
      </div>
    </div>
  );
}

/** Small click-away dropdown menu. */
/* ── Row actions ─────────────────────────────────────────────────────────── */

/** Inline actions at the end of a table row: shown right away, no ⋯ menu. */
export function RowActions({ children }: { children: ReactNode }) {
  return <span className={s.rowActions}>{children}</span>;
}

/**
 * One row action. `label` always names it for screen readers; pass `iconOnly`
 * for secondary actions (delete, download) so the column stays narrow.
 */
export function ActionButton({
  icon,
  label,
  onClick,
  danger,
  iconOnly,
  disabled,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  danger?: boolean;
  iconOnly?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={cx(s.actBtn, iconOnly && s.actIcon, danger && s.actDanger)}
      onClick={onClick}
      disabled={disabled}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
    >
      <Icon name={icon} size={16} />
      {iconOnly ? null : <span>{label}</span>}
    </button>
  );
}

export { s as styles };

/* ── Dropdowns ─────────────────────────────────────────────────────────────
 * Native <select> and <datalist> popups are drawn by the browser and cannot be
 * styled, so the workspace uses its own listbox: same surface, hairline, radius
 * and type as the rest of the pages, keyboard and screen-reader friendly.
 */

export interface SelectOption<V extends string = string> {
  value: V;
  label: ReactNode;
  /** Muted text on the right of the option, e.g. a count or category. */
  hint?: ReactNode;
  /** Plain text used for type-ahead when `label` is not a string. */
  text?: string;
}

const optionText = (o: { label: ReactNode; text?: string; value: string }) =>
  o.text ?? (typeof o.label === 'string' || typeof o.label === 'number' ? String(o.label) : o.value);

interface PopoverPos {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/** Fixed-position list anchored to a trigger; flips above when there is no room below. */
function usePopoverPosition(anchor: RefObject<HTMLElement | null>, open: boolean, minWidth = 0) {
  const [pos, setPos] = useState<PopoverPos | null>(null);
  const update = useCallback(() => {
    const el = anchor.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const gap = 6;
    const below = window.innerHeight - r.bottom - gap - 8;
    const above = r.top - gap - 8;
    const width = Math.max(r.width, minWidth);
    const left = Math.min(r.left, window.innerWidth - width - 8);
    if (below < 220 && above > below) {
      setPos({ left, width, bottom: window.innerHeight - r.top + gap, maxHeight: Math.min(320, above) });
    } else {
      setPos({ left, width, top: r.bottom + gap, maxHeight: Math.min(320, below) });
    }
  }, [anchor, minWidth]);
  useLayoutEffect(() => {
    if (!open) return undefined;
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, update]);
  return pos;
}

function OptionList<V extends string>({
  id,
  options,
  value,
  active,
  pos,
  onHover,
  onPick,
  label,
}: {
  id: string;
  options: SelectOption<V>[];
  value?: string;
  active: number;
  pos: PopoverPos | null;
  onHover: (i: number) => void;
  onPick: (o: SelectOption<V>) => void;
  label: string;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  if (!pos) return null;
  return createPortal(
    <ul
      ref={listRef}
      id={id}
      role="listbox"
      aria-label={label}
      className={s.popover}
      style={{ left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.width, maxHeight: pos.maxHeight }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {options.map((o, i) => {
        const selected = value != null && o.value === value;
        return (
          <li
            key={o.value}
            id={`${id}-${i}`}
            data-index={i}
            role="option"
            aria-selected={selected}
            className={cx(s.option, i === active && s.optionActive, selected && s.optionSelected)}
            onMouseMove={() => i !== active && onHover(i)}
            onClick={() => onPick(o)}
          >
            <span className={s.optionLabel}>{o.label}</span>
            {o.hint != null ? <span className={s.optionHint}>{o.hint}</span> : null}
            <span className={s.optionCheck} aria-hidden="true">
              {selected ? <Icon name="check" size={16} /> : null}
            </span>
          </li>
        );
      })}
    </ul>,
    document.body
  );
}

/** Single-choice dropdown. `prefix` renders a muted label inside the trigger (filter bars). */
export function Select<V extends string>({
  value,
  onChange,
  options,
  label,
  prefix,
  variant = 'field',
  placeholder = 'Select',
  id,
  disabled,
}: {
  value: V;
  onChange: (value: V) => void;
  options: SelectOption<V>[];
  label: string;
  prefix?: string;
  variant?: 'field' | 'filter';
  placeholder?: string;
  id?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const typed = useRef({ text: '', at: 0 });
  const pos = usePopoverPosition(triggerRef, open, variant === 'filter' ? 200 : 0);
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return undefined;
    const close = (e: MouseEvent) => {
      if (!triggerRef.current?.contains(e.target as Node) && !document.getElementById(listId)?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open, listId]);

  function show(index = selectedIndex) {
    setActive(index < 0 ? 0 : index);
    setOpen(true);
  }

  function pick(o: SelectOption<V>) {
    onChange(o.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    const last = options.length - 1;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!open) show();
        else setActive((a) => Math.min(last, a + 1));
        return;
      case 'ArrowUp':
        e.preventDefault();
        if (!open) show();
        else setActive((a) => Math.max(0, a - 1));
        return;
      case 'Home':
        if (open) {
          e.preventDefault();
          setActive(0);
        }
        return;
      case 'End':
        if (open) {
          e.preventDefault();
          setActive(last);
        }
        return;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (open && options[active]) pick(options[active]);
        else show();
        return;
      case 'Escape':
        if (open) {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
        return;
      case 'Tab':
        setOpen(false);
        return;
      default:
        if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
          const now = Date.now();
          typed.current = { text: (now - typed.current.at < 600 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
          const hit = options.findIndex((o) => optionText(o).toLowerCase().startsWith(typed.current.text));
          if (hit >= 0) {
            if (open) setActive(hit);
            else onChange(options[hit].value);
          }
        }
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={prefix ? undefined : label}
        disabled={disabled}
        className={variant === 'filter' ? s.fSelect : s.selTrigger}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        title={prefix ? label : undefined}
      >
        {prefix ? <span className={s.fSelectLabel}>{prefix}</span> : null}
        <span className={cx(s.fSelectValue, !selected && s.selPlaceholder)}>{selected ? selected.label : placeholder}</span>
        <Icon name="chevronDown" size={16} className={cx(s.fSelectChevron, open && s.selChevronOpen)} />
      </button>
      {open ? (
        <OptionList id={listId} options={options} value={value} active={active} pos={pos} onHover={setActive} onPick={pick} label={label} />
      ) : null}
    </>
  );
}

/** Compact labelled dropdown used in the filter bars. */
export function FilterSelect<V extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: V;
  onChange: (value: V) => void;
  options: SelectOption<V>[];
}) {
  return <Select variant="filter" prefix={label} label={label} value={value} onChange={onChange} options={options} />;
}

/** Text input with a suggestion list: free text is allowed, suggestions fill it in. */
export function Combobox({
  value,
  onChange,
  options,
  filter = true,
  placeholder,
  autoFocus,
  label,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  /** Narrow the list by what is typed. Off when the caller already filtered it. */
  filter?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  label: string;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const pos = usePopoverPosition(wrapRef, open);
  const q = value.trim().toLowerCase();
  const shown = filter && typing && q ? options.filter((o) => optionText(o).toLowerCase().includes(q)) : options;
  const visible = open && shown.length > 0;

  function pick(o: SelectOption) {
    onChange(o.value);
    setTyping(false);
    setOpen(false);
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      setActive((a) => Math.min(shown.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter' && visible && shown[active]) {
      e.preventDefault();
      pick(shown[active]);
    } else if (e.key === 'Escape' && visible) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div ref={wrapRef} className={s.comboWrap}>
      <input
        id={id}
        className={s.input}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={visible ? listId : undefined}
        aria-activedescendant={visible && active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={label}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => {
          onChange(e.target.value);
          setTyping(true);
          setActive(-1);
          setOpen(true);
        }}
        onFocus={() => {
          setTyping(false);
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {visible ? (
        <OptionList id={listId} options={shown} value={value} active={active} pos={pos} onHover={setActive} onPick={pick} label={label} />
      ) : null}
    </div>
  );
}
