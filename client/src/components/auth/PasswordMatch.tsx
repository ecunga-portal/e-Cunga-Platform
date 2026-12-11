import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './PasswordMatch.module.css';

interface PasswordMatchProps {
  /** Point the confirm input's aria-describedby here. */
  id: string;
  matches: boolean;
}

/** Status under a confirm-password field, shown once it has text: a neutral
 *  "Passwords don't match" (like an unticked checklist item) until it turns green.
 *  The red error after submit is the form's own field error, shown instead of this. */
export default function PasswordMatch({ id, matches }: PasswordMatchProps) {
  const { t } = useI18n();

  return (
    <p id={id} className={styles.status} data-ok={matches}>
      <span className={styles.tick} aria-hidden>
        <svg viewBox="0 0 24 24" width={10} height={10} fill="none">
          <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {t(matches ? 'auth.signUpPasswordsMatch' : 'auth.signUpPasswordsNoMatch')}
    </p>
  );
}
