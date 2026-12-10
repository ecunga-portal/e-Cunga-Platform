import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { useAuth } from '../../../context/AuthContext.tsx';
import { apiUploadMedia } from '../../../api/client.ts';
import { cleanRemoteLogoUrl } from '../../../utils/workspaceBranding.ts';
import { PortalNotificationPrefsCard, PortalPasswordChangeForm } from '../portalAccountPages.tsx';
import { Avatar, EmptyState, Field, Icon, PageHeader, cx, styles as s, type IconName } from './ui.tsx';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

type SettingsTab = 'profile' | 'facilities' | 'security' | 'notifications';

const NAV: { key: SettingsTab; label: string; icon: IconName }[] = [
  { key: 'profile', label: 'Business profile', icon: 'building' },
  { key: 'facilities', label: 'Connected facilities', icon: 'layers' },
  { key: 'security', label: 'Password & security', icon: 'shield' },
  { key: 'notifications', label: 'Notifications', icon: 'bell' },
];

function isTab(v: string | null): v is SettingsTab {
  return !!v && NAV.some((n) => n.key === v);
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
      <PageHeader eyebrow="Settings" title="Settings" subtitle="Your business profile, the facilities you serve, sign-in security and notifications." />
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
              <Icon name={n.icon} /> {n.label}
            </button>
          ))}
        </nav>
        <div className={s.stack}>
          {tab === 'profile' ? <ProfileSection /> : null}
          {tab === 'facilities' ? <FacilitiesSection /> : null}
          {tab === 'security' ? (
            <section className={s.card}>
              <div className={s.cardHead}>
                <div>
                  <h2 className={s.cardTitle}>Password & security</h2>
                  <p className={s.cardSub}>A one-time code is sent to your email to confirm a password change.</p>
                </div>
              </div>
              <div className={cx(s.cardBody, s.legacyHost)}>
                <PortalPasswordChangeForm />
              </div>
            </section>
          ) : null}
          {tab === 'notifications' ? (
            <section className={s.card}>
              <div className={s.cardHead}>
                <div>
                  <h2 className={s.cardTitle}>Notifications</h2>
                  <p className={s.cardSub}>Choose which emails you receive about orders, quotations and payments.</p>
                </div>
              </div>
              <div className={cx(s.cardBody, s.legacyHost)}>
                <PortalNotificationPrefsCard />
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ProfileSection() {
  const { user, state, refreshPortalState } = useSupplierWorkspace();
  const { updateProfile } = useAuth();
  const { showFlash } = useFlash();
  const [form, setForm] = useState({
    fullName: user?.fullName || '',
    jobTitle: user?.jobTitle || '',
    phone: user?.phone || '',
    location: user?.location || '',
  });
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const companyName = String(user?.companyName || state.company?.name || '');
  const logo = cleanRemoteLogoUrl(user?.logoUrl || state.company?.logoUrl || '');

  const dirty =
    form.fullName !== (user?.fullName || '') ||
    form.jobTitle !== (user?.jobTitle || '') ||
    form.phone !== (user?.phone || '') ||
    form.location !== (user?.location || '');

  async function save() {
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
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not save your profile.', 'error');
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
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not upload the logo.', 'error');
    } finally {
      setLogoBusy(false);
    }
  }

  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <h2 className={s.cardTitle}>Business profile</h2>
          <p className={s.cardSub}>Shown to health facilities on your quotations and supplier profile.</p>
        </div>
      </div>
      <div className={cx(s.cardBody, s.stack)}>
        <div className={s.profileHead}>
          <Avatar name={companyName || form.fullName} src={logo} className={s.profileAvatar} />
          <div style={{ display: 'grid', gap: '0.4em' }}>
            <span className={s.strong} style={{ fontSize: '1.1em' }}>
              {companyName || 'Your company'}
            </span>
            <span className={cx(s.small, s.muted)}>{user?.email}</span>
            <div className={s.row}>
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
          </div>
        </div>

        <div className={s.formGrid}>
          <Field label="Company name" hint="Contact e-Cunga support to change your registered company name.">
            <input className={s.input} value={companyName} disabled />
          </Field>
          <Field label="Email address" hint="Used to sign in and receive order notifications.">
            <input className={s.input} value={user?.email || ''} disabled />
          </Field>
          <Field label="Contact person">
            <input className={s.input} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </Field>
          <Field label="Job title" optional>
            <input className={s.input} value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} placeholder="e.g. Sales manager" />
          </Field>
          <Field label="Phone number" optional>
            <input className={s.input} type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+250 7…" />
          </Field>
          <Field label="Business address" optional>
            <input className={s.input} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="District, street" />
          </Field>
        </div>
        <div className={s.row} style={{ justifyContent: 'flex-end' }}>
          <button
            type="button"
            className={s.btn}
            disabled={!dirty || busy}
            onClick={() =>
              setForm({ fullName: user?.fullName || '', jobTitle: user?.jobTitle || '', phone: user?.phone || '', location: user?.location || '' })
            }
          >
            Discard
          </button>
          <button type="button" className={s.btnPrimary} disabled={!dirty || busy} onClick={save}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
    </section>
  );
}

function FacilitiesSection() {
  const { state } = useSupplierWorkspace();
  const groups = state.buyerSupervisorDirectory || [];
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <h2 className={s.cardTitle}>Connected health facilities</h2>
          <p className={s.cardSub}>Facilities that have added you as a supplier and can send you purchase orders.</p>
        </div>
        <span className={cx(s.small, s.muted)}>{state.buyerConnectionsCount || groups.length} connected</span>
      </div>
      {groups.length ? (
        <div className={s.orderList}>
          {groups.map((g) => (
            <div key={g.buyerCompanyId} className={s.orderRow} style={{ gridTemplateColumns: 'auto minmax(0,1fr) auto', cursor: 'default' }}>
              <Avatar name={g.buyerCompanyName} src={g.buyerLogoUrl} />
              <div className={s.orderMain}>
                <span className={s.orderFacility}>{g.buyerCompanyName}</span>
                <span className={s.orderMeta}>
                  {g.buyerIndustry || 'Health facility'}
                  {g.supervisors.length ? ` · ${g.supervisors.map((p) => p.fullName).filter(Boolean).slice(0, 2).join(', ')}` : ''}
                </span>
              </div>
              <span className={cx(s.small, s.muted)}>
                {g.supervisors.length} approver{g.supervisors.length === 1 ? '' : 's'}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon="building" title="No connected facilities yet" body="When a health facility adds you as a supplier, it appears here." />
      )}
    </section>
  );
}
