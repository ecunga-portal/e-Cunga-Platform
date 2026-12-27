/* Admin: companies waiting for registration approval. */
import { ConfirmModal } from '../../components/ConfirmModal.tsx';
import { useCallback, useEffect, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { usePortalData } from '../../context/PortalStateContext.tsx';
import { ApiError, apiFetch } from '../../api/client.ts';
import { InventoryFilterSelect } from '../../components/InventoryFilterSelect.tsx';
import ui from './DashboardUi.module.css';
import auth from '../auth/AuthForms.module.css';

/** Row from GET /registrations/companies. */
interface RegistrationCompany {
  id: string;
  name: string;
  industry?: string;
  type: string;
  location: string;
  address: string;
  legalName: string;
  taxId: string;
  currency: string;
  language: string;
  logoUrl: string;
  plan: string;
  usersLimit: number;
  skuLimit: number;
  registrationStatus?: string;
  isSupplierCompany: boolean;
  createdAt?: string;
  updatedAt?: string;
  contactEmail: string;
  contactName: string;
  contactPhone: string;
  contactJobTitle: string;
  contactTeam: string;
  contactLocation: string;
  contactRole: string;
}

/** Caught errors carry a message; the API adds `body.error`. */
function errorText(e: unknown): string {
  return (e instanceof ApiError && e.body?.error) || (e instanceof Error && e.message) || '';
}

function fmt(v: unknown): string {
  const s = v != null ? String(v).trim() : '';
  return s || '—';
}

function fmtSubmittedDate(iso: string | null | undefined): string {
  if (iso == null || iso === '') return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

function PendingCompanyDetailModal({ company, onClose }: { company: RegistrationCompany | null; onClose: () => void }) {
  if (!company) return null;

  return (
    <div className={ui.adminModalOverlay} onClick={onClose} role="dialog" aria-modal="true">
      <section
        className={`${ui.adminModalInvite} ${ui.supervisorUserViewCard} ${ui.pendingRegDetailModal}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className={`${ui.adminCardHead} ${ui.supervisorUserViewHead}`}>
          <div className={ui.supervisorUserViewHeadText}>
            <h2 className={ui.adminUsersSectionTitle}>Company registration details</h2>
            <p className={ui.adminUsersSectionMeta}>{fmt(company.name)}</p>
          </div>
          <button type="button" className={ui.adminModalClose} onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className={`${ui.adminUsersInviteFormModal} ${ui.supervisorUserViewBody}`}>
          <div className={ui.pendingRegDetailGrids}>
            <section className={ui.pendingRegDetailGrid} aria-labelledby="pending-reg-company-heading">
              <h3 id="pending-reg-company-heading" className={ui.pendingRegDetailGridTitle}>
                Company
              </h3>
              <dl className={ui.supervisorUserViewDl}>
                <div>
                  <dt>Company ID</dt>
                  <dd>{fmt(company.id)}</dd>
                </div>
                <div>
                  <dt>Legal name</dt>
                  <dd>{fmt(company.legalName)}</dd>
                </div>
                <div>
                  <dt>Industry</dt>
                  <dd>{fmt(company.industry)}</dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>{fmt(company.type)}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>{fmt(company.location)}</dd>
                </div>
                <div>
                  <dt>Address</dt>
                  <dd>{fmt(company.address)}</dd>
                </div>
                <div>
                  <dt>Tax ID</dt>
                  <dd>{fmt(company.taxId)}</dd>
                </div>
                <div>
                  <dt>Currency</dt>
                  <dd>{fmt(company.currency)}</dd>
                </div>
                <div>
                  <dt>Language</dt>
                  <dd>{fmt(company.language)}</dd>
                </div>
                <div>
                  <dt>Account kind</dt>
                  <dd>{company.isSupplierCompany ? 'Supplier' : 'Buyer organization'}</dd>
                </div>
                <div>
                  <dt>Submitted</dt>
                  <dd>{fmtSubmittedDate(company.createdAt)}</dd>
                </div>
                {company.logoUrl ? (
                  <div className={ui.pendingRegDetailLogoRow}>
                    <dt>Logo</dt>
                    <dd>
                      <img
                        src={company.logoUrl}
                        alt={`${company.name} logo`}
                        className={ui.pendingRegLogoPreview}
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                      <a
                        href={company.logoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={ui.pendingRegLogoLink}
                      >
                        Open full size ↗
                      </a>
                    </dd>
                  </div>
                ) : null}
              </dl>
            </section>
            <section className={ui.pendingRegDetailGrid} aria-labelledby="pending-reg-contact-heading">
              <h3 id="pending-reg-contact-heading" className={ui.pendingRegDetailGridTitle}>
                Primary contact
              </h3>
              <dl className={ui.supervisorUserViewDl}>
                <div>
                  <dt>Name</dt>
                  <dd>{fmt(company.contactName)}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{fmt(company.contactEmail)}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{fmt(company.contactPhone)}</dd>
                </div>
                <div>
                  <dt>Job title</dt>
                  <dd>{fmt(company.contactJobTitle)}</dd>
                </div>
                <div>
                  <dt>Team</dt>
                  <dd>{fmt(company.contactTeam)}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>{fmt(company.contactLocation)}</dd>
                </div>
                <div>
                  <dt>Role</dt>
                  <dd>{fmt(company.contactRole)}</dd>
                </div>
              </dl>
            </section>
          </div>
        </div>
        <div className={`${ui.adminModalFoot} ${ui.supervisorUserViewFoot}`}>
          <button type="button" className={ui.adminPrimaryBtn} onClick={onClose}>
            Close
          </button>
        </div>
      </section>
    </div>
  );
}

/** Platform-tenant supervisors: approve pending company registrations. */
export function SupervisorCompanyRegistrations() {
  const { t } = useI18n();
  const { refreshPortalState } = usePortalData();
  const [companies, setCompanies] = useState<RegistrationCompany[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [rejectingId, setRejectingId] = useState('');
  const [editingId, setEditingId] = useState('');
  const [editName, setEditName] = useState('');
  const [editIndustry, setEditIndustry] = useState('');
  const [editPlan, setEditPlan] = useState<string>('essential');
  // Number inputs store their raw string after the first edit; the API parses it.
  const [editUsersLimit, setEditUsersLimit] = useState<number | string>(3);
  const [editSkuLimit, setEditSkuLimit] = useState<number | string>(200);
  const [detailCompany, setDetailCompany] = useState<RegistrationCompany | null>(null);
  const [activeTab, setActiveTab] = useState<'pending' | 'active'>('pending');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ companies?: unknown } | null>('/registrations/companies');
      setCompanies(Array.isArray(data?.companies) ? (data.companies as RegistrationCompany[]) : []);
    } catch (e) {
      setError(errorText(e) || 'Unable to load list.');
      setCompanies([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function approve(companyId: string) {
    setBusyId(companyId);
    setError('');
    try {
      await apiFetch('/registrations/approve-company', {
        method: 'POST',
        body: JSON.stringify({ companyId }),
      });
      await load();
      await refreshPortalState();
    } catch (e) {
      setError(errorText(e) || 'Approval failed.');
    } finally {
      setBusyId('');
    }
  }

  async function reject(companyId: string) {
    setRejectingId(companyId);
  }

  async function handleRejectConfirm() {
    const companyId = rejectingId;
    if (!companyId) return;
    setBusyId(companyId);
    setError('');
    try {
      await apiFetch('/registrations/reject-company', {
        method: 'POST',
        body: JSON.stringify({ companyId }),
      });
      setRejectingId('');
      await load();
      await refreshPortalState();
    } catch (e) {
      setError(errorText(e) || 'Reject failed.');
    } finally {
      setBusyId('');
    }
  }

  async function saveEdit() {
    setBusyId(editingId);
    setError('');
    try {
      await apiFetch('/registrations/update-company', {
        method: 'PATCH',
        body: JSON.stringify({ companyId: editingId, name: editName, industry: editIndustry, plan: editPlan, usersLimit: editUsersLimit, skuLimit: editSkuLimit }),
      });
      setEditingId('');
      await load();
    } catch (e) {
      setError(errorText(e) || 'Update failed.');
    } finally {
      setBusyId('');
    }
  }

  function startEdit(c: RegistrationCompany) {
    setEditingId(c.id);
    setEditName(c.name);
    setEditIndustry(c.industry || '');
    setEditPlan(c.plan || 'essential');
    setEditUsersLimit(c.usersLimit || 3);
    setEditSkuLimit(c.skuLimit || 200);
  }

  const filteredCompanies = companies.filter(c => c.registrationStatus === activeTab);

  return (
    <>
      <div className={`${ui.adminUsersBoard} ${ui.pendingRegPage}`}>
        <div className={ui.adminUsersTop}>
          <div>
            <h1 className={ui.adminUsersTitle}>{t('nav.admin.company-registrations')}</h1>
            <p className={ui.adminUsersLead}>Check new companies and approve them so the supervisor can sign in.</p>
          </div>
          <button type="button" className={ui.adminUsersAddBtn} onClick={() => load()} disabled={loading}>
            Refresh
          </button>
        </div>
        {error ? (
          <p className={auth.error} role="alert">
            {error}
          </p>
        ) : null}
        {loading ? <p className={ui.adminUsersSectionMeta}>Loading…</p> : null}
          <div className={ui.adminUsersLedgerCard} style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', gap: '1rem', padding: '1rem', borderBottom: '1px solid #e2e8f0' }}>
              <button 
                type="button" 
                onClick={() => setActiveTab('pending')}
                style={{ fontWeight: activeTab === 'pending' ? 'bold' : 'normal', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                Pending Registrations
              </button>
              <button 
                type="button" 
                onClick={() => setActiveTab('active')}
                style={{ fontWeight: activeTab === 'active' ? 'bold' : 'normal', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                Active Companies
              </button>
            </div>
          </div>
          
        {!loading && !filteredCompanies.length ? <p className={ui.adminUsersSectionMeta}>No companies found.</p> : null}
        <section className={`${ui.adminUsersLedgerCard} ${ui.pendingRegTableWrap}`}>
        <div className={ui.adminUsersTableWrap}>
          <div className={`${ui.adminUsersTableHead} ${ui.pendingRegTableHead}`}>
            <span>Company</span>
            <span>Plan & Limits</span>
            <span>Contact</span>
            <span>Status</span>
            <span>Actions</span>
          </div>
          <div className={ui.adminUsersRows}>
            {filteredCompanies.map((c) => (
              <article key={c.id} className={`${ui.adminUsersRow} ${ui.pendingRegRow}`}>
                {editingId === c.id ? (
                  <div style={{
                    gridColumn: '1 / -1',
                    background: 'var(--ec-surface, #ffffff)',
                    border: '2px solid var(--ec-primary, #7c3aed)',
                    borderRadius: '10px',
                    padding: '1.25rem 1.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1rem',
                  }}>
                    <p style={{ fontWeight: '700', fontSize: '0.9rem', color: 'var(--ec-text, #0f172a)', margin: 0 }}>
                      Editing: {c.name}
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: '600', color: '#475569' }}>
                        Company Name
                        <input className={ui.input} value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Company Name" />
                      </label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: '600', color: '#475569' }}>
                        Industry
                        <input className={ui.input} value={editIndustry} onChange={(e) => setEditIndustry(e.target.value)} placeholder="Industry" />
                      </label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: '600', color: '#475569' }}>
                        Subscription Plan
                        <InventoryFilterSelect
                          value={editPlan}
                          onChange={setEditPlan}
                          options={[
                            { value: 'essential', label: 'Essential' },
                            { value: 'professional', label: 'Professional' },
                            { value: 'enterprise', label: 'Enterprise' },
                            { value: 'custom', label: 'Custom' },
                          ]}
                        />
                      </label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: '600', color: '#475569' }}>
                        Staff Seats Limit
                        <input className={ui.input} type="number" min="1" value={editUsersLimit} onChange={(e) => setEditUsersLimit(e.target.value)} placeholder="Users" />
                      </label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.8rem', fontWeight: '600', color: '#475569' }}>
                        SKU Limit
                        <input className={ui.input} type="number" min="1" value={editSkuLimit} onChange={(e) => setEditSkuLimit(e.target.value)} placeholder="SKUs" />
                      </label>
                    </div>
                    <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className={ui.adminGhostBtn}
                        disabled={busyId === c.id}
                        onClick={() => setEditingId('')}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className={ui.adminPrimaryBtn}
                        disabled={busyId === c.id}
                        onClick={saveEdit}
                      >
                        {busyId === c.id ? 'Saving…' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className={ui.pendingRegCell}>
                      <p className={ui.adminUsersName}>{c.name}</p>
                      <p className={ui.pendingRegCompanyMeta} title={c.id}>
                        {c.industry || '—'}
                      </p>
                    </div>
                    <div className={ui.pendingRegCell}>
                      <span style={{ textTransform: 'capitalize', fontWeight: 'bold' }}>{c.plan || 'Essential'}</span>
                      <p className={ui.pendingRegCompanyMeta}>
                        {c.usersLimit} Users · {c.skuLimit} SKUs
                      </p>
                    </div>
                    <div className={ui.pendingRegCell}>
                      <p className={ui.pendingRegContactPhoneOnly} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '150px' }}>{c.contactEmail || '—'}</p>
                    </div>
                    <div className={ui.adminUsersDate} style={{ textTransform: 'capitalize' }}>{c.registrationStatus}</div>
                    <div className={`${ui.pendingRegActions} ${ui.pendingRegActionsCell}`}>
                      <button
                        type="button"
                        className={`${ui.pendingRegBtn} ${ui.pendingRegBtnIconOnly} ${ui.pendingRegBtnGhost}`}
                        disabled={busyId === c.id}
                        onClick={() => setDetailCompany(c)}
                        aria-label="View registration details"
                        title="Details"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      </button>
                      {activeTab === 'pending' && (
                        <button
                          type="button"
                          className={`${ui.pendingRegBtn} ${ui.pendingRegBtnIconOnly} ${ui.pendingRegBtnApprove}`}
                          disabled={busyId === c.id}
                          onClick={() => approve(c.id)}
                          aria-label="Approve registration"
                          title="Approve"
                        >
                          {busyId === c.id ? (
                            <span aria-hidden>…</span>
                          ) : (
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M20 6L9 17l-5-5" />
                            </svg>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        className={`${ui.pendingRegBtn} ${ui.pendingRegBtnIconOnly} ${ui.pendingRegBtnGhost}`}
                        disabled={busyId === c.id}
                        onClick={() => startEdit(c)}
                        aria-label="Edit company plan and limits"
                        title="Edit"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </button>
                      {activeTab === 'pending' && (
                        <button
                          type="button"
                          className={`${ui.pendingRegBtn} ${ui.pendingRegBtnIconOnly} ${ui.pendingRegBtnDanger}`}
                          disabled={busyId === c.id}
                          onClick={() => reject(c.id)}
                          aria-label="Reject registration"
                          title="Reject"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M18 6L6 18M6 6l12 12" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </>
                )}
              </article>
            ))}
          </div>
        </div>
        </section>
      </div>
      <PendingCompanyDetailModal company={detailCompany} onClose={() => setDetailCompany(null)} />

      <ConfirmModal
        isOpen={Boolean(rejectingId)}
        title="Reject Registration"
        message="Are you sure you want to reject this company registration? This action will prevent the company from accessing the portal."
        confirmText="Reject Registration"
        cancelText="Cancel"
        isBusy={busyId === rejectingId}
        onConfirm={handleRejectConfirm}
        onClose={() => setRejectingId('')}
      />
    </>
  );
}
