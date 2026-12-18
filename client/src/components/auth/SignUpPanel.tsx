import { useI18n } from '../../i18n/I18nContext.tsx';
import SignUpStepper from './SignUpStepper.tsx';
import TrustedPartners from './TrustedPartners.tsx';
import showcase from './AuthShowcase.module.css';
import styles from './SignUpPanel.module.css';

interface SignUpPanelProps {
  /** Step on screen; past the end means all done (registration sent). */
  current: number;
  /** Go back to a finished step. Omit to make the steps read-only. */
  onSelect?: (index: number) => void;
}

/**
 * Plum panel for the sign-up onboarding screens: where you are in the three
 * steps, what happens after you send the form, and the partner logos. Same
 * plum and dot grid as the sign-in panel (AuthShowcase).
 */
export default function SignUpPanel({ current, onSelect }: SignUpPanelProps) {
  const { t } = useI18n();

  return (
    <div className={showcase.panel}>
      <section className={styles.content} aria-labelledby="signup-panel-title">
        <h2 id="signup-panel-title" className={styles.title}>
          {t('auth.signUpPanelTitle')}
        </h2>
        <SignUpStepper current={current} onSelect={onSelect} />
        <div className={styles.next}>
          <p className={styles.nextTitle}>{t('auth.signUpNextTitle')}</p>
          <p className={styles.nextBody}>{t('auth.signUpNextBody')}</p>
        </div>
      </section>

      <TrustedPartners />
    </div>
  );
}
