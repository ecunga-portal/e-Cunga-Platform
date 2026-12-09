import { ConfirmModal } from '../../components/ConfirmModal.tsx';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { usePortalData } from '../../context/PortalStateContext.tsx';
import { ApiError, apiFetch } from '../../api/client.ts';
import ListPageControls from '../../components/ListPageControls.tsx';
import { usePagedList } from '../../hooks/usePagedList.ts';
import { useShellSearchQuery } from '../../hooks/useShellSearchQuery.ts';
import { InventoryFilterSelect } from '../../components/InventoryFilterSelect.tsx';
import ui from './DashboardUi.module.css';
import auth from '../auth/AuthForms.module.css';
import { AdminUserEditModal, AdminDeleteConfirmModal } from './adminPages.tsx';
import { DocumentViewerModal, InvoiceDocumentButtonGroup } from '../../components/InvoiceDocumentActions.tsx';
import { workflowLabel } from './roleUi.tsx';
import { useFlash } from '../../context/FlashContext.tsx';
import { countTeamSeats, planSeatLimit } from '../../utils/teamSeats.ts';
import type { PortalUser } from '../../types/portal.ts';

/** Fields the invite endpoint reports back (POST /workspace/users). */
/** In-stock row from GET /supplier-directory/:supplierId. */
interface SupplierCatalogRow {
  id: string;
  name: string;
  sku?: string;
  category?: string;
  quantity?: number;
  price?: number;
}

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

type TeamManageFocus = 'all' | 'accountant' | 'supplier';
type TeamRowIconKind = 'view' | 'edit' | 'delete' | 'toggle';

/** Caught errors carry a message; the API adds `body.error`. */
function errorText(e: unknown): string {
  return (e instanceof ApiError && e.body?.error) || (e instanceof Error && e.message) || '';
}

function SupervisorTeamRowIcon({ kind }: { kind: TeamRowIconKind }) {
  const c = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true } as const;
  if (kind === 'view') {
    return (
      <svg {...c}>
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" />
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.55" />
      </svg>
    );
  }
  if (kind === 'edit') {
    return (
      <svg {...c}>
        <path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'delete') {
    return (
      <svg {...c}>
        <path d="M3 6h18M8 6V4h8v2m2 0v14a2 2 0 01-2 2H8a2 2 0 01-2-2V6h12zM10 11v6M14 11v6" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'toggle') {
    return (
      <svg {...c}>
        <path d="M12 3v9" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
        <path d="M18.36 7.64a9 9 0 11-12.72 0" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
      </svg>
    );
  }
  return null;
}

/** Invite and manage clerk and accountant accounts; supplier accounts are linked via Suppliers / marketplace flows. */
export function SupervisorTeam({ manageFocus = 'all' }: { manageFocus?: TeamManageFocus } = {}) {
  const { t } = useI18n();
  const { showFlash } = useFlash();
  const { user: authUser } = useAuth();
  const { state, inviteWorkspaceUser, toggleWorkspaceUserActive, updateWorkspaceUser, deleteWorkspaceUser } = usePortalData();
  const location = useLocation();
  const navigate = useNavigate();
  const canModify = authUser?.role === 'supervisor' || authUser?.role === 'admin';
  const lockedRole = manageFocus === 'accountant' || manageFocus === 'supplier' ? manageFocus : null;
  const [form, setForm] = useState({
    email: '',
    fullName: '',
    role: lockedRole || 'clerk',
    jobTitle: '',
    phone: '',
    location: '',
    department: '',
  });
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>(lockedRole || 'all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [viewingUser, setViewingUser] = useState<PortalUser | null>(null);
  const [editingUser, setEditingUser] = useState<PortalUser | null>(null);
  const [deletingUser, setDeletingUser] = useState<PortalUser | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [toggleBusyId, setToggleBusyId] = useState<string | null>(null);
  const [viewingSupplierCatalog, setViewingSupplierCatalog] = useState<PortalUser | null>(null);
  const shellUserSearch = useShellSearchQuery();
  const linkedSupplierCompanyIds = useMemo(
    () => new Set((state.company?.linkedSupplierCompanyIds || []).map(String)),
    [state.company?.linkedSupplierCompanyIds]
  );
  const seatLimit = planSeatLimit(state.company?.plan);
  const teamSeatCount = useMemo(
    () => countTeamSeats(state.users, state.company?.id),
    [state.users, state.company?.id]
  );
  const teamSeatsFull = seatLimit !== null && teamSeatCount >= seatLimit;

  useEffect(() => {
    if (!location.state?.openInvite) return;
    if (lockedRole === 'supplier') {
      navigate(`/app/${authUser?.role || 'supervisor'}/supplier-directory`, { replace: true, state: {} });
      return;
    }
    setShowInviteForm(true);
    requestAnimationFrame(() => {
      document.getElementById('supervisor-invite-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.state, location.pathname, navigate, lockedRole, authUser?.role]);

  useEffect(() => {
    function onOpenInvite() {
      if (lockedRole === 'supplier') {
        navigate(`/app/${authUser?.role || 'supervisor'}/supplier-directory`);
        return;
      }
      setShowInviteForm(true);
      requestAnimationFrame(() => {
        document.getElementById('supervisor-invite-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    window.addEventListener('ecunga-supervisor-team-open-invite', onOpenInvite);
    return () => window.removeEventListener('ecunga-supervisor-team-open-invite', onOpenInvite);
  }, [lockedRole, navigate, authUser?.role]);

  useEffect(() => {
    if (lockedRole) {
      setRoleFilter(lockedRole);
      setForm((f) => ({ ...f, role: lockedRole }));
      return;
    }
    setRoleFilter('all');
    setForm((f) => ({ ...f, role: 'clerk' }));
  }, [lockedRole]);

  /** Supervisors do not invite suppliers from this form (use supplier directory / other flows). */
  useEffect(() => {
    if (lockedRole || form.role !== 'supplier') return;
    setForm((f) => ({ ...f, role: 'clerk' }));
  }, [lockedRole, form.role]);

  const effectiveRoleFilter = lockedRole || roleFilter;

  const buyerCompanyId = state.company?.id != null ? String(state.company.id) : '';

  const rows = state.users
    .filter((entry) => {
      if (lockedRole === 'supplier') {
        const cid = entry.companyId != null ? String(entry.companyId) : '';
        const isLinked = linkedSupplierCompanyIds.has(cid);
        const isLegacyOnBuyer = buyerCompanyId && cid === buyerCompanyId;
        if (!isLinked && !isLegacyOnBuyer) return false;
      }
      const searchText = `${entry.fullName} ${entry.email}`.toLowerCase();
      const tokens = [search, shellUserSearch]
        .map((s) => String(s || '').trim().toLowerCase())
        .filter(Boolean);
      const matchesSearch = tokens.length === 0 || tokens.every((tok) => searchText.includes(tok));
      const matchesRole = effectiveRoleFilter === 'all' || entry.role === effectiveRoleFilter;
      const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' ? entry.isActive : !entry.isActive);
      return matchesSearch && matchesRole && matchesStatus;
    })
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  const usersPager = usePagedList(rows, { resetKey: `${search}|${shellUserSearch}|${effectiveRoleFilter}|${statusFilter}` });

  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inviteBusy) return;
    setInviteBusy(true);
    try {
      const data = await inviteWorkspaceUser(form);
      if (data?.inviteEmailSent && data?.inviteEmailKind === 'otp') {
        showFlash(t('app.supervisor.teamInviteSuccessOtp'), 'ok');
      } else if (data?.inviteEmailSent && data?.inviteEmailKind === 'temporary_password') {
        showFlash(t('app.supervisor.teamInviteSuccessTempPasswordEmail'), 'ok');
      } else if (data?.temporaryPassword) {
        showFlash(t('app.supervisor.teamInviteSuccessTempPasswordManual', { password: data.temporaryPassword }), 'ok');
      }
      setForm({ email: '', fullName: '', role: lockedRole || 'clerk', jobTitle: '', phone: '', location: '', department: '' });
      setShowInviteForm(false);
    } catch (err) {
      showFlash((err instanceof Error && err.message) || t('app.supervisor.teamInviteError'), 'error');
    } finally {
      setInviteBusy(false);
    }
  }

  return (
    <div className={ui.adminUsersBoard}>
      <div className={ui.adminUsersTop}>
        <div>
          <h1 className={ui.adminUsersTitle}>
            {manageFocus === 'accountant'
              ? t('app.supervisor.teamAccountantsTitle')
              : manageFocus === 'supplier'
                ? t('app.supervisor.teamSuppliersTitle')
                : t('app.supervisor.teamTitle')}
          </h1>
          <p className={ui.adminUsersLead}>
            {manageFocus === 'accountant'
              ? t('app.supervisor.teamAccountantsLead')
              : manageFocus === 'supplier'
                ? t('app.supervisor.teamSuppliersLead')
                : t('app.supervisor.teamLead')}
          </p>
        </div>
        {canModify && (
          <button
            type="button"
            className={ui.adminUsersAddBtn}
            onClick={() =>
              manageFocus === 'supplier'
                ? navigate(`/app/${authUser?.role || 'supervisor'}/supplier-directory`)
                : setShowInviteForm((c) => !c)
            }
            disabled={manageFocus === 'supplier' ? false : teamSeatsFull}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14M19 7h-4M7 19v-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            {manageFocus === 'supplier'
              ? t('app.supervisor.teamAddSupplier')
              : manageFocus === 'accountant'
                ? t('app.supervisor.teamAddAccountant')
                : t('app.supervisor.teamAddUser')}
          </button>
        )}
      </div>

      {showInviteForm && manageFocus !== 'supplier' && canModify ? (
        <section id="supervisor-invite-section" className={ui.adminUsersInviteCard}>
          <div className={ui.adminCardHead}>
            <div>
              <h2 className={ui.adminUsersSectionTitle}>
                {manageFocus === 'accountant' ? t('app.supervisor.teamInviteTitleAccountant') : t('app.supervisor.teamInviteTitle')}
              </h2>
              <p className={ui.adminUsersSectionMeta}>
                {manageFocus === 'accountant' ? t('app.supervisor.teamInviteMetaAccountant') : t('app.supervisor.teamInviteMeta')}
              </p>
            </div>
          </div>
          <form onSubmit={invite} className={ui.adminUsersInviteForm}>
            <input
              className={ui.input}
              placeholder={t('app.supervisor.teamFieldEmail')}
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
            <input
              className={ui.input}
              placeholder={t('app.supervisor.teamFieldName')}
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            {lockedRole ? (
              <span className={ui.adminUsersSectionMeta} style={{ alignSelf: 'center', padding: '0 0.25rem' }}>
                {t(`roles.${lockedRole}`)}
              </span>
            ) : (
              <InventoryFilterSelect
                value={form.role}
                onChange={(val) => setForm({ ...form, role: val })}
                options={[
                  { value: 'clerk', label: t('app.supervisor.teamRoleClerk') },
                  { value: 'accountant', label: t('app.supervisor.teamRoleAccountant') },
                ]}
              />
            )}
            <input
              className={ui.input}
              placeholder={t('app.supervisor.teamFieldTeam')}
              value={form.jobTitle}
              onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
            />
            <input
              className={ui.input}
              type="tel"
              autoComplete="tel"
              placeholder={t('app.supervisor.teamFieldPhone')}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <input
              className={ui.input}
              placeholder={t('app.supervisor.teamFieldLocation')}
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />
            <input
              className={ui.input}
              placeholder={t('app.supervisor.teamFieldDepartment')}
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
            />
            <button
              type="submit"
              className={ui.adminPrimaryBtn}
              disabled={inviteBusy || teamSeatsFull}
            >
              {inviteBusy ? (
                <span className={ui.adminModalBtnContent}>
                  <span className={ui.adminBtnSpinner} aria-hidden />
                  {t('app.supervisor.teamInviteSubmitting')}
                </span>
              ) : manageFocus === 'accountant' ? (
                t('app.supervisor.teamSaveAccountant')
              ) : (
                t('app.supervisor.teamSaveUser')
              )}
            </button>
          </form>
        </section>
      ) : null}

      <SupervisorUserViewModal isOpen={Boolean(viewingUser)} user={viewingUser} onClose={() => setViewingUser(null)} />
      <AdminUserEditModal
        isOpen={Boolean(editingUser)}
        user={editingUser}
        onClose={() => setEditingUser(null)}
        onSave={async (patch) => {
          if (!editingUser) return;
          try {
            await updateWorkspaceUser(editingUser.id, patch);
            setEditingUser(null);
            showFlash(t('app.supervisor.teamUserUpdated'), 'ok');
          } catch (err) {
            showFlash((err instanceof Error && err.message) || 'Unable to update user.', 'error');
          }
        }}
        isPlatformTenant={false}
        supervisorOperationalRoster
        supervisorOperationalIncludeSupplier={manageFocus === 'supplier'}
      />
      <AdminDeleteConfirmModal
        isOpen={Boolean(deletingUser)}
        user={deletingUser}
        onClose={() => setDeletingUser(null)}
        onConfirm={async () => {
          if (deletingUser?.id === authUser?.id) {
            showFlash(t('app.supervisor.teamCannotDeleteSelf'), 'warn');
            throw new Error('Cannot delete self');
          }
          const removed = deletingUser;
          if (!removed) return;
          try {
            await deleteWorkspaceUser(removed.id);
            showFlash(
              t('app.supervisor.teamUserDeleted', { name: removed.fullName || removed.email || 'Member' }),
              'ok'
            );
          } catch (err) {
            showFlash((err instanceof Error && err.message) || 'Unable to delete user.', 'error');
            throw err;
          }
        }}
      />

      <section className={ui.adminUsersLedgerCard}>
        <p className={ui.adminUsersSectionMeta} style={{ margin: '0 0 0.75rem' }}>
          {manageFocus === 'supplier' ? t('app.supervisor.teamSuppliersRosterHint') : t('app.supervisor.teamRosterHint')}
        </p>
        <div className={`${ui.adminUsersFilterRow} ${ui.supervisorTeamFilterRow}`}>
          <label className={ui.adminUsersSearchField}>
            <span className={ui.adminUsersFieldLabel}>{t('app.supervisor.teamSearchLabel')}</span>
            <div className={ui.adminUsersSearchInputWrap}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Zm8 2-4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <input
                className={ui.adminUsersSearchInput}
                placeholder={t('app.supervisor.teamSearchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </label>
          {lockedRole ? null : (
            <label className={ui.adminUsersFilterField}>
              <span className={ui.adminUsersFieldLabel}>{t('app.supervisor.teamRoleFilter')}</span>
              <InventoryFilterSelect
                value={roleFilter}
                onChange={setRoleFilter}
                options={[
                  { value: 'all', label: t('app.supervisor.teamFilterAll') },
                  { value: 'supervisor', label: t('roles.supervisor') },
                  { value: 'clerk', label: t('roles.clerk') },
                  { value: 'accountant', label: t('roles.accountant') },
                  { value: 'supplier', label: t('roles.supplier') },
                ]}
              />
            </label>
          )}
          <label className={ui.adminUsersFilterField}>
            <span className={ui.adminUsersFieldLabel}>{t('app.supervisor.teamStatusFilter')}</span>
            <InventoryFilterSelect
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: t('app.supervisor.teamFilterAll') },
                { value: 'active', label: t('app.supervisor.teamStatusActive') },
                { value: 'inactive', label: t('app.supervisor.teamStatusInactive') },
              ]}
            />
          </label>
        </div>

        <div className={ui.adminUsersTableWrap}>
          <div className={`${ui.adminUsersTableHead} ${ui.supervisorTeamRosterGrid}`}>
            <span>{t('app.supervisor.teamColIdentity')}</span>
            <span>{t('app.supervisor.teamColRole')}</span>
            <span>{t('app.supervisor.teamColStatus')}</span>
            <span>{t('app.supervisor.teamColAdded')}</span>
            <span>{t('app.supervisor.teamColActions')}</span>
          </div>

        <div className={ui.adminUsersRows}>
          {rows.length ? (
            usersPager.pageSlice.map((entry, index) => (
              <article key={entry.id} className={`${ui.adminUsersRow} ${ui.supervisorTeamRosterGrid}`}>
                <div className={`${ui.adminUsersIdentity} ${ui.supervisorTeamIdentity}`}>
                  {entry.incrementalId != null ? (
                    <p className={ui.adminUsersRecordId} title="Record ID">
                      ID {entry.incrementalId}
                    </p>
                  ) : null}
                  <p className={ui.adminUsersName}>{entry.fullName}</p>
                  <p className={ui.adminUsersEmail}>{entry.email}</p>
                </div>
                <div>
                  <span className={ui.adminUsersRoleSelect}>{entry.role}</span>
                </div>
                <div>
                  {entry.role === 'supplier' && entry.isActive && linkedSupplierCompanyIds.has(String(entry.companyId)) ? (
                    <span className={ui.adminUsersStatusConnected}>
                      <svg width={12} height={12} viewBox="0 0 24 24" fill="none" aria-hidden>
                        <path d="M20 6L9 17l-5-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      {t('app.supervisor.teamStatusConnected')}
                    </span>
                  ) : (
                    <span
                      className={
                        entry.isActive ? ui.adminUsersStatusActive : index % 3 === 1 ? ui.adminUsersStatusPending : ui.adminUsersStatusInactive
                      }
                    >
                      {entry.isActive ? t('app.supervisor.teamStatusActive') : t('app.supervisor.teamStatusInactive')}
                    </span>
                  )}
                </div>
                <div className={ui.adminUsersDate}>—</div>
                <div className={ui.adminUsersActions}>
                  <div className={ui.supervisorTeamRowActions}>
                    <button
                      type="button"
                      className={ui.supervisorClerkIconBtn}
                      onClick={() => {
                        if (entry.role === 'supplier') {
                          // Load supplier catalog details for viewing
                          setViewingSupplierCatalog(entry);
                        } else {
                          setViewingUser(entry);
                        }
                      }}
                      aria-label={t('app.supervisor.teamActionView')}
                      title={t('app.supervisor.teamActionView')}
                    >
                      <SupervisorTeamRowIcon kind="view" />
                    </button>
                    {canModify && ['clerk', 'accountant'].includes(entry.role) && (
                      <button
                        type="button"
                        className={ui.supervisorClerkIconBtn}
                        onClick={() => setEditingUser(entry)}
                        aria-label={t('app.supervisor.teamActionEdit')}
                        title={t('app.supervisor.teamActionEdit')}
                      >
                        <SupervisorTeamRowIcon kind="edit" />
                      </button>
                    )}
                    {canModify && (
                      <button
                        type="button"
                        className={`${ui.supervisorClerkIconBtn} ${ui.supervisorTeamIconBtnDanger}`}
                        onClick={() => {
                          if (entry.id === authUser?.id) {
                            showFlash(t('app.supervisor.teamCannotDeleteSelf'), 'warn');
                            return;
                          }
                          setDeletingUser(entry);
                        }}
                        disabled={entry.id === authUser?.id}
                        aria-label={t('app.supervisor.teamActionDelete')}
                        title={t('app.supervisor.teamActionDelete')}
                      >
                        <SupervisorTeamRowIcon kind="delete" />
                      </button>
                    )}
                    {canModify && (
                      <button
                        type="button"
                        className={ui.supervisorClerkIconBtn}
                        disabled={toggleBusyId === entry.id}
                        aria-busy={toggleBusyId === entry.id}
                        onClick={async () => {
                          if (toggleBusyId) return;
                          setToggleBusyId(entry.id);
                          try {
                            await toggleWorkspaceUserActive(entry.id);
                            showFlash(t('app.supervisor.teamAccessUpdated'), 'ok');
                          } catch (err) {
                            showFlash((err instanceof Error && err.message) || 'Unable to update access.', 'error');
                          } finally {
                            setToggleBusyId(null);
                          }
                        }}
                        aria-label={entry.isActive ? t('app.supervisor.teamDeactivate') : t('app.supervisor.teamActivate')}
                        title={entry.isActive ? t('app.supervisor.teamDeactivate') : t('app.supervisor.teamActivate')}
                      >
                        {toggleBusyId === entry.id ? (
                          <span className={`${ui.adminBtnSpinner} ${ui.adminBtnSpinnerDark}`} aria-hidden />
                        ) : (
                          <SupervisorTeamRowIcon kind="toggle" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            ))
          ) : (
            <p className={ui.adminUsersSectionMeta}>
              {manageFocus === 'supplier' ? t('app.supervisor.teamSuppliersEmpty') : t('app.supervisor.teamEmpty')}
            </p>
          )}
        </div>
        </div>
        <ListPageControls
          variant="table"
          rangeFrom={usersPager.rangeFrom}
          rangeTo={usersPager.rangeTo}
          total={usersPager.total}
          page={usersPager.page}
          pageCount={usersPager.pageCount}
          pagerNums={usersPager.pagerNums}
          onPrev={usersPager.goPrev}
          onNext={usersPager.goNext}
          onSelectPage={usersPager.setPage}
          canPrev={usersPager.canPrev}
          canNext={usersPager.canNext}
        />
      </section>

      <SupplierCatalogViewModal 
        isOpen={Boolean(viewingSupplierCatalog)} 
        supplier={viewingSupplierCatalog} 
        onClose={() => setViewingSupplierCatalog(null)} 
      />
    </div>
  );
}

interface SupplierCatalogViewModalProps {
  isOpen: boolean;
  supplier: PortalUser | null;
  onClose: () => void;
}

export function SupplierCatalogViewModal({ isOpen, supplier, onClose }: SupplierCatalogViewModalProps) {
  const [catalogItems, setCatalogItems] = useState<SupplierCatalogRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !supplier) return;

    setLoading(true);
    const loadCatalog = async () => {
      try {
        // Load supplier catalog from their company ID or supplier ID
        const response = await apiFetch<{ supplier?: { catalog?: SupplierCatalogRow[] } } | null>(
          `/supplier-directory/${supplier.companyId || supplier.id}`
        );
        const allCatalogItems = response?.supplier?.catalog || [];
        // Filter to show only items in stock (quantity > 0)
        const inStockItems = allCatalogItems.filter((item) => Number(item.quantity || 0) > 0);
        setCatalogItems(inStockItems);
      } catch (error) {
        console.error('Failed to load supplier catalog:', error);
        setCatalogItems([]);
      } finally {
        setLoading(false);
      }
    };
    loadCatalog();
  }, [isOpen, supplier]);

  if (!isOpen || !supplier) return null;

  return (
    <div className={ui.adminModalOverlay} onClick={onClose} role="dialog" aria-modal="true">
      <section
        className={`${ui.adminModalInvite} ${ui.supervisorUserViewCard}`}
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '600px' }}
      >
        <header className={`${ui.adminCardHead} ${ui.supervisorUserViewHead}`}>
          <div className={ui.supervisorUserViewHeadText}>
            <h2 className={ui.adminUsersSectionTitle}>{supplier.companyName || supplier.fullName || 'Supplier'}</h2>
            <p className={ui.adminUsersSectionMeta}>{supplier.email}</p>
          </div>
          <button type="button" className={ui.adminModalClose} onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className={`${ui.adminUsersInviteFormModal} ${ui.supervisorUserViewBody}`}>
          <dl className={ui.supervisorUserViewDl}>
            <div>
              <dt>Contact</dt>
              <dd>{supplier.fullName || '—'}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{supplier.email || '—'}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{supplier.phone || '—'}</dd>
            </div>
            <div>
              <dt>Location</dt>
              <dd>{supplier.location || '—'}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{supplier.isActive ? 'Active' : 'Inactive'}</dd>
            </div>
          </dl>

          <section className={ui.supervisorFinanceCard} aria-labelledby="supplier-catalog-title" style={{ marginTop: '1.5rem' }}>
            <div className={ui.supervisorSectionHead}>
              <div>
                <h3 id="supplier-catalog-title" className={ui.supervisorSectionTitle}>
                  Supplier Catalog (In Stock)
                </h3>
                <p className={ui.supervisorSectionMeta}>{catalogItems.length} items available</p>
              </div>
            </div>
            <div className={ui.supervisorFinanceList} style={{ maxHeight: '400px', overflowY: 'auto' }}>
              {loading ? (
                <p className={ui.supervisorSectionMeta}>Loading catalog...</p>
              ) : catalogItems.length ? (
                catalogItems.map((item) => (
                  <article key={item.id} className={ui.supervisorFinanceRow}>
                    <div>
                      <p className={ui.supervisorFinanceTitle}>{item.name}</p>
                      <p className={ui.supervisorActivityMeta} style={{ fontSize: '0.72rem', marginTop: '0.15rem' }}>
                        {item.sku ? `SKU: ${item.sku} · ` : ''}
                        {item.category || 'General'} · Qty: {item.quantity}
                      </p>
                    </div>
                    <span className={ui.supervisorFinanceStatus} style={{ alignSelf: 'center', padding: '0.15rem 0.45rem', fontSize: '0.72rem', fontWeight: 800, borderRadius: '4px' }}>
                      {item.price ? `${item.price.toLocaleString()} RWF` : '—'}
                    </span>
                  </article>
                ))
              ) : (
                <p className={ui.supervisorSectionMeta}>No catalog items available.</p>
              )}
            </div>
          </section>
        </div>
      </section>
    </div>
  );
}

interface SupervisorUserViewModalProps {
  isOpen: boolean;
  user: PortalUser | null;
  onClose: () => void;
}

export function SupervisorUserViewModal({ isOpen, user, onClose }: SupervisorUserViewModalProps) {
  const { t } = useI18n();
  const { state } = usePortalData();
  const [docPreview, setDocPreview] = useState<{ url: string; title: string } | null>(null);
  const accountantInvoices = useMemo(() => {
    if (!user || user.role !== 'accountant') return [];
    // Show all invoices in the organization for accountants
    return [...(state.invoices || [])].sort(
      (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
    );
  }, [state.invoices, user]);

  if (!isOpen || !user) return null;
  return (
    <>
    <div className={ui.adminModalOverlay} onClick={onClose} role="dialog" aria-modal="true">
      <section
        className={`${ui.adminModalInvite} ${ui.supervisorUserViewCard}`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className={`${ui.adminCardHead} ${ui.supervisorUserViewHead}`}>
          <div className={ui.supervisorUserViewHeadText}>
            <h2 className={ui.adminUsersSectionTitle}>User details</h2>
            <p className={ui.adminUsersSectionMeta}>{user.email}</p>
          </div>
          <button type="button" className={ui.adminModalClose} onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className={`${ui.adminUsersInviteFormModal} ${ui.supervisorUserViewBody}`}>
          {user.role === 'accountant' ? (
            <div className={ui.supervisorUserViewStack}>
              <dl className={ui.supervisorUserViewDl}>
                <div>
                  <dt>Name</dt>
                  <dd>{user.fullName}</dd>
                </div>
                <div>
                  <dt>{t('app.supervisor.workspaceRoleLabel')}</dt>
                  <dd>{t(`roles.${user.role}`)}</dd>
                </div>
                <div>
                  <dt>{t('app.supervisor.teamFieldTeam')}</dt>
                  <dd>{(user.jobTitle || user.team || '').trim() || '—'}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{user.phone || '—'}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>{user.location || '—'}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{user.isActive ? 'Active' : 'Inactive'}</dd>
                </div>
              </dl>
              <section className={ui.supervisorFinanceCard} aria-labelledby="supervisor-accountant-docs-title">
                <div className={ui.supervisorSectionHead}>
                  <div>
                    <h3 id="supervisor-accountant-docs-title" className={ui.supervisorSectionTitle}>
                      Accountant documents
                    </h3>
                    <p className={ui.supervisorSectionMeta}>Invoices and supporting documents for this accountant.</p>
                    <p className={ui.supervisorAccountantWorkflowHint}>
                      {t('app.supervisor.supervisorAccountantDocsWorkflow')}
                    </p>
                  </div>
                </div>
                <div className={`${ui.supervisorFinanceList} ${ui.supervisorUserViewDocList}`}>
                  {accountantInvoices.length ? (
                    accountantInvoices.map((invoice) => (
                      <article key={invoice.id} className={ui.supervisorFinanceRow}>
                        <div>
                          <p className={ui.supervisorFinanceTitle}>{invoice.reference}</p>
                          <InvoiceDocumentButtonGroup
                            invoice={invoice}
                            onPreview={(url, title) => setDocPreview({ url, title })}
                          />
                        </div>
                        <span className={ui.supervisorFinanceStatus}>{workflowLabel(invoice.status)}</span>
                      </article>
                    ))
                  ) : (
                    <p className={ui.supervisorSectionMeta}>No invoice activity linked to this accountant yet.</p>
                  )}
                </div>
              </section>
            </div>
          ) : user.role === 'clerk' ? (
            <div className={ui.supervisorUserViewStack}>
              <dl className={ui.supervisorUserViewDl}>
                <div>
                  <dt>Name</dt>
                  <dd>{user.fullName}</dd>
                </div>
                <div>
                  <dt>{t('app.supervisor.workspaceRoleLabel')}</dt>
                  <dd>{t(`roles.${user.role}`)}</dd>
                </div>
                <div>
                  <dt>{t('app.supervisor.teamFieldTeam')}</dt>
                  <dd>{(user.jobTitle || user.team || '').trim() || '—'}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{user.phone || '—'}</dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>{user.location || '—'}</dd>
                </div>
                <div>
                  <dt>Department</dt>
                  <dd>{user.department || '—'}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{user.isActive ? 'Active' : 'Inactive'}</dd>
                </div>
              </dl>
              
              <section className={ui.supervisorFinanceCard} aria-labelledby="supervisor-clerk-usage-title" style={{ marginTop: 0 }}>
                <div className={ui.supervisorSectionHead}>
                  <div>
                    <h3 id="supervisor-clerk-usage-title" className={ui.supervisorSectionTitle}>
                      Clerk Stock Usage & Assigned Inventory
                    </h3>
                    <p className={ui.supervisorSectionMeta}>Details of items assigned to this clerk and their consumption history.</p>
                  </div>
                </div>
                
                <div className={ui.clerkStockDetailsGrid}>
                  <div>
                    <h4 className={ui.clerkDetailsSubtitle}>Recent Consumption History</h4>
                    <div className={ui.supervisorFinanceList} style={{ maxHeight: '240px', overflowY: 'auto' }}>
                      {state.consumptions.filter(c => c.clerkId === user.id).length ? (
                        [...(state.consumptions || [])]
                          .filter(c => c.clerkId === user.id)
                          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                          .map((c) => (
                            <article key={c.id} className={ui.supervisorFinanceRow}>
                              <div>
                                <p className={ui.supervisorFinanceTitle}>{c.itemName}</p>
                                <p className={ui.supervisorActivityMeta} style={{ fontSize: '0.72rem', marginTop: '0.15rem' }}>
                                  {new Date(c.createdAt).toLocaleDateString()} at {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                  {c.purpose ? ` · Purpose: ${c.purpose}` : ''}
                                </p>
                              </div>
                              <span className={ui.clerkDeltaWarn} style={{ alignSelf: 'center', background: 'var(--ec-neutral-light)', color: 'var(--ec-text)', padding: '0.15rem 0.45rem', fontSize: '0.72rem', fontWeight: 800, borderRadius: '4px' }}>
                                -{c.quantity} {c.unit}
                              </span>
                            </article>
                          ))
                      ) : (
                        <p className={ui.supervisorSectionMeta}>No recent consumption recorded by this clerk.</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <h4 className={ui.clerkDetailsSubtitle}>Assigned Stock Items</h4>
                    <div className={ui.supervisorFinanceList} style={{ maxHeight: '240px', overflowY: 'auto' }}>
                      {state.stockItems.filter(i => i.ownerId === user.id).length ? (
                        state.stockItems
                          .filter(i => i.ownerId === user.id)
                          .map((i) => (
                            <article key={i.id} className={ui.supervisorFinanceRow}>
                              <div>
                                <p className={ui.supervisorFinanceTitle}>{i.name}</p>
                                <p className={ui.supervisorActivityMeta} style={{ fontSize: '0.72rem', marginTop: '0.15rem' }}>
                                  SKU: {i.sku || '—'} · Location: {i.location || '—'}
                                </p>
                              </div>
                              <span className={ui.supervisorFinanceStatus} style={{ alignSelf: 'center', padding: '0.15rem 0.45rem', fontSize: '0.72rem', fontWeight: 800, borderRadius: '4px' }}>
                                {i.quantity} {i.unit}
                              </span>
                            </article>
                          ))
                      ) : (
                        <p className={ui.supervisorSectionMeta}>No stock items assigned to this clerk.</p>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          ) : (
            <dl className={ui.supervisorUserViewDl}>
              <div>
                <dt>Name</dt>
                <dd>{user.fullName}</dd>
              </div>
              <div>
                <dt>{t('app.supervisor.workspaceRoleLabel')}</dt>
                <dd>{t(`roles.${user.role}`)}</dd>
              </div>
              <div>
                <dt>{t('app.supervisor.teamFieldTeam')}</dt>
                <dd>{(user.jobTitle || user.team || '').trim() || '—'}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{user.phone || '—'}</dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>{user.location || '—'}</dd>
              </div>
              <div>
                <dt>Department</dt>
                <dd>{user.department || '—'}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{user.isActive ? 'Active' : 'Inactive'}</dd>
              </div>
            </dl>
          )}
        </div>
        <div className={`${ui.adminModalFoot} ${ui.supervisorUserViewFoot}`}>
          <button type="button" className={ui.adminPrimaryBtn} onClick={onClose}>
            Close
          </button>
        </div>
      </section>
    </div>
    <DocumentViewerModal
      open={Boolean(docPreview?.url)}
      title={docPreview?.title}
      url={docPreview?.url}
      onClose={() => setDocPreview(null)}
    />
    </>
  );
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
