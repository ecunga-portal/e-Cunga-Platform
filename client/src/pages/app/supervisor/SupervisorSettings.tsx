import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiUploadMedia } from '../../../api/client.ts';
import { useAuth } from '../../../context/AuthContext.tsx';
import { useFlash } from '../../../context/FlashContext.tsx';
import { cleanRemoteLogoUrl } from '../../../utils/workspaceBranding.ts';
import { NotificationsSection, PasswordSection, SettingsPanel, errorMessage } from '../workspace/AccountSettings.tsx';
import { Avatar, Field, Icon, PageHeader, Select, cx, styles as s, type IconName } from '../workspace/ui.tsx';
import { ROLE_META } from './supervisorModel.ts';
import { useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

type SettingsTab = 'company' | 'account' | 'security' | 'notifications';

const NAV: { key: SettingsTab; label: string; icon: IconName }[] = [
  { key: 'company', label: 'Organization', icon: 'building' },
  { key: 'account', label: 'My profile', icon: 'user' },
  { key: 'security', label: 'Password', icon: 'shield' },
  { key: 'notifications', label: 'Notifications', icon: 'bell' },
];

const LANGUAGES = [
  { value: 'EN', label: 'English' },
  { value: 'EN-GB', label: 'English (United Kingdom)' },
  { value: 'RW', label: 'Kinyarwanda' },
];

const CURRENCIES = [
  { value: 'RWF', label: 'RWF · Rwandan franc' },
  { value: 'USD', label: 'USD · US dollar' },
  { value: 'EUR', label: 'EUR · Euro' },
  { value: 'GBP', label: 'GBP · British pound' },
  { value: 'KES', label: 'KES · Kenyan shilling' },
  { value: 'UGX', label: 'UGX · Ugandan shilling' },
];

function isTab(v: string | null): v is SettingsTab {
  return !!v && NAV.some((n) => n.key === v);
}

const pick = (value: unknown, allowed: { value: string }[], fallback: string) => {
  const v = String(value || '').trim().toUpperCase();
  return allowed.some((o) => o.value === v) ? v : fallback;
};

export default function SupervisorSettings() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: SettingsTab = isTab(raw) ? raw : 'company';

  function setTab(next: SettingsTab) {
    const p = new URLSearchParams(params);
    if (next === 'company') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  return (
    <div className={s.page}>
      <PageHeader title="Settings" subtitle="Your organization, profile and account" />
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
          {tab === 'company' ? <CompanySection /> : null}
          {tab === 'account' ? <ProfileSection /> : null}
          {tab === 'security' ? <PasswordSection /> : null}
          {tab === 'notifications' ? <NotificationsSection workflowLabel="Requests, approvals & payments" /> : null}
        </div>
      </div>
    </div>
  );
}

/* ── Organization ─────────────────────────────────────────────────────────── */

function CompanySection() {
  const { state, patchCompanySettings } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const company = state.company;
  const initial = () => ({
    name: String(company?.legalName || company?.name || ''),
    taxId: String(company?.taxId || ''),
    address: String(company?.address || ''),
    type: String(company?.type || ''),
    currency: pick(company?.currency, CURRENCIES, 'RWF'),
    language: pick(company?.language, LANGUAGES, 'EN'),
    logoUrl: String(company?.logoUrl || ''),
  });
  const [form, setForm] = useState(initial);
  const [nameError, setNameError] = useState('');
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  /* Pick up the saved values once the portal state refreshes. */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setForm(initial()), [company]);

  const saved = initial();
  const dirty = (Object.keys(form) as (keyof typeof form)[]).some((k) => form[k] !== saved[k]);
  const logo = cleanRemoteLogoUrl(form.logoUrl);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      setNameError('Enter the organization name');
      nameRef.current?.focus();
      return;
    }
    setNameError('');
    setBusy(true);
    try {
      await patchCompanySettings({
        name,
        legalName: name,
        taxId: form.taxId.trim(),
        address: form.address.trim(),
        type: form.type.trim(),
        currency: form.currency,
        language: form.language,
        logoUrl: form.logoUrl,
      });
      showFlash('Organization details saved.', 'ok');
    } catch (err) {
      showFlash(errorMessage(err, 'Could not save the organization details.'), 'error');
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
    if (file.size > 5 * 1024 * 1024) {
      showFlash('The logo must be smaller than 5 MB.', 'error');
      return;
    }
    setLogoBusy(true);
    try {
      const res = await apiUploadMedia(file);
      if (!res?.secure_url) throw new Error('Upload failed.');
      setForm((f) => ({ ...f, logoUrl: res.secure_url }));
    } catch (err) {
      showFlash(errorMessage(err, 'Could not upload the logo.'), 'error');
    } finally {
      setLogoBusy(false);
    }
  }

  const set = (k: 'name' | 'taxId' | 'address' | 'type') => (e: ChangeEvent<HTMLInputElement>) => {
    if (k === 'name') setNameError('');
    setForm((f) => ({ ...f, [k]: e.target.value }));
  };

  return (
    <SettingsPanel
      title="Organization"
      onSubmit={save}
      footer={
        <>
          <button type="button" className={s.btn} disabled={!dirty || busy} onClick={() => setForm(initial())}>
            Discard
          </button>
          <button type="submit" className={s.btnPrimary} disabled={!dirty || busy || logoBusy}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </>
      }
    >
      <div className={s.setBody}>
        <div className={s.setIdentity}>
          <Avatar name={form.name} src={logo} className={s.profileAvatar} />
          <div className={s.setIdentityText}>
            <span className={s.setCompany}>{form.name || 'Your organization'}</span>
            <span className={s.prdMeta}>Shown on request letters and reports</span>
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
          <Field label="Organization name" htmlFor="org-name">
            <input
              id="org-name"
              ref={nameRef}
              className={cx(s.input, nameError && s.inputInvalid)}
              value={form.name}
              onChange={set('name')}
              autoComplete="organization"
              aria-invalid={!!nameError}
              aria-describedby={nameError ? 'org-name-error' : undefined}
            />
            {nameError ? (
              <span id="org-name-error" className={s.fieldError} role="alert">
                {nameError}
              </span>
            ) : null}
          </Field>
          <Field label="TIN" optional htmlFor="org-tin">
            <input id="org-tin" className={s.input} value={form.taxId} onChange={set('taxId')} inputMode="numeric" />
          </Field>
          <Field label="Address" optional htmlFor="org-address">
            <input id="org-address" className={s.input} value={form.address} onChange={set('address')} placeholder="District, street" autoComplete="street-address" />
          </Field>
          <Field label="Institution type" optional htmlFor="org-type">
            <input id="org-type" className={s.input} value={form.type} onChange={set('type')} placeholder="e.g. Health centre" />
          </Field>
          <Field label="Currency" hint="Used for amounts across the workspace">
            <Select label="Currency" value={form.currency} onChange={(v) => setForm((f) => ({ ...f, currency: v }))} options={CURRENCIES} />
          </Field>
          <Field label="Team language" hint="For your clerks' and accountants' screens">
            <Select label="Team language" value={form.language} onChange={(v) => setForm((f) => ({ ...f, language: v }))} options={LANGUAGES} />
          </Field>
        </div>
      </div>
    </SettingsPanel>
  );
}

/* ── My profile ───────────────────────────────────────────────────────────── */

function ProfileSection() {
  const { user } = useSupervisorWorkspace();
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
            <span className={s.prdMeta}>{ROLE_META.supervisor.label}</span>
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
            <input id="me-title" className={s.input} value={form.jobTitle} onChange={set('jobTitle')} placeholder="e.g. Head of pharmacy" autoComplete="organization-title" />
          </Field>
          <Field label="Phone" optional htmlFor="me-phone">
            <input id="me-phone" className={s.input} type="tel" value={form.phone} onChange={set('phone')} placeholder="+250 7…" autoComplete="tel" />
          </Field>
        </div>
      </div>
    </SettingsPanel>
  );
}
