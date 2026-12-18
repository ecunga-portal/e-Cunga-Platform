import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ApiError, apiFetch } from '../../api/client.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import AuthIntro from '../../components/auth/AuthIntro.tsx';
import styles from '../../components/auth/AuthForm.module.css';
import fp from './ForgotPasswordPage.module.css';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Seconds before "Resend" can be used again. */
const RESEND_WAIT = 30;

/** Forgot password: ask for the email, then "Check your email" with resend. */
export default function ForgotPasswordPage() {
  const { t } = useI18n();
  const { user, bootstrapping } = useAuth();
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<'required' | 'invalid' | 'noAccount' | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [resent, setResent] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Count down to the next allowed resend.
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const id = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  if (bootstrapping) return <p className={styles.wait}>{t('auth.checking')}</p>;
  if (user) return <Navigate to={`/app/${user.role}/dashboard`} replace />;

  /** Asks the server for a reset email. Returns false when no account uses this email. */
  async function requestLink(address: string) {
    const data = await apiFetch<{ sent?: boolean } | null>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: address }),
    });
    return data?.sent === true;
  }

  function errorMessage(err: unknown) {
    return (err instanceof ApiError && err.body?.error) || (err instanceof Error && err.message) || t('auth.wentWrong');
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    const problem = !address ? 'required' : EMAIL_PATTERN.test(address) ? null : 'invalid';
    setFieldError(problem);
    setError('');
    if (problem) {
      inputRef.current?.focus();
      return;
    }

    setLoading(true);
    try {
      if (await requestLink(address)) {
        setSentTo(address);
        setResendIn(RESEND_WAIT);
      } else {
        setFieldError('noAccount');
        inputRef.current?.focus();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function onResend() {
    if (!sentTo) return;
    setError('');
    setResent(false);
    setLoading(true);
    try {
      await requestLink(sentTo);
      setResent(true);
      setResendIn(RESEND_WAIT);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function tryAnotherEmail() {
    setSentTo(null);
    setResent(false);
    setError('');
  }

  const backToSignIn = (
    <Link to="/login" className={styles.backLink}>
      <span aria-hidden>←</span>
      {t('auth.backLogin')}
    </Link>
  );

  if (sentTo) {
    return (
      <div className={styles.page}>
        <AuthIntro
          icon="mail"
          focusOnMount
          title={t('auth.forgotSentHeading')}
          lead={
            <>
              {t('auth.forgotSentTo')}
              <strong className={fp.email}>{sentTo}</strong>
              {t('auth.forgotSentExpiry')}
            </>
          }
        />

        {error ? (
          <p className={styles.alert} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.links}>
          <p>
            {/* Only "Sent again" is announced; the countdown would be read out every second. */}
            <span role="status">{resent ? `${t('auth.forgotResent')} ` : ''}</span>
            {resent ? null : `${t('auth.forgotNoEmail')} `}
            {resendIn > 0 ? (
              <span className={fp.wait}>{t('auth.forgotResendIn', { seconds: resendIn })}</span>
            ) : (
              <button type="button" className={`${styles.textLink} ${fp.linkLike}`} onClick={onResend} disabled={loading}>
                {loading ? t('auth.sending') : t('auth.forgotResend')}
              </button>
            )}
          </p>
          <p>
            {t('auth.forgotWrongEmail')}{' '}
            <button type="button" className={`${styles.textLink} ${fp.linkLike}`} onClick={tryAnotherEmail}>
              {t('auth.forgotTryAnother')}
            </button>
          </p>
        </div>

        {backToSignIn}
      </div>
    );
  }

  const invalid = fieldError !== null;

  return (
    <div className={styles.page}>
      <AuthIntro icon="key" title={t('auth.forgotHeading')} lead={t('auth.forgotIntro')} />

      {error ? (
        <p className={styles.alert} role="alert">
          {error}
        </p>
      ) : null}

      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <div className={styles.field}>
          <label htmlFor="forgot-email" className={styles.label}>
            {t('auth.forgotEmailLabel')}
          </label>
          <input
            ref={inputRef}
            id="forgot-email"
            className={styles.input}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldError) setFieldError(null);
            }}
            placeholder={t('auth.phEmailOnly')}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? 'forgot-email-error' : undefined}
          />
          {fieldError ? (
            <p id="forgot-email-error" className={styles.fieldError}>
              {fieldError === 'required'
                ? t('auth.forgotEmailRequired')
                : fieldError === 'invalid'
                  ? t('auth.forgotEmailInvalid')
                  : t('auth.forgotNoAccountShort')}
              {fieldError === 'noAccount' ? (
                <>
                  {' '}
                  <Link to="/register" className={styles.textLink}>
                    {t('auth.createAccount')}
                  </Link>
                </>
              ) : null}
            </p>
          ) : null}
        </div>

        <button type="submit" className={styles.primary} disabled={loading} aria-busy={loading || undefined}>
          {loading ? t('auth.sending') : t('auth.forgotSendCta')}
        </button>
      </form>

      {backToSignIn}
    </div>
  );
}
