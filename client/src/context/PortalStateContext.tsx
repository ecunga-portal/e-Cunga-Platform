import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, apiFetch, getToken } from '../api/client.ts';
import { useAuth } from './AuthContext.tsx';
import { createEmptyPortalState } from '../lib/emptyPortalState.ts';
import type {
  Consumption,
  MasterStockItem,
  PortalCompany,
  PortalMessage,
  PortalNotification,
  PortalState,
  RequisitionLine,
  RequisitionPriority,
  SupplierCatalogItem,
} from '../types/portal.ts';
/** Supplier catalog always uses the healthcare ecosystem master list (same pool as facility clerks). */
const SUPPLIER_MASTER_STOCK_SECTOR = 'Healthcare';
const PORTAL_STATE_CACHE_TTL_MS = 30000;  // 30s — was 15s, reduces server hammering
const MASTER_STOCK_CACHE_TTL_MS = 120000; // 2 min — was 60s

/** Portal state scoped to the active company; `company` is a stub when no company row is loaded. */
export type PortalWorkspaceState = Omit<PortalState, 'company'> & {
  company: Partial<PortalCompany> & Pick<PortalCompany, 'name'>;
};

type JsonPatch = Record<string, unknown>;

interface MasterCatalogInput {
  name: string;
  category: string;
  unit?: string;
  sector?: string;
  description?: string;
  suggestedMin?: number;
  suggestedMax?: number;
}

interface ConsumeStockInput {
  itemId: string;
  quantity: number;
  purpose?: string;
  consumptionKind?: Consumption['consumptionKind'];
  relatedRequisitionId?: string;
}

/** A line as submitted; the API stores a missing estimatedCost as 0. */
export type RequisitionLineInput = Omit<RequisitionLine, 'estimatedCost'> & { estimatedCost?: number };

/** Body of POST /workspace/users/invite. */
export interface InviteUserResult {
  inviteEmailSent?: boolean;
  inviteEmailKind?: string;
  temporaryPassword?: string;
}

/** Body of PATCH /workspace/users/:id/toggle-active. */
export interface ToggleUserActiveResult {
  allCompanyUsersDisabled?: boolean;
  companyName?: string;
}

interface RequisitionInput {
  title: string;
  lines?: RequisitionLineInput[];
  priority?: RequisitionPriority;
  location?: string;
  requestingDepartment?: string;
  deliveryNote?: string;
  clerkJustification?: string;
}

interface InvoicePaymentInput {
  paymentChannel?: string;
  paymentProofUrl?: string;
  dueDate?: string;
  paymentDeadline?: string;
}

/** One payment towards an approved bill; the server marks the bill paid once the total is reached. */
interface PartialPaymentInput {
  amount: number;
  paymentChannel?: string;
  paymentProofUrl?: string;
  /** When the next payment is due (the server reminds 7 days and 1 day before). */
  paymentDeadline?: string;
}

interface SupplierProformaInput {
  reference?: string;
  amount?: number | string;
  attachmentUrl?: string;
  notes?: string;
  currency?: string;
  lines?: unknown[];
}

type CatalogItemInput = Partial<SupplierCatalogItem> & {
  batchNumber?: string;
  expiryDate?: string;
  department?: string;
  imageUrl?: string;
};

interface InviteUserInput {
  email: string;
  fullName: string;
  role: string;
  jobTitle?: string;
  team?: string;
  phone?: string;
  location?: string;
  department?: string;
  companyName?: string;
  logoUrl?: string;
}

type CompanySettingsPatch = Partial<
  Pick<
    PortalCompany,
    | 'name'
    | 'type'
    | 'language'
    | 'currency'
    | 'industry'
    | 'legalName'
    | 'taxId'
    | 'address'
    | 'lowStockThreshold'
    | 'anomalyDetection'
    | 'auditRetention'
    | 'sessionTimeout'
    | 'logoUrl'
  >
> & { usersLimit?: number | string | null };

interface PortalMessageInput {
  toRole: string;
  title?: string;
  body?: string;
}

export interface RestockStockInput {
  itemId: string;
  /** Received quantity to add (must be greater than zero). */
  quantity: number;
  note?: string;
  batchNumber?: string;
  expiryDate?: string;
}

export interface PortalActions {
  refreshPortalState: (options?: { force?: boolean }) => Promise<void>;
  addStockItem: (payload: JsonPatch, actorId?: string) => Promise<void>;
  addMasterCatalogItem: (payload: MasterCatalogInput) => Promise<void>;
  updateStockItem: (itemId: string, payload: JsonPatch) => Promise<unknown>;
  deleteStockItem: (itemId: string) => Promise<void>;
  consumeStockItem: (input: ConsumeStockInput, actorId?: string) => Promise<void>;
  restockStockItem: (input: RestockStockInput) => Promise<void>;
  createRequisition: (payload: RequisitionInput) => Promise<void>;
  reviewRequisition: (
    requisitionId: string,
    decision: string,
    note?: string,
    supplierId?: string,
    /** Approving with these replaces the clerk's lines; quantity 0 removes an item. */
    lines?: RequisitionLineInput[]
  ) => Promise<void>;
  clerkProformaReview: (requisitionId: string, decision: string, note?: string) => Promise<void>;
  clerkUploadExternalProforma: (requisitionId: string, payload: JsonPatch) => Promise<void>;
  approveStockEditRequest: (requestId: string, reviewerNote?: string) => Promise<void>;
  rejectStockEditRequest: (requestId: string, reviewerNote?: string) => Promise<void>;
  accountantReviewInvoice: (invoiceId: string, decision: string, notes?: string) => Promise<void>;
  markInvoicePaid: (invoiceId: string, payload?: InvoicePaymentInput) => Promise<void>;
  markInvoiceCreditPurchase: (invoiceId: string, payload?: InvoicePaymentInput) => Promise<void>;
  recordPartialPayment: (invoiceId: string, payload: PartialPaymentInput) => Promise<void>;
  /** With installmentId the proof goes on that part payment only. */
  attachPaymentProof: (invoiceId: string, paymentProofUrl: string, installmentId?: string) => Promise<void>;
  submitSupplierProforma: (requisitionId: string, payload: SupplierProformaInput) => Promise<void>;
  submitAutoDraft: (requisitionId: string) => Promise<void>;
  updateAutoDraftLines: (requisitionId: string, payload: JsonPatch) => Promise<void>;
  cancelAutoDraft: (requisitionId: string) => Promise<void>;
  attachDeliveryNote: (invoiceId: string, deliveryNoteUrl?: string) => Promise<void>;
  attachFinalInvoice: (invoiceId: string, finalInvoiceUrl?: string) => Promise<void>;
  sendSupplierReceipt: (invoiceId: string, receiptUrl: string) => Promise<void>;
  upsertSupplierCatalogItem: (payload: CatalogItemInput) => Promise<void>;
  adjustSupplierStock: (
    listingId: string,
    payload: { direction: 'in' | 'out'; quantity: number; reason?: string; orderId?: string; orderRef?: string }
  ) => Promise<void>;
  deleteSupplierCatalogItem: (listingId: string) => Promise<void>;
  inviteWorkspaceUser: (payload: InviteUserInput) => Promise<InviteUserResult | null>;
  toggleWorkspaceUserActive: (userId: string) => Promise<ToggleUserActiveResult | null>;
  updateWorkspaceUser: (userId: string, patch: JsonPatch) => Promise<void>;
  deleteWorkspaceUser: (userId: string) => Promise<void>;
  patchCompanySettings: (patch: CompanySettingsPatch) => Promise<void>;
  sendPortalMessage: (message: PortalMessageInput) => Promise<void>;
  updateMyProfile: (patch: JsonPatch) => Promise<void>;
  switchCompany: () => Promise<void>;
  markNotificationRead: (notificationId: string) => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;
  markMessageRead: (messageId: string) => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
}

export interface PortalStateContextValue extends PortalActions {
  state: PortalWorkspaceState;
  apiMode: boolean | null;
  clerkUsesApi: boolean;
  supervisorUsesApi: boolean;
  accountantUsesApi: boolean;
  supplierUsesApi: boolean;
  adminUsesApi: boolean;
  portalUsesLive: boolean;
  portalLoading: boolean;
  portalError: boolean;
  portalErrorMessage: string | null;
  databaseUnavailable: boolean;
}

/** GET /portal/state always sends the full company row. */
type PortalStateResponse = Omit<PortalState, 'company'> & { company: PortalCompany };

interface CachedPortalState {
  data: PortalState;
  fetchedAt: number;
}

interface CachedMasterStock {
  rows: MasterStockItem[];
  fetchedAt: number;
}

/** Shape persisted under `ec_portal_state_cache` in localStorage. */
interface StoredPortalCache {
  uid?: string;
  data?: PortalState;
}

const PortalStateContext = createContext<PortalStateContextValue | null>(null);

function requireApiWorkspace(portalUsesLive: boolean) {
  if (!getToken()) {
    throw new Error('Sign in to continue.');
  }
  if (!portalUsesLive) {
    throw new Error(
      'Workspace requires a live database. Ensure MONGODB_URI is set, the API is running, and try again.'
    );
  }
}

export function PortalStateProvider({ children }: { children: ReactNode }) {
  const { user, bootstrapping, logout } = useAuth();
  const [apiMode, setApiMode] = useState<boolean | null>(null);
  const [liveState, setLiveState] = useState<PortalState | null>(() => {
    try {
      const stored = localStorage.getItem('ec_portal_state_cache');
      if (stored) {
        const parsed = JSON.parse(stored) as StoredPortalCache;
        // Basic check to ensure it's for the same user/role
        const uid = user?.id ? String(user.id).trim() : '';
        if (parsed.uid === uid && parsed.data) return parsed.data;
      }
    } catch (e) {
      console.warn('Failed to load portal cache', e);
    }
    return null;
  });
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const portalCacheRef = useRef(new Map<string, CachedPortalState>());
  const masterStockCacheRef = useRef(new Map<string, CachedMasterStock>());

  /** All workspace roles use the same MongoDB-backed API — no client mock. */
  const portalUsesLive = Boolean(user) && apiMode === true;

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ mode?: string } | null>('/health')
      .then((h) => {
        if (!cancelled) setApiMode(h?.mode === 'database');
      })
      .catch(() => {
        if (!cancelled) setApiMode(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setLiveState(null);
      setFetchError(null);
      setFetching(false);
      portalCacheRef.current.clear();
      masterStockCacheRef.current.clear();
    }
  }, [user]);

  const refreshPortalState = useCallback<PortalActions['refreshPortalState']>(async ({ force = false } = {}) => {
    if (!getToken() || !portalUsesLive) return;
    const uid = user?.id != null ? String(user.id).trim() : '';
    const userCompanyId = user?.companyId != null ? String(user.companyId).trim() : '';
    const role = user?.role || '';
    const cacheKey = `${uid}:${userCompanyId}:${role}`;
    const now = Date.now();
    const cached = !force ? portalCacheRef.current.get(cacheKey) : null;
    let hasShownCached = false;

    if (cached) {
      if (now - cached.fetchedAt <= PORTAL_STATE_CACHE_TTL_MS) {
        setLiveState(cached.data);
        return;
      }
      setLiveState(cached.data);
      hasShownCached = true;
    }

    if (!hasShownCached) {
      setFetching(true);
    }
    setFetchError(null);
    try {
      const data = await apiFetch<PortalStateResponse>('/portal/state');
      const isSupplier = role === 'supplier';
      const catalogSector = isSupplier
        ? SUPPLIER_MASTER_STOCK_SECTOR
        : (data?.company?.type || 'General');
      const sector = encodeURIComponent(catalogSector);
      const msPath = isSupplier
        ? `/master-stock/trending?sector=${sector}&days=120`
        : `/master-stock?sector=${sector}`;

      let masterStock: MasterStockItem[] | undefined = data?.masterStock;
      if (!masterStock) {
        const cachedMasterStock = !force ? masterStockCacheRef.current.get(msPath) : null;
        if (cachedMasterStock && now - cachedMasterStock.fetchedAt <= MASTER_STOCK_CACHE_TTL_MS) {
          masterStock = cachedMasterStock.rows;
        } else {
          const msData = await apiFetch<{ masterStock?: MasterStockItem[] } | null>(msPath);
          masterStock = msData?.masterStock || [];
          masterStockCacheRef.current.set(msPath, { rows: masterStock, fetchedAt: Date.now() });
        }
      } else {
        masterStockCacheRef.current.set(msPath, { rows: masterStock, fetchedAt: Date.now() });
      }
      const merged: PortalState = { ...data, masterStock };
      portalCacheRef.current.set(cacheKey, { data: merged, fetchedAt: Date.now() });
      setLiveState(merged);

      // Persist to local storage for instant loading on next session
      try {
        localStorage.setItem('ec_portal_state_cache', JSON.stringify({
          uid,
          role,
          data: merged,
          timestamp: Date.now()
        }));
      } catch (err) {
        console.warn('Failed to persist portal state', err);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && getToken()) {
        setLiveState(null);
        setFetchError(null);
        portalCacheRef.current.clear();
        masterStockCacheRef.current.clear();
        logout();
        return;
      }
      if (hasShownCached) {
        console.warn('Background portal state revalidation failed:', e);
      } else {
        setFetchError((e instanceof Error && e.message) || 'Failed to load workspace data.');
        setLiveState(null);
      }
    } finally {
      setFetching(false);
    }
  }, [portalUsesLive, logout, user?.role]);

  useEffect(() => {
    if (bootstrapping || !portalUsesLive) return;
    refreshPortalState();
  }, [bootstrapping, portalUsesLive, user?.id, refreshPortalState]);

  useEffect(() => {
    if (bootstrapping || !portalUsesLive) return;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        refreshPortalState();
      }, 400);
    };

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshPortalState();
      }
    }, 30000); // poll every 30s — was 15s

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(debounce);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [bootstrapping, portalUsesLive, refreshPortalState]);

  const state = useMemo<PortalWorkspaceState>(() => {
    const raw = portalUsesLive ? liveState : null;
    if (!raw) return createEmptyPortalState();
    const company: PortalWorkspaceState['company'] =
      raw.companies?.find((c) => c.id === raw.selectedCompanyId) || raw.companies?.[0] || { name: 'Unknown' };
    const cid = company.id;
    const uid = user?.id != null ? String(user.id).trim() : '';
    const uCo = user?.companyId != null ? String(user.companyId).trim() : '';
    const role = user?.role || '';
    const isSupplier = role === 'supplier';

    function supplierAssigneeMatches(rowSupplierId: string | null | undefined) {
      const sid = rowSupplierId != null ? String(rowSupplierId).trim() : '';
      if (!sid) return false;
      return (uid && sid === uid) || (uCo && sid === uCo);
    }

    const linkedSupplierCids = company.linkedSupplierCompanyIds || [];
    return {
      ...raw,
      company,
      users: company.isPlatformTenant
        ? (raw.users || [])
        : (raw.users || []).filter((u) => {
            if (u.role === 'supplier') {
              return String(u.companyId) === String(cid) || linkedSupplierCids.map(String).includes(String(u.companyId));
            }
            return String(u.companyId) === String(cid);
          }),
      stockItems: (raw.stockItems || []).filter((i) => String(i.companyId) === String(cid)),
      requisitions: isSupplier
        ? (raw.requisitions || []).filter((r) => supplierAssigneeMatches(r.supplierId))
        : (raw.requisitions || []).filter((r) => String(r.companyId) === String(cid)),
      invoices: isSupplier
        ? (raw.invoices || []).filter((v) => supplierAssigneeMatches(v.supplierId))
        : (raw.invoices || []).filter((v) => String(v.companyId) === String(cid)),
      consumptions: (raw.consumptions || []).filter((c) => String(c.companyId) === String(cid)),
      messages: (raw.messages || []).filter((m) => String(m.companyId) === String(cid) || String(m.userId) === uid),
      notifications: (raw.notifications || []).filter((n) => String(n.companyId) === String(cid) || String(n.userId) === uid),
      masterStock: raw.masterStock || [],
    };
  }, [portalUsesLive, liveState, user?.id, user?.companyId, user?.role]);

  const switchCompany = useCallback<PortalActions['switchCompany']>(async () => {
    /* Multi-company switch not exposed in API yet */
  }, []);

  const databaseUnavailable = Boolean(user) && apiMode === false;
  const portalLoading = portalUsesLive && fetching && !liveState && !fetchError;
  const portalErrorMessage = databaseUnavailable
    ? 'This workspace requires a live database. Start the API with MONGODB_URI set, or check that /api/health reports mode "database".'
    : portalUsesLive && fetchError && !fetching && !liveState
      ? fetchError
      : null;
  const portalError = Boolean(portalErrorMessage);

  const addStockItem = useCallback<PortalActions['addStockItem']>(
    async (payload, actorId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch('/stock', {
        method: 'POST',
        body: JSON.stringify({ ...payload, ownerId: actorId }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const addMasterCatalogItem = useCallback<PortalActions['addMasterCatalogItem']>(
    async (payload) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch('/master-stock', {
        method: 'POST',
        body: JSON.stringify({
          name: payload.name,
          category: payload.category,
          unit: payload.unit || 'units',
          sector: payload.sector || 'General',
          description: payload.description || '',
          suggestedMin: payload.suggestedMin ?? 10,
          suggestedMax: payload.suggestedMax ?? 100,
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const updateStockItem = useCallback<PortalActions['updateStockItem']>(
    async (itemId, payload) => {
      requireApiWorkspace(portalUsesLive);
      const res = await apiFetch(`/stock/${encodeURIComponent(itemId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await refreshPortalState({ force: true });
      return res;
    },
    [portalUsesLive, refreshPortalState]
  );

  const deleteStockItem = useCallback<PortalActions['deleteStockItem']>(
    async (itemId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/stock/${encodeURIComponent(itemId)}`, {
        method: 'DELETE',
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const restockStockItem = useCallback<PortalActions['restockStockItem']>(
    async ({ itemId, quantity, note, batchNumber, expiryDate }) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch('/stock/' + encodeURIComponent(itemId) + '/restock', {
        method: 'POST',
        body: JSON.stringify({ quantity, note, batchNumber, expiryDate }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const consumeStockItem = useCallback<PortalActions['consumeStockItem']>(
    async ({ itemId, quantity, purpose, consumptionKind, relatedRequisitionId }, _actorId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/stock/${encodeURIComponent(itemId)}/consume`, {
        method: 'POST',
        body: JSON.stringify({ quantity, purpose, consumptionKind, relatedRequisitionId }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const createRequisition = useCallback<PortalActions['createRequisition']>(
    async (payload) => {
      requireApiWorkspace(portalUsesLive);
      const lines = Array.isArray(payload.lines) ? payload.lines : [];
      await apiFetch('/requisitions', {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title,
          lines: lines.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            unit: line.unit,
            estimatedCost: line.estimatedCost,
            dateValue: line.dateValue,
          })),
          priority: payload.priority,
          location: payload.location,
          requestingDepartment: payload.requestingDepartment,
          deliveryNote: payload.deliveryNote,
          clerkJustification: payload.clerkJustification,
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const reviewRequisition = useCallback<PortalActions['reviewRequisition']>(
    async (requisitionId, decision, note, supplierId, lines) => {
      requireApiWorkspace(portalUsesLive);
      const apiDecision = decision === 'rejected' ? 'rejected' : 'approved';
      const body: { decision: string; note: string; supplierId?: string; lines?: RequisitionLineInput[] } = { decision: apiDecision, note: note || '' };
      if (apiDecision === 'approved' && supplierId) body.supplierId = supplierId;
      if (apiDecision === 'approved' && lines) body.lines = lines;
      await apiFetch(`/requisitions/${encodeURIComponent(requisitionId)}/review`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const clerkProformaReview = useCallback<PortalActions['clerkProformaReview']>(
    async (requisitionId, decision, note) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/requisitions/${encodeURIComponent(requisitionId)}/clerk-proforma-review`, {
        method: 'POST',
        body: JSON.stringify({
          decision: decision === 'rejected' ? 'rejected' : 'accepted',
          note: note || '',
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const clerkUploadExternalProforma = useCallback<PortalActions['clerkUploadExternalProforma']>(
    async (requisitionId, payload) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/requisitions/${encodeURIComponent(requisitionId)}/clerk-upload-external`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const approveStockEditRequest = useCallback<PortalActions['approveStockEditRequest']>(
    async (requestId, reviewerNote) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/stock/stock-edit-requests/${encodeURIComponent(requestId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'approved', reviewerNote: reviewerNote || '' }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const rejectStockEditRequest = useCallback<PortalActions['rejectStockEditRequest']>(
    async (requestId, reviewerNote) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/stock/stock-edit-requests/${encodeURIComponent(requestId)}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision: 'rejected', reviewerNote: reviewerNote || '' }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );


  const accountantReviewInvoice = useCallback<PortalActions['accountantReviewInvoice']>(
    async (invoiceId, decision, notes) => {
      requireApiWorkspace(portalUsesLive);
      const apiDecision = decision === 'rejected' ? 'rejected' : 'approved';
      await apiFetch(`/invoices/${encodeURIComponent(invoiceId)}/accountant-review`, {
        method: 'POST',
        body: JSON.stringify({ decision: apiDecision, notes: notes || '' }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const markInvoicePaid = useCallback<PortalActions['markInvoicePaid']>(
    async (invoiceId, payload = {}) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/invoices/${encodeURIComponent(invoiceId)}/mark-paid`, {
        method: 'POST',
        body: JSON.stringify({
          paymentChannel: String(payload.paymentChannel || ''),
          paymentProofUrl: String(payload.paymentProofUrl || ''),
          dueDate: payload.dueDate || '',
          paymentDeadline: payload.paymentDeadline || '',
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const markInvoiceCreditPurchase = useCallback<PortalActions['markInvoiceCreditPurchase']>(
    async (invoiceId, payload = {}) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/invoices/${encodeURIComponent(invoiceId)}/mark-credit-purchase`, {
        method: 'POST',
        body: JSON.stringify({
          paymentChannel: String(payload.paymentChannel || ''),
          paymentDeadline: payload.paymentDeadline || '',
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const recordPartialPayment = useCallback<PortalActions['recordPartialPayment']>(
    async (invoiceId, payload) => {
      requireApiWorkspace(portalUsesLive);
      const amount = Number(payload.amount) || 0;
      const proof = String(payload.paymentProofUrl || '');
      await apiFetch(`/invoices/${encodeURIComponent(invoiceId)}/partial-payment`, {
        method: 'POST',
        body: JSON.stringify({
          amountPaid: amount,
          paymentChannel: String(payload.paymentChannel || ''),
          paymentProofUrl: proof || undefined,
          paymentDeadline: payload.paymentDeadline || undefined,
          /* Kept as an instalment so the bill shows when each payment went out. */
          installment: { amount, paymentProofUrl: proof },
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const attachPaymentProof = useCallback<PortalActions['attachPaymentProof']>(
    async (invoiceId, paymentProofUrl, installmentId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/invoices/${encodeURIComponent(invoiceId)}/attach-payment-proof`, {
        method: 'PATCH',
        body: JSON.stringify({ paymentProofUrl: String(paymentProofUrl), installmentId: installmentId || undefined }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const submitSupplierProforma = useCallback<PortalActions['submitSupplierProforma']>(
    async (requisitionId, payload) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/requisitions/${encodeURIComponent(requisitionId)}/supplier-proforma`, {
        method: 'POST',
        body: JSON.stringify({
          reference: String(payload.reference || ''),
          amount: Number(payload.amount) || 0,
          attachmentUrl: String(payload.attachmentUrl || 'proforma-upload.pdf'),
          notes: String(payload.notes || ''),
          currency: String(payload.currency || 'RWF'),
          lines: payload.lines || [],
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const submitAutoDraft = useCallback<PortalActions['submitAutoDraft']>(
    async (requisitionId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/requisitions/${encodeURIComponent(requisitionId)}/submit-draft`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const updateAutoDraftLines = useCallback<PortalActions['updateAutoDraftLines']>(
    async (requisitionId, payload) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/requisitions/${encodeURIComponent(requisitionId)}/draft`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const cancelAutoDraft = useCallback<PortalActions['cancelAutoDraft']>(
    async (requisitionId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/requisitions/${encodeURIComponent(requisitionId)}/draft`, {
        method: 'DELETE',
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const attachDeliveryNote = useCallback<PortalActions['attachDeliveryNote']>(
    async (invoiceId, deliveryNoteUrl) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/invoices/${encodeURIComponent(invoiceId)}/delivery-note`, {
        method: 'POST',
        body: JSON.stringify({ deliveryNoteUrl: deliveryNoteUrl || 'delivery-note.pdf' }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const attachFinalInvoice = useCallback<PortalActions['attachFinalInvoice']>(
    async (invoiceId, finalInvoiceUrl) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/invoices/${encodeURIComponent(invoiceId)}/final-invoice`, {
        method: 'POST',
        body: JSON.stringify({ finalInvoiceUrl: finalInvoiceUrl || 'final-invoice.pdf' }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const sendSupplierReceipt = useCallback<PortalActions['sendSupplierReceipt']>(
    async (invoiceId, receiptUrl) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/invoices/${encodeURIComponent(invoiceId)}/receipt`, {
        method: 'POST',
        body: JSON.stringify({ receiptUrl }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const upsertSupplierCatalogItem = useCallback<PortalActions['upsertSupplierCatalogItem']>(
    async (payload) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch('/catalog', {
        method: 'POST',
        body: JSON.stringify({
          id: payload.id,
          name: payload.name,
          sku: payload.sku,
          category: payload.category,
          price: payload.price,
          quantity: payload.quantity,
          minThreshold: payload.minThreshold,
          maxThreshold: payload.maxThreshold,
          unit: payload.unit,
          description: payload.description,
          storageLocation: payload.storageLocation,
          batchNumber: payload.batchNumber,
          expiryDate: payload.expiryDate,
          department: payload.department,
          listed: payload.listed,
          imageUrl: payload.imageUrl,
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const adjustSupplierStock = useCallback<PortalActions['adjustSupplierStock']>(
    async (listingId, payload) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/catalog/${encodeURIComponent(listingId)}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          direction: payload.direction,
          quantity: Number(payload.quantity) || 0,
          reason: String(payload.reason || ''),
          ...(payload.orderId ? { orderId: payload.orderId, orderRef: String(payload.orderRef || '') } : {}),
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const deleteSupplierCatalogItem = useCallback<PortalActions['deleteSupplierCatalogItem']>(
    async (listingId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/catalog/${encodeURIComponent(listingId)}`, { method: 'DELETE' });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const inviteWorkspaceUser = useCallback<PortalActions['inviteWorkspaceUser']>(
    async (payload) => {
      requireApiWorkspace(portalUsesLive);
      const data = await apiFetch<InviteUserResult | null>('/workspace/users/invite', {
        method: 'POST',
        body: JSON.stringify({
          email: payload.email,
          fullName: payload.fullName,
          role: payload.role,
          jobTitle: payload.jobTitle,
          team: payload.team,
          phone: payload.phone,
          location: payload.location,
          department: payload.department,
          companyName: payload.companyName,
          logoUrl: payload.logoUrl,
        }),
      });
      await refreshPortalState({ force: true });
      return data;
    },
    [portalUsesLive, refreshPortalState]
  );

  const toggleWorkspaceUserActive = useCallback<PortalActions['toggleWorkspaceUserActive']>(
    async (userId) => {
      requireApiWorkspace(portalUsesLive);
      const data = await apiFetch<ToggleUserActiveResult | null>(`/workspace/users/${encodeURIComponent(userId)}/toggle-active`, {
        method: 'PATCH',
      });
      await refreshPortalState({ force: true });
      return data;
    },
    [portalUsesLive, refreshPortalState]
  );

  const updateWorkspaceUser = useCallback<PortalActions['updateWorkspaceUser']>(
    async (userId, patch) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/workspace/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const updateMyProfile = useCallback<PortalActions['updateMyProfile']>(
    async (patch) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const deleteWorkspaceUser = useCallback<PortalActions['deleteWorkspaceUser']>(
    async (userId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/workspace/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const patchCompanySettings = useCallback<PortalActions['patchCompanySettings']>(
    async (patch) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch('/company', {
        method: 'PATCH',
        body: JSON.stringify({
          name: patch.name,
          type: patch.type,
          language: patch.language,
          currency: patch.currency,
          usersLimit: patch.usersLimit != null ? Number(patch.usersLimit) : undefined,
          industry: patch.industry,
          legalName: patch.legalName,
          taxId: patch.taxId,
          address: patch.address,
          lowStockThreshold: patch.lowStockThreshold,
          anomalyDetection: patch.anomalyDetection,
          auditRetention: patch.auditRetention,
          sessionTimeout: patch.sessionTimeout,
          logoUrl: patch.logoUrl,
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const sendPortalMessage = useCallback<PortalActions['sendPortalMessage']>(
    async ({ toRole, title, body }) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch('/messages', {
        method: 'POST',
        body: JSON.stringify({
          toRole,
          title: title || 'Message',
          body: String(body || '').trim(),
        }),
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const markNotificationRead = useCallback<PortalActions['markNotificationRead']>(
    async (notificationId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/notifications/${encodeURIComponent(notificationId)}/read`, {
        method: 'PATCH',
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const deleteNotification = useCallback<PortalActions['deleteNotification']>(
    async (notificationId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/notifications/${encodeURIComponent(notificationId)}`, {
        method: 'DELETE',
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const markMessageRead = useCallback<PortalActions['markMessageRead']>(
    async (messageId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/messages/${encodeURIComponent(messageId)}/read`, {
        method: 'PATCH',
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const deleteMessage = useCallback<PortalActions['deleteMessage']>(
    async (messageId) => {
      requireApiWorkspace(portalUsesLive);
      await apiFetch(`/messages/${encodeURIComponent(messageId)}`, {
        method: 'DELETE',
      });
      await refreshPortalState({ force: true });
    },
    [portalUsesLive, refreshPortalState]
  );

  const clerkUsesApi = portalUsesLive && user?.role === 'clerk';
  const supervisorUsesApi = portalUsesLive && user?.role === 'supervisor';
  const accountantUsesApi = portalUsesLive && user?.role === 'accountant';
  const supplierUsesApi = portalUsesLive && user?.role === 'supplier';
  const adminUsesApi = portalUsesLive && user?.role === 'admin';

  const value = useMemo<PortalStateContextValue>(
    () => ({
      state,
      apiMode,
      clerkUsesApi,
      supervisorUsesApi,
      accountantUsesApi,
      supplierUsesApi,
      adminUsesApi,
      portalUsesLive,
      portalLoading,
      portalError,
      portalErrorMessage,
      databaseUnavailable,
      refreshPortalState,
      addStockItem,
      addMasterCatalogItem,
      updateStockItem,
      deleteStockItem,
      consumeStockItem,
      restockStockItem,
      createRequisition,
      reviewRequisition,
      clerkProformaReview,
      clerkUploadExternalProforma,
      approveStockEditRequest,
      rejectStockEditRequest,
      accountantReviewInvoice,
      markInvoicePaid,
      markInvoiceCreditPurchase,
      recordPartialPayment,
      attachPaymentProof,
      submitSupplierProforma,
      submitAutoDraft,
      updateAutoDraftLines,
      cancelAutoDraft,
      attachDeliveryNote,
      attachFinalInvoice,
      sendSupplierReceipt,
      upsertSupplierCatalogItem,
      adjustSupplierStock,
      deleteSupplierCatalogItem,
      inviteWorkspaceUser,
      toggleWorkspaceUserActive,
      updateWorkspaceUser,
      deleteWorkspaceUser,
      patchCompanySettings,
      sendPortalMessage,
      updateMyProfile,
      switchCompany,
      markNotificationRead,
      deleteNotification,
      markMessageRead,
      deleteMessage,
    }),
    [
      state,
      apiMode,
      clerkUsesApi,
      supervisorUsesApi,
      accountantUsesApi,
      supplierUsesApi,
      adminUsesApi,
      portalUsesLive,
      portalLoading,
      portalError,
      portalErrorMessage,
      databaseUnavailable,
      refreshPortalState,
      addStockItem,
      addMasterCatalogItem,
      updateStockItem,
      deleteStockItem,
      consumeStockItem,
      restockStockItem,
      createRequisition,
      reviewRequisition,
      clerkProformaReview,
      clerkUploadExternalProforma,
      approveStockEditRequest,
      rejectStockEditRequest,
      accountantReviewInvoice,
      markInvoicePaid,
      markInvoiceCreditPurchase,
      recordPartialPayment,
      attachPaymentProof,
      submitSupplierProforma,
      submitAutoDraft,
      updateAutoDraftLines,
      cancelAutoDraft,
      attachDeliveryNote,
      attachFinalInvoice,
      sendSupplierReceipt,
      upsertSupplierCatalogItem,
      adjustSupplierStock,
      deleteSupplierCatalogItem,
      inviteWorkspaceUser,
      toggleWorkspaceUserActive,
      updateWorkspaceUser,
      deleteWorkspaceUser,
      patchCompanySettings,
      sendPortalMessage,
      updateMyProfile,
      switchCompany,
      markNotificationRead,
      deleteNotification,
      markMessageRead,
      deleteMessage,
    ]
  );

  return <PortalStateContext.Provider value={value}>{children}</PortalStateContext.Provider>;
}

export function usePortalData(): PortalStateContextValue {
  const ctx = useContext(PortalStateContext);
  if (!ctx) throw new Error('usePortalData must be used within PortalStateProvider');
  return ctx;
}

export function notificationsForRole(
  state: { notifications?: PortalNotification[] } | null | undefined,
  role: string,
  userId: string | null | undefined
): PortalNotification[] {
  const uid = userId != null ? String(userId).trim() : '';
  return (state?.notifications || []).filter((n) => {
    const nid = n.userId != null ? String(n.userId).trim() : '';
    if (nid) return uid !== '' && nid === uid;
    return n.role === role;
  });
}

export function messagesForRole(
  state: { messages?: PortalMessage[] } | null | undefined,
  role: string,
  userId: string | null | undefined
): PortalMessage[] {
  const uid = userId != null ? String(userId).trim() : '';
  return (state?.messages || []).filter((m) => {
    const mid = m.userId != null ? String(m.userId).trim() : '';
    if (mid) return uid !== '' && mid === uid;
    return m.role === role;
  });
}
