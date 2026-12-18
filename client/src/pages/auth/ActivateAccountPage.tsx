import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ApiError, apiFetch } from '../../api/client.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import AuthIntro from '../../components/auth/AuthIntro.tsx';
import PasswordInput from '../../components/auth/PasswordInput.tsx';
import PasswordMatch from '../../components/auth/PasswordMatch.tsx';
import PasswordStrength, { passwordMeetsRules } from '../../components/auth/PasswordStrength.tsx';
import styles from '../../components/auth/AuthForm.module.css';
import ap from './ActivateAccountPage.module.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_LENGTH = 6;
/** The server allows one new code per minute. */
const RESEND_WAIT = 60;

type Step = 'code' | 'password' | 'done';
type Field = 'email' | 'otp' | 'password' | 'confirm';

function apiError(err: unknown) {
  return (err instanceof ApiError && err.body?.error) || (err instanceof Error && err.message) || '';
}

/** Invited users (from the invite email): 1) work email + 6-digit code, 2) choose a password,
 *  3) "Account activated". The server checks the code when the password is sent, so a code
 *  problem brings people back to step 1 with the message there. */
export default function ActivateAccountPage() {
  const { t } = useI18n();
  const { user, bootstrapping } = useAuth();
  const [step, setStep] = useState<Step>('code');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [resendNote, setResendNote] = useState('');
  const refs = {
    email: useRef<HTMLInputElement>(null),
    otp: useRef<HTMLInputElement>(null),
    password: useRef<HTMLInputElement>(null),
    confirm: useRef<HTMLInputElement>(null),
  };

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const id = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  // Coming back to the first screen (Back, or a code problem): put the cursor in the code field.
  const visitedPassword = useRef(false);
  useEffect(() => {
    if (step === 'password') visitedPassword.current = true;
    if (step === 'code' && visitedPassword.current) refs.otp.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (bootstrapping) return <p className={styles.wait}>{t('auth.checking')}</p>;
  if (user) return <Navigate to={`/app/${user.role}/dashboard`} replace />;

  const passwordsMatch = Boolean(confirm) && confirm === password;
  const fieldErrors: Record<Field, string | undefined> = {
    email: !email.trim() ? t('auth.forgotEmailRequired') : EMAIL_PATTERN.test(email.trim()) ? undefined : t('auth.forgotEmailInvalid'),
    otp: otp.length === CODE_LENGTH ? undefined : t('auth.actCodeRequired'),
    password: !password ? t('auth.signUpPasswordRequired') : passwordMeetsRules(password) ? undefined : t('auth.signUpPasswordWeak'),
    confirm: !confirm ? t('auth.signUpConfirmRequired') : passwordsMatch ? undefined : t('auth.pwdMismatch'),
  };
  const errorFor = (name: Field) => (showErrors ? fieldErrors[name] : undefined);

  /** Shows errors for these fields and focuses the first bad one. Returns true when all are fine. */
  function validate(fields: Field[]) {
    const firstInvalid = fields.find((name) => fieldErrors[name]);
    if (!firstInvalid) return true;
    setShowErrors(true);
    refs[firstInvalid].current?.focus();
    return false;
  }

  function goTo(next: Step) {
    setShowErrors(false);
    setStep(next);
  }

  function onContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (validate(['email', 'otp'])) goTo('password');
  }

  async function onActivate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!validate(['password', 'confirm'])) return;

    setLoading(true);
    try {
      await apiFetch('/auth/complete-invite', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), otp, password }),
      });
      goTo('done');
    } catch (err) {
      const message = apiError(err) || t('auth.activateFail');
      setError(message);
      // Wrong, expired or unknown code / invitation: fix it on the first screen.
      if (/code|invitation/i.test(message)) goTo('code');
    } finally {
      setLoading(false);
    }
  }

  async function onResend() {
    setError('');
    setResendNote('');
    if (fieldErrors.email) {
      setShowErrors(true);
      refs.email.current?.focus();
      return;
    }
    setLoading(true);
    try {
      await apiFetch('/auth/resend-invite-otp', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setResendNote(t('auth.actResent'));
      setResendIn(RESEND_WAIT);
    } catch (err) {
      setError(apiError(err) || t('auth.wentWrong'));
    } finally {
      setLoading(false);
    }
  }

  function fieldError(name: Field) {
    const message = errorFor(name);
    return message ? (
      <p id={`activate-${name}-error`} className={styles.fieldError}>
        {message}
      </p>
    ) : null;
  }

  function a11y(name: Field, describedBy?: string) {
    const message = errorFor(name);
    return {
      id: `activate-${name}`,
      'aria-invalid': message ? true : undefined,
      'aria-describedby': message ? `activate-${name}-error` : describedBy,
    };
  }

  const alert = error ? (
    <p className={styles.alert} role="alert">
      {error}
    </p>
  ) : null;

  if (step === 'done') {
    return (
      <div className={styles.page}>
        <AuthIntro icon="check" focusOnMount title={t('auth.actDoneHeading')} lead={t('auth.actDoneLead')} />
        <Link to="/login" className={styles.primary}>
          {t('auth.resetSignIn')}
        </Link>
      </div>
    );
  }

  if (step === 'password') {
    return (
      <div className={styles.page}>
        <AuthIntro
          icon="lock"
          focusOnMount
          title={t('auth.actPwdHeading')}
          lead={
            <>
              {t('auth.actPwdLead')} <strong className={ap.email}>{email.trim()}</strong>
            </>
          }
        />
        {alert}

        <form className={styles.form} onSubmit={onActivate} noValidate>
          <div className={styles.field}>
            <label htmlFor="activate-password" className={styles.label}>
              {t('auth.password')}
            </label>
            <PasswordInput
              ref={refs.password}
              label={t('auth.password')}
              {...a11y('password', 'activate-password-strength')}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('auth.phPwd')}
            />
            {fieldError('password')}
            <PasswordStrength id="activate-password-strength" password={password} />
          </div>

          <div className={styles.field}>
            <label htmlFor="activate-confirm" className={styles.label}>
              {t('auth.confirmPassword')}
            </label>
            <PasswordInput
              ref={refs.confirm}
              label={t('auth.confirmPassword')}
              {...a11y('confirm', confirm ? 'activate-confirm-match' : undefined)}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder={t('auth.phRepeat')}
            />
            {fieldError('confirm') ?? (confirm ? <PasswordMatch id="activate-confirm-match" matches={passwordsMatch} /> : null)}
          </div>

          <button type="submit" className={styles.primary} disabled={loading} aria-busy={loading || undefined}>
            {loading ? t('auth.actSaving') : t('auth.actSubmit')}
          </button>
        </form>

        <button type="button" className={`${styles.backLink} ${ap.backButton}`} onClick={() => goTo('code')}>
          <span aria-hidden>←</span>
          {t('auth.signUpBack')}
        </button>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <AuthIntro icon="mail" title={t('auth.actHeading')} lead={t('auth.actIntro')} />
      {alert}

      <form className={styles.form} onSubmit={onContinue} noValidate>
        <div className={styles.field}>
          <label htmlFor="activate-email" className={styles.label}>
            {t('auth.workEmail')}
          </label>
          <input
            ref={refs.email}
            {...a11y('email')}
            className={styles.input}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('auth.phEmailOnly')}
          />
          {fieldError('email')}
        </div>

        <div className={styles.field}>
          <label htmlFor="activate-otp" className={styles.label}>
            {t('auth.otpLabel')}
          </label>
          <input
            ref={refs.otp}
            {...a11y('otp')}
            className={`${styles.input} ${ap.code}`}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
            placeholder="000000"
          />
          {fieldError('otp')}
        </div>

        <button type="submit" className={styles.primary}>
          {t('auth.signUpContinue')}
        </button>
      </form>

      <div className={styles.links}>
        <p>
          {/* Only the "sent" note is announced; the countdown would be read out every second. */}
          <span role="status">{resendNote ? `${resendNote} ` : ''}</span>
          {resendNote ? null : `${t('auth.actNoCode')} `}
          {resendIn > 0 ? (
            <span className={ap.wait}>{t('auth.forgotResendIn', { seconds: resendIn })}</span>
          ) : (
            <button type="button" className={`${styles.textLink} ${ap.linkLike}`} onClick={onResend} disabled={loading}>
              {loading ? t('auth.sending') : t('auth.actResend')}
            </button>
          )}
        </p>
      </div>

      <Link to="/login" className={styles.backLink}>
        <span aria-hidden>←</span>
        {t('auth.backLogin')}
      </Link>
    </div>
  );
}
