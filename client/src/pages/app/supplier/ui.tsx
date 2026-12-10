/* Supplier workspace — shared presentational building blocks. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import s from './supplier.module.css';
import type { Tone } from './supplierModel.ts';
import { initials } from './supplierModel.ts';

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

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  headerExtra,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  headerExtra?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useEscape(open, onClose);
  const titleId = useId();
  if (!open) return null;
  return createPortal(
    <>
      <div className={s.overlay} onClick={onClose} aria-hidden="true" />
      <aside className={s.drawer} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className={s.drawerHead}>
          <div style={{ display: 'grid', gap: '0.3em', minWidth: 0 }}>
            <h2 id={titleId} style={{ fontSize: '1.3em', fontWeight: 700, lineHeight: 1.25 }}>
              {title}
            </h2>
            {subtitle ? <div className={s.muted}>{subtitle}</div> : null}
            {headerExtra}
          </div>
          <button type="button" className={s.iconBtn} onClick={onClose} aria-label="Close">
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className={s.drawerBody}>{children}</div>
        {footer ? <div className={s.drawerFoot}>{footer}</div> : null}
      </aside>
    </>,
    document.body
  );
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
            <h2 id={titleId} style={{ fontSize: '1.2em', fontWeight: 700 }}>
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
}: {
  onFile: (file: File) => void;
  disabled?: boolean;
  title?: string;
  hint?: string;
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
        accept="application/pdf,.pdf"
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
export function Menu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);
  return (
    <div className={s.menuWrap} ref={ref}>
      <button type="button" className={s.iconBtn} aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="more" size={20} />
      </button>
      {open ? <div className={s.menu} role="menu">{children(() => setOpen(false))}</div> : null}
    </div>
  );
}

export { s as styles };
