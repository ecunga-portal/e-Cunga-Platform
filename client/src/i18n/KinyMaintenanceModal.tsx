import { useEffect, useRef } from 'react';
import type { Translate } from './I18nContext.tsx';
import styles from './KinyMaintenanceModal.module.css';

interface KinyMaintenanceModalProps {
  open: boolean;
  onClose: () => void;
  t: Translate;
}

function LanguagesIcon() {
  return (
    <svg viewBox="0 0 24 24" width={22} height={22} fill="none" aria-hidden>
      <path
        d="M4 5h8M8 3v2m2 0c-.6 3.6-2.8 6.6-6 8m2-5c.9 2 2.6 3.8 4.6 4.8M13 21l4-9 4 9m-6.8-3h5.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" aria-hidden>
      <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Shown when the user chooses Kinyarwanda while that locale is still being completed.
 */
export function KinyMaintenanceModal({ open, onClose, t }: KinyMaintenanceModalProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const returnFocus = document.activeElement as HTMLElement | null;
    buttonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      returnFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className={styles.overlay} role="presentation" onClick={onClose}>
      <div
        className={styles.card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="kiny-maint-title"
        aria-describedby="kiny-maint-body"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className={styles.close} onClick={onClose} aria-label={t('shell.kinyMaintenanceClose')}>
          <CloseIcon />
        </button>
        <span className={styles.icon}>
          <LanguagesIcon />
        </span>
        <h2 id="kiny-maint-title" className={styles.title}>
          {t('shell.kinyMaintenanceTitle')}
        </h2>
        <p id="kiny-maint-body" className={styles.body}>
          {t('shell.kinyMaintenanceBody')}
        </p>
        <button ref={buttonRef} type="button" className={styles.btn} onClick={onClose}>
          {t('shell.kinyMaintenanceOk')}
        </button>
      </div>
    </div>
  );
}
