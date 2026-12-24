/* The centered window every detail view opens in, for every role. */
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, cx, styles as s } from './ui.tsx';

/**
 * A large window over the list it was opened from, so people never lose their place.
 * Escape, the close button or a click outside closes it; a window opened inside it closes first.
 */
export function DetailPage({ backLabel, onBack, children, scrollKey }: { backLabel: string; onBack: () => void; children: ReactNode; scrollKey: string }) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onBack);
  closeRef.current = onBack;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [scrollKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (dialogs[dialogs.length - 1] === sheetRef.current) closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sheetRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, []);

  return createPortal(
    <>
      <div className={cx(s.overlay, s.sheetOverlay)} onClick={onBack} aria-hidden="true" />
      <div ref={sheetRef} className={s.sheet} role="dialog" aria-modal="true" aria-label={backLabel} tabIndex={-1}>
        <div className={s.sheetBar}>
          <span className={s.sheetCrumb}>{backLabel}</span>
          <button type="button" className={s.sheetClose} onClick={onBack}>
            <Icon name="x" size={18} /> Close
          </button>
        </div>
        <div ref={scrollRef} className={s.sheetScroll}>
          <div className={cx(s.sheetInner, s.odPage)}>{children}</div>
        </div>
      </div>
    </>,
    document.body
  );
}
