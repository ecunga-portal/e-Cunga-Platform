import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useMatch, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { useFlash } from '../../context/FlashContext.tsx';
import { useI18n, type Translate } from '../../i18n/I18nContext.tsx';
import { notificationsForRole, usePortalData, type PortalWorkspaceState } from '../../context/PortalStateContext.tsx';
import { ROLE_LABELS } from '../../constants/rbac.ts';
import { ApiError, apiUploadMedia } from '../../api/client.ts';
import type { SessionUser } from '../../types/user.ts';
import { PageIntro, formatDateTime } from './roleUi.tsx';
import { cleanRemoteLogoUrl, resolveWorkspaceAvatarUrl } from '../../utils/workspaceBranding.ts';
import { InventoryFilterSelect } from '../../components/InventoryFilterSelect.tsx';
import ui from './DashboardUi.module.css';
import PasswordEyeIcon from '../../components/PasswordEyeIcon.tsx';

const TIMEZONE_OPTIONS = [
  { value: 'Africa/Kigali', label: 'Rwanda (CAT)' },
  { value: 'Africa/Nairobi', label: 'Kenya / Tanzania (EAT)' },
  { value: 'Africa/Lagos', label: 'West Africa (WAT)' },
  { value: 'Africa/Johannesburg', label: 'South Africa (SAST)' },
  { value: 'Europe/London', label: 'United Kingdom' },
  { value: 'Europe/Paris', label: 'Central Europe' },
  { value: 'America/New_York', label: 'US Eastern' },
  { value: 'UTC', label: 'UTC' },
];

/** `error` from an API error body, if any. */
function apiErrorField(err: unknown): string | undefined {
  return err instanceof ApiError ? err.body?.error : undefined;
}

/** API error text, else the thrown Error's message. */
function errorText(err: unknown): string | undefined {
  return apiErrorField(err) || (err instanceof Error ? err.message : undefined);
}

function severityLabel(sev: unknown, t: Translate) {
  const s = String(sev || '').toLowerCase();
  if (s === 'ok') return t('accountPages.severityOk');
  if (s === 'warn') return t('accountPages.severityWarn');
  if (s === 'bad') return t('accountPages.severityBad');
  return t('accountPages.severityNeutral');
}

function severityBadgeClass(sev: unknown) {
  const s = String(sev || '').toLowerCase();
  if (s === 'ok') return ui.badgeOk;
  if (s === 'warn') return ui.badgeWarn;
  if (s === 'bad') return ui.badgeBad;
  return ui.badgeNeutral;
}

interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}

export function Toggle({ checked, onChange, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={checked ? ui.adminSettingsToggleActive : ui.adminSettingsToggle}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

/** Shared password change card with mandatory 6-digit OTP verification (all roles). */
export function PortalPasswordChangeForm() {
  const { t } = useI18n();
  const { showFlash } = useFlash();
  const { user, changePassword, requestPasswordOtp } = useAuth();

  // Step: 'form' | 'otp'
  const [step, setStep] = useState('form');

  // Form fields
  const [currentPw, setCurrentPw] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  // OTP
  const [otp, setOtp] = useState('');
  const [otpHint, setOtpHint] = useState('');
  const [otpTimer, setOtpTimer] = useState(0); // countdown seconds

  // Status
  const [saving, setSaving] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  // Countdown ticker
  useEffect(() => {
    if (otpTimer <= 0) return;
    const id = setInterval(() => setOtpTimer((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [otpTimer]);

  const maskedEmail = useMemo(() => {
    const email = user?.email || '';
    return email.replace(/(.{2}).*@/, '$1***@');
  }, [user?.email]);

  // Step 1: validate form fields and send OTP
  const handleRequestOtp = useCallback(async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPwErr(null);
    setPwMsg(null);
    if (!currentPw) { setPwErr('Current password is required.'); return; }
    if (nextPw.length < 8) { setPwErr('New password must be at least 8 characters.'); return; }
    if (nextPw === currentPw) { setPwErr('New password must be different from your current password.'); return; }
    if (nextPw !== confirmPw) { setPwErr(t('accountPages.passwordMismatch')); return; }

    setSendingOtp(true);
    showFlash('Sending verification code…', 'loading');
    try {
      const res = await requestPasswordOtp({ currentPassword: currentPw, newPassword: nextPw });
      setOtpHint(res?.message || `A verification code was sent to ${maskedEmail}.`);
      setStep('otp');
      setOtp('');
      setOtpTimer(90); // 90-second resend cooldown
      showFlash('Verification code sent — check your email.', 'ok');
    } catch (err) {
      const msg = errorText(err) || 'Could not send verification code.';
      setPwErr(msg);
      showFlash(msg, 'error');
    } finally {
      setSendingOtp(false);
    }
  }, [currentPw, nextPw, confirmPw, requestPasswordOtp, maskedEmail, t, showFlash]);

  // Step 2: submit with OTP
  const handleSubmitWithOtp = useCallback(async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPwErr(null);
    if (otp.length !== 6) { setPwErr('Enter the 6-digit code sent to your email.'); return; }

    setSaving(true);
    showFlash(t('accountPages.changingPassword'), 'loading');
    try {
      await changePassword({ currentPassword: currentPw, newPassword: nextPw, otp });
      const okMsg = t('accountPages.passwordChanged');
      setPwMsg(okMsg);
      showFlash(okMsg, 'ok');
      // Reset everything
      setStep('form');
      setCurrentPw(''); setNextPw(''); setConfirmPw('');
      setOtp(''); setOtpHint(''); setOtpTimer(0);
      setShowCurrentPw(false); setShowNewPw(false); setShowConfirmPw(false);
    } catch (err) {
      const msg = errorText(err) || t('accountPages.passwordChangeError');
      setPwErr(msg);
      showFlash(msg, 'error');
    } finally {
      setSaving(false);
    }
  }, [otp, currentPw, nextPw, changePassword, t, showFlash]);

  const handleResendOtp = useCallback(async () => {
    if (otpTimer > 0) return;
    setSendingOtp(true);
    try {
      const res = await requestPasswordOtp({ currentPassword: currentPw, newPassword: nextPw });
      setOtpHint(res?.message || `A new code was sent to ${maskedEmail}.`);
      setOtp('');
      setOtpTimer(90);
      showFlash('New verification code sent.', 'ok');
    } catch (err) {
      showFlash(apiErrorField(err) || 'Could not resend code.', 'error');
    } finally {
      setSendingOtp(false);
    }
  }, [otpTimer, requestPasswordOtp, maskedEmail, showFlash, currentPw, nextPw]);

  return (
    <div className={ui.adminSettingsCard}>
      <h2 className={ui.adminSettingsSecurityTitle}>{t('accountPages.changePasswordCardTitle')}</h2>
      <p className={ui.adminSettingsSecurityMeta}>{t('accountPages.changePasswordCardLead')}</p>

      {/* ── Step 1: password fields ─────────────────────────────────── */}
      {step === 'form' && (
        <form onSubmit={handleRequestOtp}>
          <div className={ui.adminSettingsFormGrid} style={{ marginTop: '0.75rem' }}>
            <label className={`${ui.adminSettingsField} ${ui.adminSettingsFieldWide}`}>
              <span>{t('accountPages.currentPasswordLabel')}</span>
              <div className={ui.adminSettingsPasswordWrap}>
                <input
                  className={`${ui.adminSettingsInput} ${ui.adminSettingsInputWithToggle}`}
                  type={showCurrentPw ? 'text' : 'password'}
                  value={currentPw}
                  onChange={(ev) => setCurrentPw(ev.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button type="button" className={ui.adminSettingsTogglePw} onClick={() => setShowCurrentPw((v) => !v)} aria-label={showCurrentPw ? t('auth.hidePassword') : t('auth.showPassword')}>
                  <PasswordEyeIcon open={showCurrentPw} size={18} className={ui.adminSettingsEyeSvg} />
                </button>
              </div>
            </label>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.newPasswordLabel')}</span>
              <div className={ui.adminSettingsPasswordWrap}>
                <input
                  className={`${ui.adminSettingsInput} ${ui.adminSettingsInputWithToggle}`}
                  type={showNewPw ? 'text' : 'password'}
                  value={nextPw}
                  onChange={(ev) => setNextPw(ev.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                <button type="button" className={ui.adminSettingsTogglePw} onClick={() => setShowNewPw((v) => !v)} aria-label={showNewPw ? t('auth.hidePassword') : t('auth.showPassword')}>
                  <PasswordEyeIcon open={showNewPw} size={18} className={ui.adminSettingsEyeSvg} />
                </button>
              </div>
            </label>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.confirmPasswordLabel')}</span>
              <div className={ui.adminSettingsPasswordWrap}>
                <input
                  className={`${ui.adminSettingsInput} ${ui.adminSettingsInputWithToggle}`}
                  type={showConfirmPw ? 'text' : 'password'}
                  value={confirmPw}
                  onChange={(ev) => setConfirmPw(ev.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                <button type="button" className={ui.adminSettingsTogglePw} onClick={() => setShowConfirmPw((v) => !v)} aria-label={showConfirmPw ? t('auth.hidePassword') : t('auth.showPassword')}>
                  <PasswordEyeIcon open={showConfirmPw} size={18} className={ui.adminSettingsEyeSvg} />
                </button>
              </div>
            </label>
          </div>
          {pwErr && <p className={ui.adminSettingsProfileMeta} style={{ color: 'var(--ec-danger,#b42318)', marginTop: '0.5rem' }}>{pwErr}</p>}
          {pwMsg && <p className={ui.adminSettingsProfileMeta} style={{ color: 'var(--ec-ok,#3f6212)', marginTop: '0.5rem' }}>{pwMsg}</p>}
          <div style={{ marginTop: '0.85rem', display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
            <button type="submit" className={ui.adminSettingsPrimaryBtn} disabled={sendingOtp}>
              {sendingOtp ? 'Sending verification code…' : t('accountPages.changePasswordBtn')}
            </button>
            <Link to="/forgot-password" className={ui.adminSettingsGhostBtn} style={{ textDecoration: 'none' }}>
              {t('accountPages.resetPasswordLink')}
            </Link>
          </div>
        </form>
      )}

      {/* ── Step 2: OTP entry ──────────────────────────────────────── */}
      {step === 'otp' && (
        <form onSubmit={handleSubmitWithOtp}>
          {/* Security badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.85rem 1rem', margin: '0.85rem 0', background: 'color-mix(in srgb, var(--ec-primary) 5%, var(--ec-surface))', border: '1px solid color-mix(in srgb, var(--ec-primary) 20%, transparent)', borderRadius: '0.65rem' }}>
            <span style={{ fontSize: '1.4rem', flexShrink: 0 }}>🔐</span>
            <div>
              <p style={{ margin: 0, fontWeight: 700, fontSize: '0.88rem', color: 'var(--ec-text)' }}>Check your email to confirm</p>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.78rem', color: 'var(--ec-muted)' }}>
                {otpHint || `A 6-digit verification code was sent to ${maskedEmail}. Enter it below to complete your password update.`}
              </p>
            </div>
          </div>

          {/* OTP input */}
          <div style={{ marginBottom: '1rem' }}>
            <label className={ui.adminSettingsField} style={{ display: 'block' }}>
              <span style={{ fontWeight: 700, fontSize: '0.82rem', display: 'block', marginBottom: '0.45rem' }}>6-digit verification code</span>
              <input
                className={ui.adminSettingsInput}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="one-time-code"
                autoFocus
                placeholder="— — — — — —"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                style={{ letterSpacing: '0.35em', fontSize: '1.35rem', fontWeight: 800, textAlign: 'center', maxWidth: '200px' }}
                required
              />
            </label>
            <p style={{ margin: '0.4rem 0 0', fontSize: '0.73rem', color: 'var(--ec-muted)' }}>
              Code expires in 15 minutes.{' '}
              {otpTimer > 0
                ? <span>Resend available in <strong>{otpTimer}s</strong>.</span>
                : <button type="button" onClick={handleResendOtp} disabled={sendingOtp} style={{ background: 'none', border: 'none', color: 'var(--ec-primary)', fontWeight: 700, cursor: 'pointer', padding: 0, font: 'inherit', fontSize: '0.73rem' }}>{sendingOtp ? 'Sending…' : 'Resend code'}</button>
              }
            </p>
          </div>

          {pwErr && <p className={ui.adminSettingsProfileMeta} style={{ color: 'var(--ec-danger,#b42318)', marginBottom: '0.5rem' }}>{pwErr}</p>}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
            <button type="submit" className={ui.adminSettingsPrimaryBtn} disabled={saving || otp.length !== 6}>
              {saving ? t('accountPages.changingPassword') : 'Confirm & update password'}
            </button>
            <button type="button" className={ui.adminSettingsGhostBtn} onClick={() => { setStep('form'); setPwErr(null); setOtp(''); }}>
              ← Back
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Email / security / product notification toggles + save. */
export function PortalNotificationPrefsCard() {
  const { t } = useI18n();
  const { showFlash } = useFlash();
  const { user, updateProfile } = useAuth();
  const { refreshPortalState } = usePortalData();
  const [digest, setDigest] = useState(true);
  const [security, setSecurity] = useState(true);
  const [product, setProduct] = useState(false);
  const [workflow, setWorkflow] = useState(true);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState<string | null>(null);
  const [prefsErr, setPrefsErr] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setDigest(user.notifyEmailDigest !== false);
    setSecurity(user.notifySecurityAlerts !== false);
    setProduct(Boolean(user.notifyProductUpdates));
    setWorkflow(user.notifyWorkflowEmails !== false);
  }, [user]);

  const savePrefs = useCallback(async () => {
    setPrefsErr(null);
    setPrefsMsg(null);
    setPrefsSaving(true);
    showFlash(t('accountPages.saving'), 'loading');
    try {
      await updateProfile({
        notifyEmailDigest: digest,
        notifySecurityAlerts: security,
        notifyProductUpdates: product,
        notifyWorkflowEmails: workflow,
      });
      await refreshPortalState();
      const okMsg = t('accountPages.prefsSaved');
      setPrefsMsg(okMsg);
      showFlash(okMsg, 'ok');
    } catch (err) {
      const errMsg = errorText(err) || t('accountPages.prefsSaveError');
      setPrefsErr(errMsg);
      showFlash(errMsg, 'error');
    } finally {
      setPrefsSaving(false);
    }
  }, [digest, security, product, workflow, updateProfile, refreshPortalState, t, showFlash]);

  return (
    <div className={ui.adminSettingsCard}>
      <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.notificationPrefsTitle')}</h2>
      <p className={ui.adminSettingsProfileMeta}>{t('accountPages.notificationPrefsLead')}</p>
      <div className={ui.adminSettingsToggleRow} style={{ marginTop: '0.85rem' }}>
        <div>
          <p className={ui.adminSettingsThresholdTitle}>{t('accountPages.notifyDigestLabel')}</p>
          <p className={ui.adminSettingsProfileMeta}>{t('accountPages.notifyDigestHelp')}</p>
        </div>
        <Toggle checked={digest} onChange={setDigest} disabled={prefsSaving} />
      </div>
      <div className={ui.adminSettingsToggleRow}>
        <div>
          <p className={ui.adminSettingsThresholdTitle}>{t('accountPages.notifySecurityLabel')}</p>
          <p className={ui.adminSettingsProfileMeta}>{t('accountPages.notifySecurityHelp')}</p>
        </div>
        <Toggle checked={security} onChange={setSecurity} disabled={prefsSaving} />
      </div>
      <div className={ui.adminSettingsToggleRow}>
        <div>
          <p className={ui.adminSettingsThresholdTitle}>{t('accountPages.notifyProductLabel')}</p>
          <p className={ui.adminSettingsProfileMeta}>{t('accountPages.notifyProductHelp')}</p>
        </div>
        <Toggle checked={product} onChange={setProduct} disabled={prefsSaving} />
      </div>
      <div className={ui.adminSettingsToggleRow}>
        <div>
          <p className={ui.adminSettingsThresholdTitle}>{t('accountPages.notifyWorkflowLabel')}</p>
          <p className={ui.adminSettingsProfileMeta}>{t('accountPages.notifyWorkflowHelp')}</p>
        </div>
        <Toggle checked={workflow} onChange={setWorkflow} disabled={prefsSaving} />
      </div>
      {prefsErr ? (
        <p className={ui.adminSettingsProfileMeta} style={{ color: 'var(--ec-danger, #b42318)', marginTop: '0.5rem' }}>
          {prefsErr}
        </p>
      ) : null}
      {prefsMsg ? (
        <p className={ui.adminSettingsProfileMeta} style={{ color: 'var(--ec-ok, #3f6212)', marginTop: '0.5rem' }}>
          {prefsMsg}
        </p>
      ) : null}
      <button
        type="button"
        className={ui.adminSettingsPrimaryBtn}
        style={{ marginTop: '0.85rem' }}
        disabled={prefsSaving}
        onClick={savePrefs}
      >
        {prefsSaving ? t('accountPages.saving') : t('accountPages.saveChanges')}
      </button>
    </div>
  );
}

function usePortalActor(state: PortalWorkspaceState, user: SessionUser | null) {
  return useMemo(
    () => state.users?.find((entry) => entry.email === user?.email) ?? null,
    [state.users, user?.email]
  );
}

/** Clerk, accountant, supervisor — profile, org context, notifications, password (sidebar Settings / My account / account-settings). */
export function PortalStaffSettings() {
  const { role } = useParams();
  const { t } = useI18n();
  const { showFlash, FlashBanner } = useFlash();
  const { user, updateProfile } = useAuth();
  const { state, refreshPortalState } = usePortalData();
  const actor = usePortalActor(state, user);
  const accountVariant = Boolean(useMatch('/app/:role/account-settings'));
  const base = `/app/${role}`;
  const company = state.company;

  const [name, setName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setName(String(actor?.fullName || user?.fullName || '').trim());
  }, [actor?.fullName, user?.fullName]);

  const initials = (name || user?.email || '?')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const checklist = useMemo(
    () => [t('accountPages.securityTip1'), t('accountPages.securityTip2'), t('accountPages.securityTip3')],
    [t]
  );

  const staffAvatarDisplayUrl = useMemo(
    () => resolveWorkspaceAvatarUrl(company, user),
    [company?.logoUrl, user?.logoUrl]
  );

  async function saveProfile() {
    setSavingProfile(true);
    showFlash(t('accountPages.saving'), 'loading');
    try {
      await updateProfile({ fullName: name.trim() });
      await refreshPortalState();
      showFlash(t('accountPages.profileSaved'), 'ok');
    } catch (e) {
      showFlash(errorText(e) || t('accountPages.profileSaveError'), 'error');
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <div className={ui.adminSettingsBoard}>
      <FlashBanner />
      {accountVariant ? (
        <>
          <PageIntro
            eyebrow={t('accountPages.settingsEyebrow')}
            title={t('accountPages.settingsTitle')}
            description={t('accountPages.settingsLead')}
          />
          <div className={ui.adminSettingsTop} style={{ marginTop: '0.5rem' }}>
            <div />
            <div className={ui.adminSettingsActions}>
              <Link to={`${base}/profile`} className={ui.adminSettingsGhostBtn} style={{ textDecoration: 'none' }}>
                {t('shell.myProfile')}
              </Link>
              <Link to={`${base}/notifications`} className={ui.adminSettingsGhostBtn} style={{ textDecoration: 'none' }}>
                {t('accountPages.notificationsTitle')}
              </Link>
              <button type="button" className={ui.adminSettingsPrimaryBtn} disabled={savingProfile} onClick={saveProfile}>
                {savingProfile ? t('accountPages.saving') : t('accountPages.saveChanges')}
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className={ui.adminSettingsTop}>
          <div>
            <h1 className={ui.adminSettingsTitle}>{t('accountPages.workspacePageTitle')}</h1>
            <p className={ui.adminSettingsLead}>{t('accountPages.workspacePageLead')}</p>
          </div>
          <div className={ui.adminSettingsActions}>
            <Link to={`${base}/profile`} className={ui.adminSettingsGhostBtn} style={{ textDecoration: 'none' }}>
              {t('shell.myProfile')}
            </Link>
            <Link to={`${base}/notifications`} className={ui.adminSettingsGhostBtn} style={{ textDecoration: 'none' }}>
              {t('accountPages.notificationsTitle')}
            </Link>
            <button type="button" className={ui.adminSettingsPrimaryBtn} disabled={savingProfile} onClick={saveProfile}>
              {savingProfile ? t('accountPages.saving') : t('accountPages.saveChanges')}
            </button>
          </div>
        </div>
      )}

      <div className={ui.adminSettingsGrid}>
        <div className={ui.adminSettingsMain}>
          {accountVariant ? (
            <div className={ui.adminSettingsCard}>
              <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.appearanceTitle')}</h2>
              <p className={ui.adminSettingsProfileMeta}>{t('accountPages.themeHint')}</p>
              <p className={ui.adminSettingsProfileMeta}>{t('accountPages.languageHint')}</p>
            </div>
          ) : null}

          <div className={ui.adminSettingsCards2Col}>
          <section className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.workspaceProfileSection')}</h2>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.workspaceProfileLead')}</p>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.emailReadOnlyHint')}</p>
            <div style={{ display: 'flex', gap: '1rem', marginTop: '0.85rem', alignItems: 'flex-start' }}>
              <span
                className={ui.adminSettingsLogoTile}
                aria-hidden
                style={staffAvatarDisplayUrl ? { borderRadius: '50%', overflow: 'hidden' } : undefined}
              >
                {staffAvatarDisplayUrl ? (
                  <img
                    src={staffAvatarDisplayUrl}
                    alt=""
                    className={ui.adminSettingsLogoImg}
                    style={{ borderRadius: '50%', width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  initials
                )}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className={`${ui.adminSettingsField} ${ui.adminSettingsFieldWide}`}>
                  <span>{t('accountPages.fullNameLabel')}</span>
                  <input className={ui.adminSettingsInput} value={name} onChange={(ev) => setName(ev.target.value)} />
                </label>
                <p className={ui.adminSettingsProfileMeta}>
                  {t('accountPages.emailLabel')}: {user?.email || '—'}
                </p>
                <p className={ui.adminSettingsProfileMeta}>
                  {t('accountPages.roleLabel')}: {t(`roles.${role}`)}
                </p>
                {actor?.team ? (
                  <p className={ui.adminSettingsProfileMeta}>
                    {t('accountPages.teamLabel')}: {actor.team}
                  </p>
                ) : null}
                {actor?.location ? (
                  <p className={ui.adminSettingsProfileMeta}>
                    {t('accountPages.locationLabel')}: {actor.location}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.workspaceOrgSection')}</h2>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.workspaceOrgLead')}</p>
            <div className={ui.adminSettingsPreferenceGrid} style={{ marginTop: '0.85rem' }}>
              <div>
                <p className={ui.adminSettingsThresholdTitle}>{t('accountPages.companyLabel')}</p>
                <p className={ui.adminSettingsProfileMeta}>{company?.name || '—'}</p>
              </div>
              <div>
                <p className={ui.adminSettingsThresholdTitle}>{t('app.supplier.settingsTenantCurrency')}</p>
                <p className={ui.adminSettingsProfileMeta}>{company?.currency || '—'}</p>
              </div>
              <div>
                <p className={ui.adminSettingsThresholdTitle}>{t('app.supplier.settingsTenantLanguage')}</p>
                <p className={ui.adminSettingsProfileMeta}>{company?.language || '—'}</p>
              </div>
            </div>
            {role === 'supervisor' ? (
              <div style={{ marginTop: '1rem' }}>
                <p className={ui.adminSettingsProfileMeta}>{t('accountPages.workspaceCompanySettingsHint')}</p>
                <Link
                  to={`${base}/settings`}
                  className={ui.adminSettingsEnforceBtn}
                  style={{ display: 'inline-block', marginTop: '0.65rem', textAlign: 'center', textDecoration: 'none' }}
                >
                  {t('accountPages.workspaceCompanySettingsCta')}
                </Link>
              </div>
            ) : null}
          </section>
          </div>

          <div className={ui.adminSettingsCards2Col}>
            <PortalNotificationPrefsCard />
            <PortalPasswordChangeForm />
          </div>

          {accountVariant ? (
            <div className={ui.adminSettingsCard}>
              <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.dangerZoneTitle')}</h2>
              <p className={ui.adminSettingsProfileMeta}>{t('accountPages.dangerZoneLead')}</p>
              <Link to="/forgot-password" className={ui.adminSettingsGhostBtn} style={{ display: 'inline-block', marginTop: '0.75rem', textDecoration: 'none' }}>
                {t('accountPages.resetPasswordLink')}
              </Link>
            </div>
          ) : null}
        </div>

        <aside className={ui.adminSettingsRail}>
          <section className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.sessionTitle')}</h2>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.sessionBody')}</p>
          </section>
          <section className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.securityChecklistTitle')}</h2>
            <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.1rem', color: 'var(--ec-muted)', fontSize: '0.78rem', lineHeight: 1.55 }}>
              {checklist.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
          <section className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.mfaTitle')}</h2>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.mfaBody')}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

export function PortalMyProfile() {
  const { user, updateProfile } = useAuth();
  const { state, refreshPortalState } = usePortalData();
  const { t } = useI18n();
  const { showFlash } = useFlash();
  const companyName = state?.company?.name || '—';

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [team, setTeam] = useState('');
  const [location, setLocation] = useState('');
  const [timeZone, setTimeZone] = useState('Africa/Kigali');
  const [logoUrl, setLogoUrl] = useState('');
  const [profilePhotoBroken, setProfilePhotoBroken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName || '');
    setPhone(user.phone || '');
    setJobTitle(user.jobTitle || '');
    setTeam(user.team || '');
    setLocation(user.location || '');
    setTimeZone(user.timeZone || 'Africa/Kigali');
    setLogoUrl(user.logoUrl || '');
  }, [user]);

  useEffect(() => {
    setProfilePhotoBroken(false);
  }, [logoUrl]);

  /** Personal photo only here; org logo still wins in AppShell (see profilePhotoOrgTakesPriority). */
  const profileAvatarDisplayUrl = useMemo(() => cleanRemoteLogoUrl(logoUrl), [logoUrl]);

  async function handleLogoUpload(file: File | undefined) {
    if (!file) return;
    setUploadingLogo(true);
    showFlash(t('accountPages.profilePhotoUploading'), 'loading');
    try {
      const resp = await apiUploadMedia(file);
      const url = String(resp?.secure_url || resp?.url || '').trim();
      if (!url) throw new Error('Upload did not return an image URL.');
      setLogoUrl(url);
      showFlash(t('accountPages.profilePhotoUploaded'), 'ok');
    } catch (e) {
      const errMsg = e instanceof Error && e.message ? `${t('accountPages.profilePhotoError')} ${e.message}` : t('accountPages.profilePhotoError');
      showFlash(errMsg, 'error');
    } finally {
      setUploadingLogo(false);
    }
  }

  const memberSince = user?.createdAt ? formatDateTime(user.createdAt) : '—';

  const onSubmit = useCallback(
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      setError(null);
      setMessage(null);
      setSaving(true);
      showFlash(t('accountPages.saving'), 'loading');
      try {
        await updateProfile({
          fullName: fullName.trim(),
          phone: phone.trim(),
          jobTitle: jobTitle.trim(),
          team: team.trim(),
          location: location.trim(),
          timeZone: timeZone.trim() || 'Africa/Kigali',
          logoUrl: logoUrl,
        });
        await refreshPortalState();
        const okMsg = t('accountPages.profileSaved');
        setMessage(okMsg);
        showFlash(okMsg, 'ok');
      } catch (err) {
        const errMsg = errorText(err) || t('accountPages.profileSaveError');
        setError(errMsg);
        showFlash(errMsg, 'error');
      } finally {
        setSaving(false);
      }
    },
    [fullName, phone, jobTitle, team, location, timeZone, logoUrl, updateProfile, refreshPortalState, t, showFlash]
  );

  return (
    <>
      <PageIntro
        eyebrow={t('accountPages.profileEyebrow')}
        title={t('accountPages.profileTitle')}
        description={t('accountPages.profileLead')}
      />
      <form onSubmit={onSubmit} className={ui.adminSettingsCard}>
        <div className={ui.adminSettingsSectionHead} style={{ marginBottom: '0.5rem' }}>
          <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.workspaceUser')}</h2>
        </div>
        <div className={ui.adminSettingsLogoBlock} style={{ marginBottom: '1.5rem' }}>
          <div className={ui.adminSettingsLogoTile} style={{ borderRadius: '50%', overflow: 'hidden' }}>
            {profileAvatarDisplayUrl && !profilePhotoBroken ? (
              <img
                src={profileAvatarDisplayUrl}
                alt=""
                className={ui.adminSettingsLogoImg}
                style={{ borderRadius: '50%', width: '100%', height: '100%', objectFit: 'cover' }}
                onError={() => setProfilePhotoBroken(true)}
              />
            ) : (
              (fullName || user?.email || 'U').charAt(0).toUpperCase()
            )}
          </div>
          <div>
            <p className={ui.adminSettingsUploadTitle}>
              {uploadingLogo ? t('accountPages.profilePhotoUploading') : t('accountPages.profilePhotoTitle')}
            </p>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => handleLogoUpload(e.target.files?.[0])}
              disabled={uploadingLogo}
              style={{ fontSize: '0.8rem', marginTop: '0.4rem' }}
            />
            <p className={ui.adminSettingsUploadMeta}>{t('accountPages.profilePhotoMeta')}</p>
            {state.company?.logoUrl ? (
              <p className={ui.adminSettingsUploadMeta}>{t('accountPages.profilePhotoOrgTakesPriority')}</p>
            ) : null}
          </div>
        </div>
        <div className={ui.portalProfileFormStack}>
          <div className={ui.portalProfileRowFull}>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.emailLabel')}</span>
              <input className={ui.adminSettingsInput} value={user?.email || ''} readOnly disabled />
              <small>{t('accountPages.emailReadOnlyHint')}</small>
            </label>
          </div>
          <div className={ui.portalProfilePair}>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.roleLabel')}</span>
              <input
                className={ui.adminSettingsInput}
                value={(user && ROLE_LABELS[user.role]) || user?.role || ''}
                readOnly
                disabled
              />
            </label>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.companyLabel')}</span>
              <input className={ui.adminSettingsInput} value={companyName} readOnly disabled />
            </label>
          </div>
          <div className={ui.portalProfilePair}>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.industryLabel')}</span>
              <input className={ui.adminSettingsInput} value={user?.industry || '—'} readOnly disabled />
            </label>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.memberSinceLabel')}</span>
              <input className={ui.adminSettingsInput} value={memberSince} readOnly disabled />
            </label>
          </div>
          <div className={ui.portalProfilePair}>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.fullNameLabel')}</span>
              <input
                className={ui.adminSettingsInput}
                value={fullName}
                onChange={(ev) => setFullName(ev.target.value)}
                autoComplete="name"
                required
              />
            </label>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.jobTitleLabel')}</span>
              <input
                className={ui.adminSettingsInput}
                value={jobTitle}
                onChange={(ev) => setJobTitle(ev.target.value)}
                autoComplete="organization-title"
              />
            </label>
          </div>
          <div className={ui.portalProfilePair}>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.phoneLabel')}</span>
              <input
                className={ui.adminSettingsInput}
                value={phone}
                onChange={(ev) => setPhone(ev.target.value)}
                autoComplete="tel"
                inputMode="tel"
              />
            </label>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.teamLabel')}</span>
              <input className={ui.adminSettingsInput} value={team} onChange={(ev) => setTeam(ev.target.value)} />
            </label>
          </div>
          <div className={ui.portalProfilePair}>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.locationLabel')}</span>
              <input
                className={ui.adminSettingsInput}
                value={location}
                onChange={(ev) => setLocation(ev.target.value)}
                autoComplete="address-level2"
              />
            </label>
            <label className={ui.adminSettingsField}>
              <span>{t('accountPages.timeZoneLabel')}</span>
              <InventoryFilterSelect
                value={timeZone}
                onChange={setTimeZone}
                options={[
                  ...(timeZone && !TIMEZONE_OPTIONS.some((z) => z.value === timeZone) ? [{ value: timeZone, label: timeZone }] : []),
                  ...TIMEZONE_OPTIONS,
                ]}
              />
            </label>
          </div>
        </div>
        {error ? (
          <p className={ui.adminSettingsProfileMeta} style={{ color: 'var(--ec-danger, #b42318)', marginTop: '0.75rem' }}>
            {error}
          </p>
        ) : null}
        {message ? (
          <p className={ui.adminSettingsProfileMeta} style={{ color: 'var(--ec-ok, #3f6212)', marginTop: '0.75rem' }}>
            {message}
          </p>
        ) : null}
        <div style={{ marginTop: '1rem', display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button type="submit" className={ui.adminSettingsPrimaryBtn} disabled={saving}>
            {saving ? t('accountPages.saving') : t('accountPages.saveChanges')}
          </button>
        </div>
      </form>
    </>
  );
}

export function PortalAccountSettings() {
  const { role } = useParams();
  const { t } = useI18n();

  if (role === 'clerk' || role === 'accountant' || role === 'supervisor') {
    return <PortalStaffSettings />;
  }

  const hasOrgSettings = role === 'admin';
  const hasPortalSettings = role === 'supplier';

  const checklist = useMemo(
    () => [t('accountPages.securityTip1'), t('accountPages.securityTip2'), t('accountPages.securityTip3')],
    [t]
  );

  return (
    <>
      <PageIntro
        eyebrow={t('accountPages.settingsEyebrow')}
        title={t('accountPages.settingsTitle')}
        description={t('accountPages.settingsLead')}
      />
      <p className={ui.adminSettingsProfileMeta} style={{ marginTop: '-0.25rem', marginBottom: '0.75rem', maxWidth: '44rem' }}>
        {t('accountPages.accountSettingsMultiSectionHint')}
      </p>
      <div className={ui.adminSettingsGrid}>
        <div className={ui.adminSettingsMain}>
          <div className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.appearanceTitle')}</h2>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.themeHint')}</p>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.languageHint')}</p>
          </div>

          <div className={ui.adminSettingsCards2Col}>
            <PortalNotificationPrefsCard />
            <PortalPasswordChangeForm />
          </div>

          <div className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.dangerZoneTitle')}</h2>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.dangerZoneLead')}</p>
          </div>

          {hasOrgSettings ? (
            <div className={ui.adminSettingsCard}>
              <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.orgSettingsCta')}</h2>
              <p className={ui.adminSettingsProfileMeta}>{t('accountPages.orgSettingsHint')}</p>
              <Link
                to={`/app/${role}/settings`}
                className={ui.adminSettingsEnforceBtn}
                style={{ display: 'inline-block', marginTop: '0.75rem', textAlign: 'center', textDecoration: 'none' }}
              >
                {t('accountPages.orgSettingsCta')}
              </Link>
            </div>
          ) : null}
          {hasPortalSettings ? (
            <div className={ui.adminSettingsCard}>
              <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.portalSettingsCta')}</h2>
              <p className={ui.adminSettingsProfileMeta}>{t('accountPages.portalSettingsHint')}</p>
              <Link
                to={`/app/${role}/settings`}
                className={ui.adminSettingsEnforceBtn}
                style={{ display: 'inline-block', marginTop: '0.75rem', textAlign: 'center', textDecoration: 'none' }}
              >
                {t('accountPages.portalSettingsCta')}
              </Link>
            </div>
          ) : null}
        </div>

        <aside className={ui.adminSettingsRail}>
          <div className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.accountSecuritySection')}</h2>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.accountSecurityLead')}</p>
          </div>
          <div className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.sessionTitle')}</h2>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.sessionBody')}</p>
          </div>
          <div className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.securityChecklistTitle')}</h2>
            <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.1rem', color: 'var(--ec-muted)', fontSize: '0.78rem', lineHeight: 1.55 }}>
              {checklist.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div className={ui.adminSettingsCard}>
            <h2 className={ui.adminSettingsSectionTitle}>{t('accountPages.mfaTitle')}</h2>
            <p className={ui.adminSettingsProfileMeta}>{t('accountPages.mfaBody')}</p>
          </div>
        </aside>
      </div>
    </>
  );
}

export function PortalNotificationsCenter() {
  const { role = '' } = useParams();
  const { state, markNotificationRead, deleteNotification } = usePortalData();
  const { user } = useAuth();
  const { t } = useI18n();
  const { showFlash } = useFlash();

  const list = [...notificationsForRole(state, role, user?.id)].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );

  return (
    <>
      <PageIntro
        eyebrow={t('accountPages.notificationsEyebrow')}
        title={t('accountPages.notificationsTitle')}
        description={t('accountPages.notificationsLead')}
      />
      {list.length === 0 ? (
        <div className={ui.adminSettingsCard}>
          <p className={ui.adminSettingsProfileMeta}>{t('accountPages.emptyNotifications')}</p>
        </div>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.75rem' }}>
          {list.map((n) => (
            <li
              key={n.id}
              className={ui.adminSettingsCard}
              style={n.isRead ? { opacity: 0.65, borderLeft: '4px solid transparent' } : { borderLeft: '4px solid var(--ec-primary)' }}
            >
              <div className={ui.adminSettingsSectionHead}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  {!n.isRead && <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--ec-primary)' }} />}
                  <h2 className={ui.adminSettingsSectionTitle} style={n.isRead ? { fontWeight: 500 } : { fontWeight: 800 }}>
                    {n.title}
                  </h2>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span className={`${ui.badge} ${severityBadgeClass(n.severity)}`}>
                    {severityLabel(n.severity, t)}
                  </span>
                  {!n.isRead && (
                    <button
                      type="button"
                      className={ui.adminSettingsGhostBtn}
                      style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
                      onClick={async () => {
                        try {
                          await markNotificationRead(n.id);
                        } catch (e) {
                          showFlash('Failed to mark as read.', 'error');
                        }
                      }}
                    >
                      Mark read
                    </button>
                  )}
                  <button
                    type="button"
                    className={ui.adminSettingsGhostBtn}
                    style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem', color: '#ef4444' }}
                    onClick={async () => {
                      if (!window.confirm('Delete this notification?')) return;
                      try {
                        await deleteNotification(n.id);
                        showFlash('Notification deleted.', 'ok');
                      } catch (e) {
                        showFlash('Failed to delete.', 'error');
                      }
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
              <p className={ui.adminSettingsProfileMeta} style={{ marginTop: '0.25rem' }}>{n.body}</p>
              <p className={ui.adminSettingsHealthMeta} style={{ fontSize: '0.65rem', marginTop: '0.5rem' }}>
                {formatDateTime(n.createdAt)} at {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
