import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './PasswordStrength.module.css';

const RULES = [
  { key: 'Length', test: (pw: string) => pw.length >= 8 },
  { key: 'Case', test: (pw: string) => /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
  { key: 'Number', test: (pw: string) => /\d/.test(pw) },
  { key: 'Symbol', test: (pw: string) => /[^A-Za-z0-9]/.test(pw) },
] as const;

const LEVELS = ['', 'weak', 'fair', 'good', 'strong'] as const;

/** 0 = empty, 1 weak, 2 fair, 3 good (all rules met), 4 strong (all rules and 12+ characters). */
export function passwordScore(pw: string) {
  if (!pw) return 0;
  const met = RULES.filter((r) => r.test(pw)).length;
  if (met === RULES.length) return pw.length >= 12 ? 4 : 3;
  return met >= 3 ? 2 : 1;
}

/** True once every rule in the checklist is met. */
export function passwordMeetsRules(pw: string) {
  return RULES.every((r) => r.test(pw));
}

interface PasswordStrengthProps {
  id: string;
  password: string;
}

/** Four-segment meter (red → orange → lime → green) with a live checklist, folded away once every rule passes. */
export default function PasswordStrength({ id, password }: PasswordStrengthProps) {
  const { t } = useI18n();
  const score = passwordScore(password);
  const level = LEVELS[score];

  return (
    <div id={id} className={styles.root}>
      <div className={styles.meterRow}>
        <div className={styles.meter} data-level={level} aria-hidden>
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={styles.segment} data-on={n <= score} />
          ))}
        </div>
        <span className={styles.label} data-level={level} aria-live="polite">
          {score ? t(`auth.pwdStrength_${level}`) : t('auth.pwdStrengthEmpty')}
        </span>
      </div>

      {passwordMeetsRules(password) ? null : (
        <ul className={styles.rules}>
          {RULES.map((r) => {
            const ok = r.test(password);
            return (
              <li key={r.key} className={styles.rule} data-ok={ok}>
                <span className={styles.tick} aria-hidden>
                  <svg viewBox="0 0 24 24" width={10} height={10} fill="none">
                    <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                {t(`auth.pwdRule${r.key}`)}
                <span className={styles.srOnly}>{ok ? t('auth.pwdRuleMet') : t('auth.pwdRuleNotMet')}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
