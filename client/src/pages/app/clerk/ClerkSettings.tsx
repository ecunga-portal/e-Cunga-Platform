import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext.tsx';
import { useFlash } from '../../../context/FlashContext.tsx';
import { NotificationsSection, PasswordSection, SettingsPanel, errorMessage } from '../workspace/AccountSettings.tsx';
import { Avatar, Field, Icon, PageHeader, cx, styles as s, type IconName } from '../workspace/ui.tsx';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

type SettingsTab = 'account' | 'security' | 'notifications';

const NAV: { key: SettingsTab; label: string; icon: IconName }[] = [
  { key: 'account', label: 'My profile', icon: 'user' },
  { key: 'security', label: 'Password', icon: 'shield' },
  { key: 'notifications', label: 'Notifications', icon: 'bell' },
];

function isTab(v: string | null): v is SettingsTab {
  return !!v && NAV.some((n) => n.key === v);
}

export default function ClerkSettings() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: SettingsTab = isTab(raw) ? raw : 'account';

  function setTab(next: SettingsTab) {
    const p = new URLSearchParams(params);
    if (next === 'account') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  return (
    <div className={s.page}>
      <PageHeader title="Settings" subtitle="Your profile and account" />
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
          {tab === 'account' ? <ProfileSection /> : null}
          {tab === 'security' ? <PasswordSection /> : null}
          {tab === 'notifications' ? <NotificationsSection workflowLabel="Request approvals, quotations & deliveries" /> : null}
        </div>
      </div>
    </div>
  );
}

function ProfileSection() {
  const { user, companyName, storeName } = useClerkWorkspace();
  const { updateProfile } = useAuth();
  const { showFlash } = useFlash();
  const initial = () => ({
    fullName: String(user?.fullName || ''),
    jobTitle: String(user?.jobTitle || ''),
    phone: String(user?.phone || ''),
  });
  const [form, setForm] = useState(initial);
  const [nameError, setNameError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const saved = initial();
  const dirty = (Object.keys(form) as (keyof typeof form)[]).some((k) => form[k] !== saved[k]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form.fullName.trim()) {
      setNameError('Enter your full name');
      nameRef.current?.focus();
      return;
    }
    setNameError('');
    setBusy(true);
    try {
      await updateProfile({ fullName: form.fullName.trim(), jobTitle: form.jobTitle.trim(), phone: form.phone.trim() });
      showFlash('Profile saved.', 'ok');
    } catch (err) {
      showFlash(errorMessage(err, 'Could not save your profile.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => {
    if (k === 'fullName') setNameError('');
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };

  return (
    <SettingsPanel
      title="My profile"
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
          <Avatar name={form.fullName || user?.email || ''} className={s.profileAvatar} />
          <div className={s.setIdentityText}>
            <span className={s.setCompany}>{form.fullName || 'Your name'}</span>
            <span className={s.prdMeta}>Inventory clerk{companyName ? ` · ${companyName}` : ''}</span>
          </div>
        </div>
        <div className={s.formGrid}>
          <Field label="Full name" htmlFor="me-name">
            <input
              id="me-name"
              ref={nameRef}
              className={cx(s.input, nameError && s.inputInvalid)}
              value={form.fullName}
              onChange={set('fullName')}
              autoComplete="name"
              aria-invalid={!!nameError}
              aria-describedby={nameError ? 'me-name-error' : undefined}
            />
            {nameError ? (
              <span id="me-name-error" className={s.fieldError} role="alert">
                {nameError}
              </span>
            ) : null}
          </Field>
          <Field label="Email" hint="You sign in with this email">
            <input className={s.input} value={user?.email || ''} disabled />
          </Field>
          <Field label="Job title" optional htmlFor="me-title">
            <input id="me-title" className={s.input} value={form.jobTitle} onChange={set('jobTitle')} placeholder="e.g. Pharmacy store keeper" autoComplete="organization-title" />
          </Field>
          <Field label="Store" hint="Your supervisor sets your department and location">
            <input className={s.input} value={storeName || 'Not assigned yet'} disabled />
          </Field>
          <Field label="Phone" optional htmlFor="me-phone">
            <input id="me-phone" className={s.input} type="tel" value={form.phone} onChange={set('phone')} placeholder="+250 7…" autoComplete="tel" />
          </Field>
        </div>
      </div>
    </SettingsPanel>
  );
}
