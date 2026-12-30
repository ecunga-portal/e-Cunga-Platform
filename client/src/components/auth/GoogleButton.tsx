import { useEffect, useState } from 'react';
import { resolveApiUrl } from '../../api/client.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
import GoogleIcon from './GoogleIcon.tsx';
import form from './AuthForm.module.css';
import styles from './GoogleButton.module.css';

/**
 * "Continue / Sign up with Google": a link to the API, which sends people to Google.
 * The API can take a while to wake up, so after a click it shows "Opening Google…"
 * and ignores further clicks.
 */
export default function GoogleButton({ label }: { label: string }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  // Coming back with the browser's Back button restores this page as it was left: reset it.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(false);
    };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  return (
    <a
      href={resolveApiUrl('/auth/google')}
      className={`${form.outline} ${busy ? styles.busy : ''}`}
      aria-disabled={busy || undefined}
      onClick={(event) => {
        if (busy) event.preventDefault();
        else setBusy(true);
      }}
    >
      {busy ? <span className={form.spinner} aria-hidden /> : <GoogleIcon />}
      <span aria-live="polite">{busy ? t('auth.googleOpening') : label}</span>
    </a>
  );
}
