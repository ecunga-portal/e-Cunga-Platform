import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ApiError, apiFetch } from '../../api/client.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import AuthIntro from '../../components/auth/AuthIntro.tsx';
import PasswordMatch from '../../components/auth/PasswordMatch.tsx';
import PasswordStrength, { passwordMeetsRules } from '../../components/auth/PasswordStrength.tsx';
import PasswordInput from '../../components/auth/PasswordInput.tsx';
import styles from '../../components/auth/AuthForm.module.css';

/** The server's answer for a used, unknown or out-of-date reset token. */
const EXPIRED_ERROR = 'invalid or expired';

type Field = 'password' | 'confirm';

/** Reset password, reached from the emailed link (/reset-password?token=…):
 *  new password form, then "Password reset". A missing or expired link gets its own screen. */
export default function ResetPasswordPage() {
  const { t } = useI18n();
  const { user, bootstrapping } = useAuth();
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<'done' | 'expired' | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  if (bootstrapping) return <p className={styles.wait}>{t('auth.checking')}</p>;
  if (user) return <Navigate to={`/app/${user.role}/dashboard`} replace />;

  const backToSignIn = (
    <Link to="/login" className={styles.backLink}>
      <span aria-hidden>←</span>
      {t('auth.backLogin')}
    </Link>
  );

  if (result === 'done') {
    return (
      <div className={styles.page}>
        <AuthIntro icon="check" focusOnMount title={t('auth.resetDoneHeading')} lead={t('auth.resetDoneLead')} />
        <Link to="/login" className={styles.primary}>
          {t('auth.resetSignIn')}
        </Link>
      </div>
    );
  }

  if (!token || result === 'expired') {
    return (
      <div className={styles.page}>
        <AuthIntro
          icon="alert"
          focusOnMount={result === 'expired'}
          title={t(token ? 'auth.resetExpiredHeading' : 'auth.resetInvalidHeading')}
          lead={t(token ? 'auth.resetExpiredLead' : 'auth.resetInvalidLead')}
        />
        <Link to="/forgot-password" className={styles.primary}>
          {t('auth.resetRequestNew')}
        </Link>
        {backToSignIn}
      </div>
    );
  }

  const passwordsMatch = Boolean(confirm) && confirm === password;
  const fieldErrors: Record<Field, string | undefined> = {
    password: !password
      ? t('auth.signUpPasswordRequired')
      : passwordMeetsRules(password)
        ? undefined
        : t('auth.signUpPasswordWeak'),
    confirm: !confirm ? t('auth.signUpConfirmRequired') : passwordsMatch ? undefined : t('auth.pwdMismatch'),
  };
  const errorFor = (name: Field) => (showErrors ? fieldErrors[name] : undefined);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const firstInvalid = (['password', 'confirm'] as const).find((name) => fieldErrors[name]);
    if (firstInvalid) {
      setShowErrors(true);
      (firstInvalid === 'password' ? passwordRef : confirmRef).current?.focus();
      return;
    }

    setLoading(true);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setResult('done');
    } catch (err) {
      const message = (err instanceof ApiError && err.body?.error) || (err instanceof Error && err.message) || '';
      if (message.includes(EXPIRED_ERROR)) setResult('expired');
      else setError(message || t('auth.resetFail'));
    } finally {
      setLoading(false);
    }
  }

  const passwordError = errorFor('password');
  const confirmError = errorFor('confirm');

  return (
    <div className={styles.page}>
      <AuthIntro icon="lock" title={t('auth.resetHeading')} lead={t('auth.resetIntro')} />

      {error ? (
        <p className={styles.alert} role="alert">
          {error}
        </p>
      ) : null}

      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <div className={styles.field}>
          <label htmlFor="reset-password" className={styles.label}>
            {t('auth.newPassword')}
          </label>
          <PasswordInput
            ref={passwordRef}
            id="reset-password"
            label={t('auth.newPassword')}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('auth.phPwd')}
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={passwordError ? 'reset-password-error reset-password-strength' : 'reset-password-strength'}
          />
          {passwordError ? (
            <p id="reset-password-error" className={styles.fieldError}>
              {passwordError}
            </p>
          ) : null}
          <PasswordStrength id="reset-password-strength" password={password} />
        </div>

        <div className={styles.field}>
          <label htmlFor="reset-confirm" className={styles.label}>
            {t('auth.confirmNew')}
          </label>
          <PasswordInput
            ref={confirmRef}
            id="reset-confirm"
            label={t('auth.confirmNew')}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder={t('auth.phRepeat')}
            aria-invalid={confirmError ? true : undefined}
            aria-describedby={confirmError ? 'reset-confirm-error' : confirm ? 'reset-confirm-match' : undefined}
          />
          {/* Same status as sign up: neutral until it matches, red only after submit. */}
          {confirmError ? (
            <p id="reset-confirm-error" className={styles.fieldError}>
              {confirmError}
            </p>
          ) : confirm ? (
            <PasswordMatch id="reset-confirm-match" matches={passwordsMatch} />
          ) : null}
        </div>

        <button type="submit" className={styles.primary} disabled={loading} aria-busy={loading || undefined}>
          {loading ? t('auth.saving') : t('auth.resetSubmit')}
        </button>
      </form>

      {backToSignIn}
    </div>
  );
}
