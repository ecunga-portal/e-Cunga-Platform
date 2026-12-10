import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { useAuth } from '../../../context/AuthContext.tsx';
import { apiUploadMedia } from '../../../api/client.ts';
import { cleanRemoteLogoUrl } from '../../../utils/workspaceBranding.ts';
import { Avatar, EmptyState, Field, Icon, PageHeader, Pagination, Switch, cx, styles as s, usePaged, type IconName } from './ui.tsx';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

type SettingsTab = 'profile' | 'facilities' | 'security' | 'notifications';

const NAV: { key: SettingsTab; label: string; icon: IconName }[] = [
  { key: 'profile', label: 'Business profile', icon: 'building' },
  { key: 'facilities', label: 'Connected facilities', icon: 'layers' },
  { key: 'security', label: 'Password', icon: 'shield' },
  { key: 'notifications', label: 'Notifications', icon: 'bell' },
];

function isTab(v: string | null): v is SettingsTab {
  return !!v && NAV.some((n) => n.key === v);
}

function errorMessage(e: unknown, fallback: string) {
  return (e instanceof Error && e.message) || fallback;
}

export default function SupplierSettings() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: SettingsTab = isTab(raw) ? raw : 'profile';

  function setTab(next: SettingsTab) {
    const p = new URLSearchParams(params);
    if (next === 'profile') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  return (
    <div className={s.page}>
      <PageHeader title="Settings" subtitle="Your business profile, facilities and account" />
      <div className={s.settingsLayout}>
        <nav className={s.settingsNav} aria-label="Settings sections">
          {NAV.map((n) => (
            <button
              key={n.key}
              type="button"
              className={cx(s.settingsNavItem, tab === n.key && s.settingsNavActive)}
              aria-current={tab === n.key ? 'page' : undefined}
              onClick={() => setTab(n.key)}
            >
              <Icon name={n.icon} size={18} /> {n.label}
            </button>
          ))}
        </nav>
        <div className={s.stack}>
          {tab === 'profile' ? <ProfileSection /> : null}
          {tab === 'facilities' ? <FacilitiesSection /> : null}
          {tab === 'security' ? <PasswordSection /> : null}
          {tab === 'notifications' ? <NotificationsSection /> : null}
        </div>
      </div>
    </div>
  );
}

function SettingsPanel({
  title,
  meta,
  footer,
  children,
  onSubmit,
}: {
  title: string;
  meta?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const body = (
    <>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>{title}</h2>
        {meta ? <span className={s.ordPanelMeta}>{meta}</span> : null}
      </div>
      {children}
      {footer ? <div className={s.setFoot}>{footer}</div> : null}
    </>
  );
  return onSubmit ? (
    <form className={s.ordPanel} onSubmit={onSubmit} noValidate>
      {body}
    </form>
  ) : (
    <section className={s.ordPanel}>{body}</section>
  );
}

/* ── Business profile ────────────────────────────────────────────────────── */

function ProfileSection() {
  const { user, state, refreshPortalState } = useSupplierWorkspace();
  const { updateProfile } = useAuth();
  const { showFlash } = useFlash();
  const initial = () => ({
    fullName: user?.fullName || '',
    jobTitle: user?.jobTitle || '',
    phone: user?.phone || '',
    location: user?.location || '',
  });
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const companyName = String(user?.companyName || state.company?.name || '');
  const logo = cleanRemoteLogoUrl(user?.logoUrl || state.company?.logoUrl || '');

  const saved = initial();
  const dirty = (Object.keys(form) as (keyof typeof form)[]).some((k) => form[k] !== saved[k]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form.fullName.trim()) {
      showFlash('Enter the contact person name.', 'warn');
      return;
    }
    setBusy(true);
    try {
      await updateProfile({
        fullName: form.fullName.trim(),
        jobTitle: form.jobTitle.trim(),
        phone: form.phone.trim(),
        location: form.location.trim(),
      });
      showFlash('Business profile saved.', 'ok');
    } catch (err) {
      showFlash(errorMessage(err, 'Could not save your profile.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function uploadLogo(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(file.type)) {
      showFlash('Choose a PNG, JPG, WEBP or SVG image.', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showFlash('The logo must be smaller than 2 MB.', 'error');
      return;
    }
    setLogoBusy(true);
    try {
      const res = await apiUploadMedia(file);
      if (!res?.secure_url) throw new Error('Upload failed.');
      await updateProfile({ logoUrl: res.secure_url });
      void refreshPortalState({ force: true });
      showFlash('Logo updated.', 'ok');
    } catch (err) {
      showFlash(errorMessage(err, 'Could not upload the logo.'), 'error');
    } finally {
      setLogoBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <SettingsPanel
      title="Business profile"
      onSubmit={save}
      footer={
        <>
          <button type="button" className={s.btn} disabled={!dirty || busy} onClick={() => setForm(initial())}>
            Discard
          </button>
          <button type="submit" className={s.btnPrimary} disabled={!dirty || busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </>
      }
    >
      <div className={s.setBody}>
        <div className={s.setIdentity}>
          <Avatar name={companyName || form.fullName} src={logo} className={s.profileAvatar} />
          <div className={s.setIdentityText}>
            <span className={s.setCompany}>{companyName || 'Your company'}</span>
            <span className={s.prdMeta}>{user?.email}</span>
          </div>
          <button type="button" className={s.btnSm} onClick={() => fileRef.current?.click()} disabled={logoBusy}>
            <Icon name="upload" size={15} /> {logoBusy ? 'Uploading…' : logo ? 'Change logo' : 'Upload logo'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              void uploadLogo(f);
            }}
          />
        </div>

        <div className={s.formGrid}>
          <Field label="Company name">
            <input className={s.input} value={companyName} disabled title="Contact e-Cunga support to change your registered name." />
          </Field>
          <Field label="Email">
            <input className={s.input} value={user?.email || ''} disabled />
          </Field>
          <Field label="Contact person">
            <input className={s.input} value={form.fullName} onChange={set('fullName')} autoComplete="name" />
          </Field>
          <Field label="Job title">
            <input className={s.input} value={form.jobTitle} onChange={set('jobTitle')} placeholder="e.g. Sales manager" autoComplete="organization-title" />
          </Field>
          <Field label="Phone">
            <input className={s.input} type="tel" value={form.phone} onChange={set('phone')} placeholder="+250 7…" autoComplete="tel" />
          </Field>
          <Field label="Business address">
            <input className={s.input} value={form.location} onChange={set('location')} placeholder="District, street" autoComplete="street-address" />
          </Field>
        </div>
      </div>
    </SettingsPanel>
  );
}

/* ── Connected facilities ────────────────────────────────────────────────── */

function FacilitiesSection() {
  const { state } = useSupplierWorkspace();
  const groups = state.buyerSupervisorDirectory || [];
  const count = state.buyerConnectionsCount || groups.length;
  const paged = usePaged(groups, 10);
  return (
    <SettingsPanel title="Connected facilities" meta={`${count} connected`}>
      {groups.length ? (
        <div className={s.ordList}>
          {paged.items.map((g) => (
            <div key={g.buyerCompanyId} className={s.setFacRow}>
              <Avatar name={g.buyerCompanyName} src={g.buyerLogoUrl} className={s.ordAvatar} />
              <span className={s.prdMain}>
                <span className={s.prdName}>{g.buyerCompanyName}</span>
                <span className={s.prdMeta}>
                  {g.buyerIndustry || 'Health facility'}
                  {g.supervisors.length ? ` · ${g.supervisors.map((p) => p.fullName).filter(Boolean).slice(0, 2).join(', ')}` : ''}
                </span>
              </span>
              <span className={s.ordWhen}>
                {g.supervisors.length} approver{g.supervisors.length === 1 ? '' : 's'}
              </span>
            </div>
          ))}
          <Pagination {...paged} noun="facility" />
        </div>
      ) : (
        <EmptyState icon="building" title="No connected facilities yet" body="Facilities that add you as a supplier show here" />
      )}
    </SettingsPanel>
  );
}

/* ── Password (with emailed 6-digit code) ────────────────────────────────── */

function PasswordInput({
  value,
  onChange,
  autoComplete,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  autoFocus?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className={s.setPw}>
      <input
        className={s.input}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
      />
      <button type="button" className={s.setPwToggle} onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>
        <Icon name={show ? 'eyeOff' : 'eye'} size={17} />
      </button>
    </div>
  );
}

function PasswordSection() {
  const { user, changePassword, requestPasswordOtp } = useAuth();
  const { showFlash } = useFlash();
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [timer, setTimer] = useState(0);
  const [busy, setBusy] = useState(false);
  const maskedEmail = (user?.email || '').replace(/(.{2}).*@/, '$1***@');

  useEffect(() => {
    if (timer <= 0) return undefined;
    const id = setInterval(() => setTimer((t) => Math.max(0, t - 1)), 1000);
    return () => clearInterval(id);
  }, [timer]);

  async function sendCode() {
    setBusy(true);
    try {
      await requestPasswordOtp({ currentPassword: current, newPassword: next });
      setStep('code');
      setCode('');
      setTimer(90);
      showFlash(`Code sent to ${maskedEmail}.`, 'ok');
    } catch (err) {
      showFlash(errorMessage(err, 'Could not send the verification code.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function onRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!current) return showFlash('Enter your current password.', 'warn');
    if (next.length < 8) return showFlash('Use at least 8 characters for the new password.', 'warn');
    if (next === current) return showFlash('The new password must be different.', 'warn');
    if (next !== confirm) return showFlash('The new passwords do not match.', 'warn');
    await sendCode();
  }

  async function onConfirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (code.length !== 6) return showFlash('Enter the 6-digit code.', 'warn');
    setBusy(true);
    try {
      await changePassword({ currentPassword: current, newPassword: next, otp: code });
      showFlash('Password updated.', 'ok');
      setStep('form');
      setCurrent('');
      setNext('');
      setConfirm('');
      setCode('');
      setTimer(0);
    } catch (err) {
      showFlash(errorMessage(err, 'Could not update the password.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (step === 'code') {
    return (
      <SettingsPanel
        title="Enter verification code"
        onSubmit={onConfirm}
        footer={
          <>
            <button type="button" className={s.btn} onClick={() => setStep('form')} disabled={busy}>
              Back
            </button>
            <button type="submit" className={s.btnPrimary} disabled={busy || code.length !== 6}>
              {busy ? 'Updating…' : 'Update password'}
            </button>
          </>
        }
      >
        <div className={s.setBody}>
          <p className={s.setLead}>
            We sent a 6-digit code to <span className={s.strong}>{maskedEmail}</span>.
          </p>
          <input
            className={cx(s.input, s.setCode)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            aria-label="6-digit code"
            placeholder="000000"
          />
          <p className={s.prdMeta}>
            {timer > 0 ? (
              `Resend in ${timer}s`
            ) : (
              <button type="button" className={s.ordClear} onClick={sendCode} disabled={busy}>
                Resend code
              </button>
            )}
          </p>
        </div>
      </SettingsPanel>
    );
  }

  return (
    <SettingsPanel
      title="Change password"
      onSubmit={onRequest}
      footer={
        <>
          <Link to="/forgot-password" className={s.setLink}>
            Forgot password?
          </Link>
          <button type="submit" className={s.btnPrimary} disabled={busy}>
            {busy ? 'Sending code…' : 'Continue'}
          </button>
        </>
      }
    >
      <div className={s.setBody}>
        <div className={s.formGrid}>
          <div className={s.span2}>
            <Field label="Current password">
              <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" />
            </Field>
          </div>
          <Field label="New password">
            <PasswordInput value={next} onChange={setNext} autoComplete="new-password" />
          </Field>
          <Field label="Confirm new password">
            <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" />
          </Field>
        </div>
      </div>
    </SettingsPanel>
  );
}

/* ── Notifications ───────────────────────────────────────────────────────── */

type PrefKey = 'notifyWorkflowEmails' | 'notifySecurityAlerts' | 'notifyEmailDigest' | 'notifyProductUpdates';

const PREFS: { key: PrefKey; label: string; icon: IconName }[] = [
  { key: 'notifyWorkflowEmails', label: 'Orders, quotations & payments', icon: 'inbox' },
  { key: 'notifySecurityAlerts', label: 'Security alerts', icon: 'shield' },
  { key: 'notifyEmailDigest', label: 'Weekly summary', icon: 'chart' },
  { key: 'notifyProductUpdates', label: 'Platform news & maintenance', icon: 'info' },
];

function prefsFromUser(user: ReturnType<typeof useAuth>['user']): Record<PrefKey, boolean> {
  return {
    notifyWorkflowEmails: user?.notifyWorkflowEmails !== false,
    notifySecurityAlerts: user?.notifySecurityAlerts !== false,
    notifyEmailDigest: user?.notifyEmailDigest !== false,
    notifyProductUpdates: Boolean(user?.notifyProductUpdates),
  };
}

function NotificationsSection() {
  const { user, updateProfile } = useAuth();
  const { refreshPortalState } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const [prefs, setPrefs] = useState(() => prefsFromUser(user));
  const [busy, setBusy] = useState(false);

  const saved = prefsFromUser(user);
  const savedKey = PREFS.map((p) => (saved[p.key] ? 1 : 0)).join('');

  useEffect(() => {
    setPrefs(prefsFromUser(user));
    // Re-sync only when the stored values change, not on every new user object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const dirty = PREFS.some((p) => prefs[p.key] !== saved[p.key]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      await updateProfile(prefs);
      await refreshPortalState();
      showFlash('Notification preferences saved.', 'ok');
    } catch (err) {
      showFlash(errorMessage(err, 'Could not save preferences.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsPanel
      title="Email notifications"
      onSubmit={save}
      footer={
        <>
          <button type="button" className={s.btn} disabled={!dirty || busy} onClick={() => setPrefs(saved)}>
            Discard
          </button>
          <button type="submit" className={s.btnPrimary} disabled={!dirty || busy}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </>
      }
    >
      <div className={s.ordList}>
        {PREFS.map((p) => (
          <div key={p.key} className={s.setPrefRow}>
            <span className={s.prdThumb} aria-hidden="true">
              <Icon name={p.icon} size={17} />
            </span>
            <span className={s.prdName}>{p.label}</span>
            <Switch checked={prefs[p.key]} onChange={(v) => setPrefs((cur) => ({ ...cur, [p.key]: v }))} disabled={busy} />
          </div>
        ))}
      </div>
    </SettingsPanel>
  );
}
