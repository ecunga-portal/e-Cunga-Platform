import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './SignUpStepper.module.css';

export const SIGN_UP_STEPS = ['account', 'org', 'you'] as const;

interface SignUpStepperProps {
  /** Index of the step on screen; earlier steps show as done. Past the end means all done. */
  current: number;
  /** Go back to a finished step. Omit to make the steps read-only. */
  onSelect?: (index: number) => void;
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" width={12} height={12} aria-hidden fill="none">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Vertical checklist of the sign-up steps, on the plum panel. Finished steps can be clicked to go back. */
export default function SignUpStepper({ current, onSelect }: SignUpStepperProps) {
  const { t } = useI18n();

  return (
    <ol className={styles.steps} aria-label={t('auth.signUpStepsLabel')}>
      {SIGN_UP_STEPS.map((id, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'next';
        const inner = (
          <>
            <span className={styles.marker}>{state === 'done' ? <Check /> : i + 1}</span>
            <span className={styles.text}>
              <span className={styles.label}>{t(`auth.signUpStep_${id}`)}</span>
              <span className={styles.hint}>{t(`auth.signUpStep_${id}_lead`)}</span>
            </span>
          </>
        );
        return (
          <li key={id} className={styles.step} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
            {state === 'done' && onSelect ? (
              <button type="button" className={styles.item} onClick={() => onSelect(i)}>
                {inner}
              </button>
            ) : (
              <span className={styles.item}>{inner}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
