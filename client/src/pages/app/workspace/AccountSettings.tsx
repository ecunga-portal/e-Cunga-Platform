/* Workspace settings sections shared by the supplier and supervisor pages. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext.tsx';
import { useFlash } from '../../../context/FlashContext.tsx';
import { usePortalData } from '../../../context/PortalStateContext.tsx';
import { Field, Icon, Switch, cx, styles as s, type IconName } from './ui.tsx';

export function errorMessage(e: unknown, fallback: string) {
  return (e instanceof Error && e.message) || fallback;
}

export function SettingsPanel({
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

/* ── Password ─────────────────────────────────────────────────────────── */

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

export function PasswordSection() {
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

/* ── Notifications ───────────────────────────────────────────────────── */

export type PrefKey = 'notifyWorkflowEmails' | 'notifySecurityAlerts' | 'notifyEmailDigest' | 'notifyProductUpdates';

export const PREF_KEYS: PrefKey[] = ['notifyWorkflowEmails', 'notifySecurityAlerts', 'notifyEmailDigest', 'notifyProductUpdates'];

const DEFAULT_PREFS: { key: PrefKey; label: string; icon: IconName }[] = [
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

/** Email preferences; `workflowLabel` names the first switch in the role's own words. */
export function NotificationsSection({ workflowLabel }: { workflowLabel?: string } = {}) {
  const PREFS = workflowLabel
    ? DEFAULT_PREFS.map((p) => (p.key === 'notifyWorkflowEmails' ? { ...p, label: workflowLabel } : p))
    : DEFAULT_PREFS;
  const { user, updateProfile } = useAuth();
  const { refreshPortalState } = usePortalData();
  const { showFlash } = useFlash();
  const [prefs, setPrefs] = useState(() => prefsFromUser(user));
  const [busy, setBusy] = useState(false);

  const saved = prefsFromUser(user);
  const savedKey = PREF_KEYS.map((p) => (saved[p] ? 1 : 0)).join('');

  useEffect(() => {
    setPrefs(prefsFromUser(user));
    // Re-sync only when the stored values change, not on every new user object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const dirty = PREF_KEYS.some((k) => prefs[k] !== saved[k]);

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
