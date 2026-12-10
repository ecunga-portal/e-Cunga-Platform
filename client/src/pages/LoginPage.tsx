import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import { useFlash } from '../context/FlashContext.tsx';
import { ApiError, setSession } from '../api/client.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import styles from './LoginPage.module.css';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden>
      <path fill="#4285F4" d="M21.8 12.2c0-.7-.1-1.3-.2-1.9H12v3.6h5.5a4.7 4.7 0 0 1-2 3.1v2.6h3.2c1.9-1.8 3.1-4.4 3.1-7.4Z" />
      <path fill="#34A853" d="M12 22c2.7 0 5-0.9 6.7-2.4l-3.2-2.6c-.9.6-2 .9-3.5.9-2.7 0-5-1.8-5.8-4.3H2.9v2.7A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.2 13.6a6 6 0 0 1 0-3.2V7.7H2.9a10 10 0 0 0 0 8.6l3.3-2.7Z" />
      <path fill="#EA4335" d="M12 6a5.4 5.4 0 0 1 3.8 1.5l2.8-2.8A9.7 9.7 0 0 0 12 2 10 10 0 0 0 2.9 7.7l3.3 2.7C7 7.8 9.3 6 12 6Z" />
    </svg>
  );
}

export default function LoginPage() {
  const { t } = useI18n();
  const { user, bootstrapping, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const [submitted, setSubmitted] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [needsActivation, setNeedsActivation] = useState(false);
  const [loading, setLoading] = useState(false);
  const [remember, setRemember] = useState(false);

  const { flash } = useFlash();
  const from = useMemo(() => {
    const state: unknown = location.state;
    const value = state && typeof state === 'object' && 'from' in state ? state.from : null;
    return typeof value === 'string' && value ? value : null;
  }, [location.state]);

  /** Same-origin `/api/...` or `VITE_API_URL` — avoids broken links on ecunga.com when env omits API host. */
  function startOAuth() {
    flash(t('shell.comingSoon'), 'ok');
  }

  // OAuth token still occasionally appended to /login (legacy); primary flow uses /auth/callback.
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token');
    if (token) {
      setSession(token, null);
      window.history.replaceState({}, document.title, window.location.pathname);
      const dest =
        from && from.startsWith('/') && !from.startsWith('/login')
          ? from
          : '/app';
      window.location.assign(dest.startsWith('http') ? dest : `${window.location.origin}${dest}`);
    }
  }, [from]);

  useEffect(() => {
    const errParam = searchParams.get('error');
    if (!errParam) return;
    try {
      setError(decodeURIComponent(errParam.replace(/\+/g, ' ')));
    } catch {
      setError(errParam);
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('error');
        return next;
      },
      { replace: true }
    );
  }, [searchParams, setSearchParams]);

  if (bootstrapping) return <p className={styles.wait}>{t('auth.checking')}</p>;
  if (user) return <Navigate to={`/app/${user.role}/dashboard`} replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNeedsActivation(false);
    setSubmitted(true);
    if (!email.trim()) {
      emailInputRef.current?.focus();
      return;
    }
    if (!password) {
      passwordInputRef.current?.focus();
      return;
    }
    setLoading(true);
    try {
      const nextUser = await login({ email, password });
      navigate(from || `/app/${nextUser.role}/dashboard`, { replace: true });
    } catch (err) {
      const body = err instanceof ApiError ? err.body : null;
      if (body?.code === 'PENDING_COMPANY_APPROVAL') {
        setError(body?.error || t('auth.loginPendingCompany'));
        return;
      }
      if (body?.code === 'ACCOUNT_INACTIVE') {
        setError(body?.error || t('auth.accountInactive'));
        return;
      }
      if (body?.code === 'INVITE_ACTIVATION_REQUIRED') {
        setError(body?.error || t('auth.loginInviteSetup'));
        setNeedsActivation(true);
        return;
      }
      const base = body?.error || (err instanceof Error && err.message) || t('auth.loginFail');
      const hint = body?.hint ? ` ${body.hint}` : '';
      setError(`${base}${hint}`);
    } finally {
      setLoading(false);
    }
  }

  const emailMissing = submitted && !email.trim();
  const passwordMissing = submitted && !password;

  return (
    <div className={styles.page}>
      <div className={styles.intro}>
        <h1 className={styles.title}>{t('auth.signInHeading')}</h1>
        <p className={styles.lead}>{t('auth.signInLead')}</p>
      </div>

      {error ? (
        <p className={styles.alert} role="alert">
          {error}
          {needsActivation ? (
            <>
              {' '}
              <Link to="/activate-account" className={styles.alertLink}>
                {t('auth.activateAccountLink')}
              </Link>
            </>
          ) : null}
        </p>
      ) : null}

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <label htmlFor="login-email" className={styles.label}>
            {t('auth.signInEmailLabel')}
          </label>
          <input
            ref={emailInputRef}
            id="login-email"
            className={styles.input}
            type="text"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={t('auth.phEmailOrPhone')}
            aria-invalid={emailMissing || undefined}
            aria-describedby={emailMissing ? 'login-email-error' : undefined}
          />
          {emailMissing ? (
            <p id="login-email-error" className={styles.fieldError}>
              {t('auth.signInEmailRequired')}
            </p>
          ) : null}
        </div>

        <div className={styles.field}>
          <label htmlFor="login-password" className={styles.label}>
            {t('auth.password')}
          </label>
          <div className={styles.inputWrap}>
            <input
              ref={passwordInputRef}
              id="login-password"
              className={`${styles.input} ${styles.inputWithToggle}`}
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={t('auth.signInPasswordPlaceholder')}
              aria-invalid={passwordMissing || undefined}
              aria-describedby={passwordMissing ? 'login-password-error' : undefined}
            />
            <button
              type="button"
              className={styles.toggle}
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              aria-controls="login-password"
            >
              {showPassword ? t('auth.hide') : t('auth.show')}
            </button>
          </div>
          {passwordMissing ? (
            <p id="login-password-error" className={styles.fieldError}>
              {t('auth.signInPasswordRequired')}
            </p>
          ) : null}
        </div>

        <div className={styles.optionsRow}>
          <label className={styles.checkRow}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            <span>{t('auth.signInRemember')}</span>
          </label>
          <Link to="/forgot-password" className={styles.textLink}>
            {t('auth.forgotPassword')}
          </Link>
        </div>

        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={loading} aria-busy={loading || undefined}>
            {loading ? t('auth.signingIn') : t('auth.loginTitle')}
          </button>
          <button type="button" className={styles.outline} onClick={startOAuth}>
            <GoogleIcon />
            {t('auth.continueGoogle')}
          </button>
        </div>
      </form>

      <div className={styles.links}>
        <p>
          {t('auth.noAccount')}{' '}
          <Link to="/register" className={styles.textLink}>
            {t('auth.createAccount')}
          </Link>
        </p>
      </div>
    </div>
  );
}
