import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, type DepartmentChoice } from '../../context/AuthContext.tsx';
import SelectMenu from '../../components/auth/SelectMenu.tsx';
import { useFlash } from '../../context/FlashContext.tsx';
import { ApiError, setSession } from '../../api/client.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
import GoogleIcon from '../../components/auth/GoogleIcon.tsx';
import PasswordInput from '../../components/auth/PasswordInput.tsx';
import styles from '../../components/auth/AuthForm.module.css';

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
  const [error, setError] = useState('');
  const [needsActivation, setNeedsActivation] = useState(false);
  const [loading, setLoading] = useState(false);
  const [remember, setRemember] = useState(false);
  const [departmentChoice, setDepartmentChoice] = useState<DepartmentChoice | null>(null);
  const [departmentId, setDepartmentId] = useState('');
  const [departmentMissing, setDepartmentMissing] = useState(false);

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
      const result = await login({ email, password });
      if ('requiresDepartment' in result) {
        const assigned = result.assignedDepartment.trim().toLowerCase();
        const preselected = result.departments.find((d) => d.name.trim().toLowerCase() === assigned);
        setDepartmentChoice(result);
        setDepartmentId(preselected?.id || '');
        setDepartmentMissing(false);
        return;
      }
      navigate(from || `/app/${result.role}/dashboard`, { replace: true });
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

  async function handleDepartmentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!departmentId) {
      setDepartmentMissing(true);
      return;
    }
    setLoading(true);
    try {
      const result = await login({ email, password, departmentId });
      if ('requiresDepartment' in result) {
        setDepartmentChoice(result);
        return;
      }
      navigate(from || `/app/${result.role}/dashboard`, { replace: true });
    } catch (err) {
      const body = err instanceof ApiError ? err.body : null;
      setError(body?.error || (err instanceof Error && err.message) || t('auth.loginFail'));
    } finally {
      setLoading(false);
    }
  }

  function backToCredentials() {
    setDepartmentChoice(null);
    setDepartmentId('');
    setDepartmentMissing(false);
    setError('');
  }

  const emailMissing = submitted && !email.trim();
  const passwordMissing = submitted && !password;

  if (departmentChoice) {
    const departmentOptions = [
      { value: '', label: t('auth.clerkDepartmentPlaceholder') },
      ...departmentChoice.departments.map((d) => ({
        value: d.id,
        label: d.location ? `${d.name} — ${d.location}` : d.name,
      })),
    ];
    return (
      <div className={styles.page}>
        <div className={styles.intro}>
          <h1 className={styles.title}>{t('auth.clerkDepartmentHeading')}</h1>
          <p className={styles.lead}>
            {departmentChoice.companyName
              ? t('auth.clerkDepartmentLead', { company: departmentChoice.companyName })
              : t('auth.clerkDepartmentLeadNoCompany')}
          </p>
        </div>

        {error ? (
          <p className={styles.alert} role="alert">
            {error}
          </p>
        ) : null}

        <form className={styles.form} onSubmit={handleDepartmentSubmit} noValidate>
          <div className={styles.field}>
            <label id="login-department-label" htmlFor="login-department" className={styles.label}>
              {t('auth.clerkDepartmentLabel')}
            </label>
            <SelectMenu
              id="login-department"
              labelledBy="login-department-label"
              value={departmentId}
              options={departmentOptions}
              onChange={(value) => {
                setDepartmentId(value);
                if (value) setDepartmentMissing(false);
              }}
            />
            {departmentMissing ? (
              <p id="login-department-error" className={styles.fieldError}>
                {t('auth.clerkDepartmentRequired')}
              </p>
            ) : null}
          </div>

          <div className={styles.actions}>
            <button type="submit" className={styles.primary} disabled={loading} aria-busy={loading || undefined}>
              {loading ? t('auth.signingIn') : t('auth.clerkDepartmentContinue')}
            </button>
            <button type="button" className={styles.outline} onClick={backToCredentials} disabled={loading}>
              {t('auth.clerkDepartmentBack')}
            </button>
          </div>
        </form>
      </div>
    );
  }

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
          <PasswordInput
            ref={passwordInputRef}
            id="login-password"
            label={t('auth.password')}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={t('auth.signInPasswordPlaceholder')}
            aria-invalid={passwordMissing || undefined}
            aria-describedby={passwordMissing ? 'login-password-error' : undefined}
          />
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
