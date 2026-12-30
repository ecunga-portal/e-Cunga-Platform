import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import AuthSplitLayout from '../../layouts/AuthSplitLayout.tsx';
import LogoUpload from '../../components/auth/LogoUpload.tsx';
import AuthShowcase from '../../components/auth/AuthShowcase.tsx';
import GoogleButton from '../../components/auth/GoogleButton.tsx';
import GoogleIcon from '../../components/auth/GoogleIcon.tsx';
import PasswordMatch from '../../components/auth/PasswordMatch.tsx';
import PasswordStrength, { passwordMeetsRules } from '../../components/auth/PasswordStrength.tsx';
import SelectMenu from '../../components/auth/SelectMenu.tsx';
import { SIGN_UP_STEPS } from '../../components/auth/SignUpStepper.tsx';
import SignUpPanel from '../../components/auth/SignUpPanel.tsx';
import SignUpProgress from '../../components/auth/SignUpProgress.tsx';
import PasswordInput from '../../components/auth/PasswordInput.tsx';
import styles from '../../components/auth/AuthForm.module.css';
import rp from './RegisterPage.module.css';

/**
 * The four industries an organization can register under. The values are the
 * server's existing labels (server/src/utils/industry.ts), so the API and the
 * dashboards keep working; "Government / NGO" is shown as "Institutions".
 */
const INDUSTRY_VALUES = [
  'Healthcare',
  'Hotel / hospitality',
  'Retail & wholesale',
  'Government / NGO',
] as const;

const INDUSTRY_LABEL_KEY: Record<(typeof INDUSTRY_VALUES)[number], string> = {
  Healthcare: 'healthcare',
  'Hotel / hospitality': 'hotel',
  'Retail & wholesale': 'retail',
  'Government / NGO': 'gov',
};

/** `supervisor` is the organization account; its value is what the API expects. */
const ROLES = [
  { value: 'supervisor', key: 'Org' },
  { value: 'supplier', key: 'Supplier' },
] as const;

interface RegisterForm {
  role: string;
  companyName: string;
  industry: string;
  logo: File | null;
  fullName: string;
  position: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  /** Set after "Sign up with Google": proves the email, and replaces the password. */
  googleToken: string;
}

type FieldName = keyof RegisterForm | 'agree';

/** Fields checked before leaving each step, in on-screen order. */
const STEP_FIELDS: FieldName[][] = [
  ['fullName', 'email', 'password', 'confirmPassword'],
  ['companyName'],
  ['position', 'phone', 'agree'],
];

/** Step 0 is the account screen (/register); the rest are onboarding screens. */
const STEP_PATHS = ['/register', '/register/organization', '/register/about'] as const;

const LAST_STEP = SIGN_UP_STEPS.length - 1;

/** What survives a refresh. Passwords and the logo file never leave memory. */
const DRAFT_KEY = 'ecunga-signup-draft';
const DRAFT_FIELDS = ['role', 'companyName', 'industry', 'fullName', 'position', 'phone', 'email', 'googleToken'] as const;

const EMPTY_FORM: RegisterForm = {
  role: 'supervisor',
  companyName: '',
  industry: INDUSTRY_VALUES[0],
  logo: null,
  fullName: '',
  position: '',
  phone: '',
  email: '',
  password: '',
  confirmPassword: '',
  googleToken: '',
};

function loadDraft(): RegisterForm {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || '{}') as Partial<Record<string, unknown>>;
    const draft = { ...EMPTY_FORM };
    for (const key of DRAFT_FIELDS) {
      if (typeof saved[key] === 'string') draft[key] = saved[key];
    }
    // A draft from before the list changed may hold an industry we no longer offer.
    if (!(INDUSTRY_VALUES as readonly string[]).includes(draft.industry)) draft.industry = INDUSTRY_VALUES[0];
    return draft;
  } catch {
    return { ...EMPTY_FORM };
  }
}

export default function RegisterPage() {
  const { t } = useI18n();
  const { user, bootstrapping, register } = useAuth();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const step = Math.max(0, STEP_PATHS.findIndex((path) => path === pathname.replace(/\/$/, '')));
  const [form, setForm] = useState<RegisterForm>(loadDraft);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // Landing page links can preselect an industry (/register?industry=lab)
  // or the supplier account type (/register?as=supplier).
  useEffect(() => {
    const params = new URLSearchParams(search);
    const ind = params.get('industry');
    const match = INDUSTRY_VALUES.find((v) => INDUSTRY_LABEL_KEY[v] === ind);
    if (match) setForm((prev) => ({ ...prev, industry: match }));
    if (params.get('as') === 'supplier') setForm((prev) => ({ ...prev, role: 'supplier' }));

    // Back from Google with no account yet (see server finishOAuth): the name and verified
    // email are filled in and there is no password to choose, so go straight to onboarding.
    const googleToken = params.get('google');
    if (googleToken) {
      setForm((prev) => ({
        ...prev,
        googleToken,
        fullName: params.get('name') || prev.fullName,
        email: params.get('email') || prev.email,
        password: '',
        confirmPassword: '',
      }));
      navigate(STEP_PATHS[1], { replace: true });
    }
  }, [search, navigate]);

  // Keep a draft so a refresh mid-way doesn't lose what was typed.
  useEffect(() => {
    if (pendingNotice) return;
    const draft = Object.fromEntries(DRAFT_FIELDS.map((key) => [key, form[key]]));
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [form, pendingNotice]);

  // Move focus to the new step's heading so screen readers announce it.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    titleRef.current?.focus();
  }, [step, pendingNotice]);

  if (user && !bootstrapping && !pendingNotice) return <Navigate to={`/app/${user.role}/dashboard`} replace />;

  function update<K extends keyof RegisterForm>(name: K, value: RegisterForm[K]) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  const fieldErrors: Partial<Record<FieldName, string>> = {
    companyName: form.companyName.trim() ? undefined : t('auth.signUpCompanyRequired'),
    fullName: form.fullName.trim() ? undefined : t('auth.signUpFullNameRequired'),
    position: form.position.trim() ? undefined : t('auth.signUpPositionRequired'),
    phone: form.phone.trim() ? undefined : t('auth.signUpPhoneRequired'),
    email: form.email.trim() ? undefined : t('auth.signInEmailRequired'),
    password: form.googleToken
      ? undefined
      : !form.password
      ? t('auth.signUpPasswordRequired')
      : passwordMeetsRules(form.password)
        ? undefined
        : t('auth.signUpPasswordWeak'),
    confirmPassword: form.googleToken
      ? undefined
      : !form.confirmPassword
      ? t('auth.signUpConfirmRequired')
      : form.confirmPassword !== form.password
        ? t('auth.pwdMismatch')
        : undefined,
    agree: agree ? undefined : t('auth.agreeRequired'),
  };
  const errorFor = (name: FieldName) => (showErrors ? fieldErrors[name] : undefined);

  // Onboarding URLs only work once the earlier steps are filled in (after a refresh
  // the passwords are gone, so this sends people back to the account screen).
  const firstIncomplete = STEP_FIELDS.slice(0, step).findIndex((fields) => fields.some((name) => fieldErrors[name]));
  if (!pendingNotice && firstIncomplete !== -1) return <Navigate to={STEP_PATHS[firstIncomplete]} replace />;

  function goTo(next: number) {
    setShowErrors(false);
    setError('');
    navigate(STEP_PATHS[next]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const firstInvalid = STEP_FIELDS[step].find((name) => fieldErrors[name]);
    if (firstInvalid) {
      setShowErrors(true);
      document.getElementById(`signup-${firstInvalid}`)?.focus();
      return;
    }
    if (step < LAST_STEP) {
      goTo(step + 1);
      return;
    }

    setError('');
    setLoading(true);
    setUploadPercent(0);
    try {
      const result = await register({
        companyName: form.companyName.trim(),
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        password: form.googleToken ? undefined : form.password,
        googleToken: form.googleToken || undefined,
        role: form.role,
        industry: form.industry,
        position: form.position.trim(),
        phone: form.phone.trim(),
        logo: form.logo,
        location: form.role === 'supplier' ? 'Rwanda' : '', // Default location for suppliers
      }, { onUploadProgress: setUploadPercent });
      sessionStorage.removeItem(DRAFT_KEY);
      if ('pendingApproval' in result) {
        setPendingNotice(result.message || t('auth.signInAfterApproval'));
        return;
      }
      navigate(`/app/${result.role}/dashboard`, { replace: true });
    } catch (err) {
      // An expired Google sign-up falls back to choosing a password (the account screen).
      if (err instanceof ApiError && err.body?.code === 'GOOGLE_SIGNUP_EXPIRED') update('googleToken', '');
      setError((err instanceof ApiError && err.body?.error) || (err instanceof Error && err.message) || t('auth.registerFail'));
    } finally {
      setLoading(false);
    }
  }

  const stepId = SIGN_UP_STEPS[step];
  const industryOptions = INDUSTRY_VALUES.map((value) => ({
    value,
    label: t(`auth.industryLabels.${INDUSTRY_LABEL_KEY[value]}`),
  }));
  const passwordsMatch = Boolean(form.confirmPassword) && form.confirmPassword === form.password;

  function fieldProps(name: FieldName) {
    const message = errorFor(name);
    return {
      id: `signup-${name}`,
      'aria-invalid': message ? true : undefined,
      'aria-describedby': message ? `signup-${name}-error` : undefined,
    };
  }

  function fieldError(name: FieldName) {
    const message = errorFor(name);
    return message ? (
      <p id={`signup-${name}-error`} className={styles.fieldError}>
        {message}
      </p>
    ) : null;
  }

  const content = bootstrapping ? (
    <p className={styles.wait}>{t('auth.checking')}</p>
  ) : pendingNotice ? (
    <div className={styles.page}>
      <div className={rp.successIcon} aria-hidden>
        <svg viewBox="0 0 24 24" width={24} height={24} fill="none">
          <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div className={styles.intro}>
        <h1 ref={titleRef} tabIndex={-1} className={styles.title}>
          {t('auth.registrationSubmitted')}
        </h1>
        <p className={styles.lead}>{pendingNotice}</p>
      </div>
      <Link to="/login" className={styles.primary}>
        {t('auth.backLogin')}
      </Link>
    </div>
  ) : (
    <div className={styles.page}>
      <SignUpProgress current={step} total={SIGN_UP_STEPS.length} />
      <div className={styles.intro}>
        <h1 ref={titleRef} tabIndex={-1} className={styles.title}>
          {t(`auth.signUpStep_${stepId}_heading`)}
        </h1>
        <p className={styles.lead}>{t(`auth.signUpStep_${stepId}_lead`)}</p>
      </div>

      {error ? (
        <p className={styles.alert} role="alert">
          {error}
        </p>
      ) : null}

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        {step === 0 ? (
          <>
            <div className={styles.field}>
              <label htmlFor="signup-fullName" className={styles.label}>
                {t('auth.signUpFullName')}
              </label>
              <input
                {...fieldProps('fullName')}
                className={styles.input}
                type="text"
                autoComplete="name"
                value={form.fullName}
                onChange={(e) => update('fullName', e.target.value)}
                placeholder={t('auth.signUpFullNamePlaceholder')}
              />
              {fieldError('fullName')}
            </div>

            <div className={styles.field}>
              <label htmlFor="signup-email" className={styles.label}>
                {t('auth.signInEmailLabel')}
              </label>
              <input
                {...fieldProps('email')}
                className={form.googleToken ? `${styles.input} ${rp.locked}` : styles.input}
                type="text"
                autoComplete="username"
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                placeholder={t('auth.phEmailOrPhone')}
                readOnly={Boolean(form.googleToken)}
              />
              {fieldError('email')}
            </div>

            {form.googleToken ? (
              <p className={rp.googleNote}>
                <GoogleIcon />
                <span>
                  {t('auth.signUpGoogleNote')}{' '}
                  <button type="button" className={`${styles.textLink} ${rp.linkButton}`} onClick={() => update('googleToken', '')}>
                    {t('auth.signUpUsePassword')}
                  </button>
                </span>
              </p>
            ) : (
            <>
            <div className={styles.field}>
              <label htmlFor="signup-password" className={styles.label}>
                {t('auth.password')}
              </label>
              <PasswordInput
                {...fieldProps('password')}
                label={t('auth.password')}
                aria-describedby={errorFor('password') ? 'signup-password-error signup-password-strength' : 'signup-password-strength'}
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                placeholder={t('auth.phPwd')}
              />
              {fieldError('password')}
              <PasswordStrength id="signup-password-strength" password={form.password} />
            </div>

            <div className={styles.field}>
              <label htmlFor="signup-confirmPassword" className={styles.label}>
                {t('auth.confirmPassword')}
              </label>
              <PasswordInput
                {...fieldProps('confirmPassword')}
                label={t('auth.confirmPassword')}
                aria-describedby={
                  errorFor('confirmPassword')
                    ? 'signup-confirmPassword-error'
                    : form.confirmPassword
                      ? 'signup-confirm-match'
                      : undefined
                }
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={(e) => update('confirmPassword', e.target.value)}
                placeholder={t('auth.phRepeat')}
              />
              {/* Status from the first character: neutral "don't match" (like an unticked
                  checklist item) until it turns green. Red only after Create account. */}
              {fieldError('confirmPassword') ??
                (form.confirmPassword ? (
                  <PasswordMatch id="signup-confirm-match" matches={passwordsMatch} />
                ) : null)}
            </div>
            </>
            )}

          </>
        ) : null}

        {step === 1 ? (
          <>
            <fieldset className={rp.fieldset}>
              <legend className={styles.label}>{t('auth.signUpAccountType')}</legend>
              <div className={rp.roles}>
                {ROLES.map(({ value, key }) => (
                  <label key={value} className={rp.role}>
                    <input
                      type="radio"
                      name="role"
                      value={value}
                      checked={form.role === value}
                      onChange={() => update('role', value)}
                      className={rp.roleInput}
                    />
                    <span className={rp.roleTitle}>{t(`auth.signUpRole${key}`)}</span>
                    <span className={rp.roleText}>{t(`auth.signUpRole${key}Text`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className={styles.field}>
              <label htmlFor="signup-companyName" className={styles.label}>
                {t('auth.company')}
              </label>
              <input
                {...fieldProps('companyName')}
                className={styles.input}
                type="text"
                autoComplete="organization"
                value={form.companyName}
                onChange={(e) => update('companyName', e.target.value)}
                placeholder={t('auth.phCompany')}
              />
              {fieldError('companyName')}
            </div>

            <div className={styles.field}>
              <span id="signup-industry-label" className={styles.label}>
                {t('auth.industry')}
              </span>
              <SelectMenu
                id="signup-industry"
                labelledBy="signup-industry-label"
                value={form.industry}
                options={industryOptions}
                onChange={(value) => update('industry', value)}
              />
            </div>

            <div className={styles.field}>
              <span id="signup-logo-label" className={styles.label}>
                {t('auth.signUpLogo')} <span className={rp.optional}>{t('auth.signUpOptional')}</span>
              </span>
              <LogoUpload
                id="signup-logo"
                labelledBy="signup-logo-label"
                file={form.logo}
                preview={logoPreview}
                onChange={(file, preview) => {
                  update('logo', file);
                  setLogoPreview(preview);
                }}
              />
            </div>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <div className={styles.field}>
              <label htmlFor="signup-position" className={styles.label}>
                {t('auth.signUpPosition')}
              </label>
              <input
                {...fieldProps('position')}
                className={styles.input}
                type="text"
                autoComplete="organization-title"
                value={form.position}
                onChange={(e) => update('position', e.target.value)}
                placeholder={t('auth.phPosition')}
              />
              {fieldError('position')}
            </div>

            <div className={styles.field}>
              <label htmlFor="signup-phone" className={styles.label}>
                {t('auth.phoneLabel')}
              </label>
              <input
                {...fieldProps('phone')}
                className={styles.input}
                type="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => update('phone', e.target.value)}
                placeholder="+250..."
              />
              {fieldError('phone')}
            </div>

            <div className={styles.field}>
              <label className={styles.checkRow}>
                <input
                  {...fieldProps('agree')}
                  type="checkbox"
                  className={styles.checkbox}
                  checked={agree}
                  onChange={(e) => setAgree(e.target.checked)}
                />
                <span>
                  {t('auth.signUpAgreePrefix')}{' '}
                  <Link to="/terms" className={styles.textLink} target="_blank">
                    {t('auth.signUpTerms')}
                  </Link>{' '}
                  {t('auth.signUpAnd')}{' '}
                  <Link to="/privacy" className={styles.textLink} target="_blank">
                    {t('auth.signUpPrivacy')}
                  </Link>
                </span>
              </label>
              {fieldError('agree')}
            </div>
          </>
        ) : null}

        {loading && form.logo ? (
          <div className={rp.uploadStatus} role="status">
            {logoPreview ? <img src={logoPreview} alt="" className={rp.uploadThumb} /> : null}
            <span className={rp.uploadBody}>
              <span className={rp.uploadRow}>
                <span className={rp.uploadName}>
                  {uploadPercent < 100 ? t('auth.signUpUploadingLogo') : t('auth.signUpCreatingAccount')}
                </span>
                <span className={rp.uploadPercent}>{uploadPercent}%</span>
              </span>
              <progress className={rp.uploadBar} value={uploadPercent} max={100} aria-label={t('auth.signUpUploadingLogo')} />
            </span>
          </div>
        ) : null}

        {step === 0 ? (
          <div className={styles.actions}>
            <button type="submit" className={styles.primary}>
              {t('auth.signUpGetStarted')}
            </button>
            {/* Google signs existing accounts in; for a new email it comes back here with the name
                and email filled in and skips the password (see the `google` param above). */}
            {form.googleToken ? null : (
              <GoogleButton label={t('auth.signUpGoogle')} />
            )}
          </div>
        ) : (
          <div className={rp.stepActions}>
            <button type="button" className={`${styles.outline} ${rp.back}`} onClick={() => goTo(step - 1)}>
              {t('auth.signUpBack')}
            </button>
            <button type="submit" className={styles.primary} disabled={loading} aria-busy={loading || undefined}>
              {step < LAST_STEP
                ? t('auth.signUpContinue')
                : loading
                  ? t(form.logo ? 'auth.signUpCreatingWithLogo' : 'auth.creating')
                  : t('auth.createWorkspace')}
            </button>
          </div>
        )}
      </form>

      {step === 0 ? (
        <div className={styles.links}>
          <p>
            {t('auth.haveAccount')}{' '}
            <Link to="/login" className={styles.textLink}>
              {t('auth.signInLink')}
            </Link>
          </p>
        </div>
      ) : null}
    </div>
  );

  // Account screen: form + the sign-in showcase panel. Onboarding: form + a
  // panel listing the steps ("Account" already done) and what happens next.
  if (step === 0 && !pendingNotice) {
    return (
      <AuthSplitLayout aside={<AuthShowcase />}>
        <Fragment key={step}>{content}</Fragment>
      </AuthSplitLayout>
    );
  }

  const shownStep = pendingNotice ? SIGN_UP_STEPS.length : step;

  return (
    <AuthSplitLayout aside={<SignUpPanel current={shownStep} onSelect={pendingNotice || loading ? undefined : goTo} />}>
      {/* Keyed by step so each screen plays the entrance animation. */}
      <Fragment key={pendingNotice ? 'done' : step}>{content}</Fragment>
    </AuthSplitLayout>
  );
}
