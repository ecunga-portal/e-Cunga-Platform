import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './SignUpProgress.module.css';

interface SignUpProgressProps {
  /** Index of the step on screen (0-based). */
  current: number;
  total: number;
}

/** "Step 2 of 3" with a thin segmented bar, above the sign-up form title. */
export default function SignUpProgress({ current, total }: SignUpProgressProps) {
  const { t } = useI18n();
  const label = t('auth.signUpProgress', { n: current + 1, total });

  return (
    <div className={styles.progress}>
      <p className={styles.label}>{label}</p>
      <div className={styles.bar} aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={styles.segment} data-filled={i <= current} />
        ))}
      </div>
    </div>
  );
}
