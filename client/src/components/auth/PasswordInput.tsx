import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import PasswordEyeIcon from '../PasswordEyeIcon.tsx';
import styles from './AuthForm.module.css';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'> & {
  id: string;
  /** The field's visible label ("Confirm password"), so each eye button is named after its field. */
  label: string;
};

/** Pill password input with its own eye toggle (show / hide), as on most sign-in forms.
 *  Each field toggles on its own. */
const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput({ label, ...props }, ref) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  return (
    <div className={styles.inputWrap}>
      <input ref={ref} {...props} className={`${styles.input} ${styles.inputWithToggle}`} type={visible ? 'text' : 'password'} />
      <button
        type="button"
        className={styles.toggle}
        onClick={() => setVisible((v) => !v)}
        aria-label={t(visible ? 'auth.hideField' : 'auth.showField', { field: label.toLowerCase() })}
        aria-controls={props.id}
      >
        <PasswordEyeIcon open={visible} size={18} />
      </button>
    </div>
  );
});

export default PasswordInput;
