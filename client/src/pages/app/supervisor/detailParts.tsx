/* Building blocks shared by the detail pages (staff member, department, supplier). Same look as a purchase. */
import { useEffect, useRef, type ReactNode } from 'react';
import { Avatar, Icon, styles as s } from '../workspace/ui.tsx';

export function DetailPage({ backLabel, onBack, children, scrollKey }: { backLabel: string; onBack: () => void; children: ReactNode; scrollKey: string }) {
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    topRef.current?.scrollIntoView({ block: 'start' });
  }, [scrollKey]);
  return (
    <div className={`${s.page} ${s.odPage}`} ref={topRef}>
      <button type="button" className={s.pdBack} onClick={onBack}>
        <Icon name="chevronRight" size={16} className={s.pdBackIcon} /> {backLabel}
      </button>
      {children}
    </div>
  );
}

export function DetailHeader({
  name,
  title,
  meta,
  pills,
  actions,
  logo,
  avatar = true,
}: {
  name: string;
  title: ReactNode;
  meta?: ReactNode[];
  pills?: ReactNode;
  actions?: ReactNode;
  logo?: string;
  /** People and companies get an avatar; a department has no face, so it goes without. */
  avatar?: boolean;
}) {
  const parts = (meta || []).filter(Boolean);
  return (
    <header className={s.pdHead}>
      {avatar ? <Avatar name={name} src={logo} className={s.pdAvatar} /> : null}
      <div className={s.pdTitleBlock}>
        <h1 className={s.title}>{title}</h1>
        {parts.length ? (
          <p className={s.pdMeta}>
            {parts.map((m, i) => (
              <span key={i} className={s.pdMetaPart}>
                {i ? <span aria-hidden="true">·</span> : null}
                {m}
              </span>
            ))}
          </p>
        ) : null}
        {pills ? <div className={s.pdPills}>{pills}</div> : null}
      </div>
      {actions ? <div className={s.pdActions}>{actions}</div> : null}
    </header>
  );
}

export function DetailList({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className={s.pdList}>
      {rows.map((r) => (
        <div key={r.label} className={s.pdListRow}>
          <dt>{r.label}</dt>
          <dd>{r.value === null || r.value === undefined || r.value === '' || r.value === '—' ? <span className={s.pdUnset}>Not set</span> : r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** With `empty`, the panel is a single line: its title and that note, no body. */
export function Panel({ title, meta, children, footer, empty }: { title: string; meta?: ReactNode; children?: ReactNode; footer?: ReactNode; empty?: string }) {
  if (empty) {
    return (
      <section className={s.ordPanel}>
        <div className={`${s.prdPanelHead} ${s.panelLine}`}>
          <h2 className={s.panelTitle}>{title}</h2>
          <span className={s.panelLineNote}>{empty}</span>
        </div>
      </section>
    );
  }
  return (
    <section className={s.ordPanel}>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>{title}</h2>
        {meta ? <span className={s.ordPanelMeta}>{meta}</span> : null}
      </div>
      {children}
      {footer}
    </section>
  );
}

export function Figure({ label, value, sub, dark }: { label: string; value: ReactNode; sub?: ReactNode; dark?: boolean }) {
  return (
    <div className={dark ? `${s.fig} ${s.figDark}` : s.fig}>
      <span className={s.figTop}>
        <span className={s.figLabel}>{label}</span>
      </span>
      <span className={s.figValue}>{value}</span>
      {sub ? <span className={s.figSub}>{sub}</span> : null}
    </div>
  );
}
