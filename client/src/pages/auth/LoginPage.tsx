import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, type DepartmentChoice } from '../../context/AuthContext.tsx';
import SelectMenu from '../../components/auth/SelectMenu.tsx';
import { ApiError, setSession } from '../../api/client.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
import GoogleButton from '../../components/auth/GoogleButton.tsx';
import PasswordInput from '../../components/auth/PasswordInput.tsx';
import styles from '../../components/auth/AuthForm.module.css';
import lp from './LoginPage.module.css';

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
  // The clerk said they're in another department today: show the list instead of the question.
  const [pickingOther, setPickingOther] = useState(false);
  // A clerk back from Google (see OAuthCallbackPage): this token stands in for email and password.
  const [departmentToken, setDepartmentToken] = useState(() => {
    const state: unknown = location.state;
    const value = state && typeof state === 'object' && 'departmentToken' in state ? state.departmentToken : null;
    return typeof value === 'string' ? value : '';
  });
  const [resolvingGoogle, setResolvingGoogle] = useState(Boolean(departmentToken));

  const from = useMemo(() => {
    const state: unknown = location.state;
    const value = state && typeof state === 'object' && 'from' in state ? state.from : null;
    return typeof value === 'string' && value ? value : null;
  }, [location.state]);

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

  // Load the clerk's departments once, and drop the token from history so Back doesn't reuse it.
  useEffect(() => {
    if (!resolvingGoogle) return;
    let cancelled = false;
    navigate('/login', { replace: true, state: null });
    login({ departmentToken })
      .then((result) => {
        if (cancelled) return;
        if ('requiresDepartment' in result) showDepartmentChoice(result);
        else navigate(`/app/${result.role}/dashboard`, { replace: true });
      })
      .catch((err) => {
        if (cancelled) return;
        const body = err instanceof ApiError ? err.body : null;
        setDepartmentToken('');
        setError(body?.error || t('auth.loginFail'));
      })
      .finally(() => {
        if (!cancelled) setResolvingGoogle(false);
      });
    return () => {
      cancelled = true;
    };
  }, [resolvingGoogle, departmentToken, login, navigate, t]);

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
  if (resolvingGoogle) return <p className={styles.wait}>{t('auth.oauthSigningIn')}</p>;

  /** Opens the department step: first the question about the usual department, when the clerk has one. */
  function showDepartmentChoice(choice: DepartmentChoice) {
    setDepartmentChoice(choice);
    setDepartmentId('');
    setDepartmentMissing(false);
    setPickingOther(false);
  }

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
        showDepartmentChoice(result);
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
    if (!departmentId) {
      setError('');
      setDepartmentMissing(true);
      return;
    }
    await submitDepartment(departmentId);
  }

  async function submitDepartment(departmentId: string) {
    setError('');
    setLoading(true);
    try {
      const result = await login(
        departmentToken ? { departmentToken, departmentId } : { email, password, departmentId },
      );
      if ('requiresDepartment' in result) {
        showDepartmentChoice(result);
        return;
      }
      navigate(from || `/app/${result.role}/dashboard`, { replace: true });
    } catch (err) {
      const body = err instanceof ApiError ? err.body : null;
      if (body?.code === 'GOOGLE_SIGNIN_EXPIRED') backToCredentials();
      setError(body?.error || (err instanceof Error && err.message) || t('auth.loginFail'));
    } finally {
      setLoading(false);
    }
  }

  function backToCredentials() {
    setDepartmentChoice(null);
    setDepartmentId('');
    setDepartmentMissing(false);
    setPickingOther(false);
    setDepartmentToken('');
    setError('');
  }

  const emailMissing = submitted && !email.trim();
  const passwordMissing = submitted && !password;

  if (departmentChoice) {
    const assigned = departmentChoice.assignedDepartment.trim().toLowerCase();
    const usual = departmentChoice.departments.find((d) => d.name.trim().toLowerCase() === assigned);
    const company = departmentChoice.companyName;

    const alert = error ? (
      <p className={styles.alert} role="alert">
        {error}
      </p>
    ) : null;

    // Most days the clerk works in their usual department: one click. The list is for days they were moved.
    if (usual && !pickingOther) {
      return (
        <div className={styles.page}>
          <div className={styles.intro}>
            <h1 className={styles.title}>{t('auth.clerkUsualHeading', { department: usual.name })}</h1>
            <p className={styles.lead}>
              {company
                ? t('auth.clerkUsualLead', { department: usual.name, company })
                : t('auth.clerkUsualLeadNoCompany', { department: usual.name })}
            </p>
          </div>

          {alert}

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              onClick={() => submitDepartment(usual.id)}
              disabled={loading}
              aria-busy={loading || undefined}
            >
              {loading ? t('auth.signingIn') : t('auth.clerkUsualContinue', { department: usual.name })}
            </button>
            <button
              type="button"
              className={styles.outline}
              onClick={() => {
                setError('');
                setPickingOther(true);
              }}
              disabled={loading}
            >
              {t('auth.clerkUsualOther')}
            </button>
          </div>

          <button type="button" className={`${styles.backLink} ${lp.backButton}`} onClick={backToCredentials}>
            <span aria-hidden>←</span> {t('auth.clerkDepartmentBack')}
          </button>
        </div>
      );
    }

    // Moved for today: the usual department isn't in the list (it has its own button on the question).
    const departmentOptions = [
      { value: '', label: t('auth.clerkDepartmentPlaceholder') },
      ...departmentChoice.departments
        .filter((d) => !pickingOther || d.id !== usual?.id)
        .map((d) => ({
          value: d.id,
          label: d.location ? `${d.name} — ${d.location}` : d.name,
        })),
    ];
    return (
      <div className={styles.page}>
        <div className={styles.intro}>
          <h1 className={styles.title}>{t('auth.clerkDepartmentHeading')}</h1>
          <p className={styles.lead}>
            {company ? t('auth.clerkDepartmentLead', { company }) : t('auth.clerkDepartmentLeadNoCompany')}
          </p>
        </div>

        {alert}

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
            {pickingOther ? (
              <button
                type="button"
                className={styles.outline}
                onClick={() => {
                  setError('');
                  setDepartmentId('');
                  setDepartmentMissing(false);
                  setPickingOther(false);
                }}
                disabled={loading}
              >
                {t('auth.clerkDepartmentBackToUsual')}
              </button>
            ) : (
              <button type="button" className={styles.outline} onClick={backToCredentials} disabled={loading}>
                {t('auth.clerkDepartmentBack')}
              </button>
            )}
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
          {/* New Google emails come back on sign-up, with the name and email filled in. */}
          <GoogleButton label={t('auth.continueGoogle')} />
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
