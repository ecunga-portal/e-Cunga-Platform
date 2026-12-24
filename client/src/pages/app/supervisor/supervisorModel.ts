/**
 * Supervisor workspace — pure data helpers.
 * Turns the company's requisitions, invoices and stock into the purchase and stock
 * model the supervisor pages work with.
 */
import type { Invoice, PortalUser, Requisition, StockItem } from '../../../types/portal.ts';
import { displayOrderRef, paymentStateOf, type PaymentState } from '../supplier/supplierModel.ts';
import { startOfDay, ts, type Tone } from '../workspace/format.ts';

export { displayOrderRef, paymentStateOf, PAYMENT_META, PRIORITY_META } from '../supplier/supplierModel.ts';
export * from '../workspace/format.ts';

/* ── Purchase stages ─────────────────────────────────────────────────────── */

/**
 * Where a purchase request stands, from the supervisor's point of view:
 * review (waiting for you) → quoting → quoted → invoicing → payment → done.
 */
export type PurchaseStage = 'review' | 'quoting' | 'quoted' | 'invoicing' | 'payment' | 'done' | 'rejected' | 'cancelled';

export const STAGE_META: Record<PurchaseStage, { label: string; short: string; tone: Tone; hint: string }> = {
  review: { label: 'Waiting for your approval', short: 'To approve', tone: 'brand', hint: 'Approve it and choose a supplier, or reject it with a reason' },
  quoting: { label: 'Waiting for a quotation', short: 'Quoting', tone: 'info', hint: 'The supplier (or the clerk, for an outside supplier) prepares the quotation' },
  quoted: { label: 'Quotation under review', short: 'Quoted', tone: 'info', hint: 'The quotation is being checked before it is accepted' },
  invoicing: { label: 'Waiting for the invoice', short: 'Invoicing', tone: 'warn', hint: 'Quotation accepted; the supplier attaches the final tax invoice' },
  payment: { label: 'Waiting for payment', short: 'To pay', tone: 'warn', hint: 'Invoice received; the accountant records the payment' },
  done: { label: 'Completed', short: 'Completed', tone: 'ok', hint: 'Paid and closed' },
  rejected: { label: 'Rejected', short: 'Rejected', tone: 'bad', hint: 'You rejected this request' },
  cancelled: { label: 'Cancelled', short: 'Cancelled', tone: 'neutral', hint: 'This request was cancelled' },
};

/** The five steps shown in the progress bar of a purchase. */
export const PURCHASE_STEPS = ['Requested', 'Quotation', 'Invoice', 'Payment', 'Paid'];

const STEP_OF_STAGE: Record<PurchaseStage, number> = {
  review: 0,
  quoting: 1,
  quoted: 1,
  invoicing: 2,
  payment: 3,
  done: 4,
  rejected: 0,
  cancelled: 0,
};

const STAGE_BY_STATUS: Record<string, PurchaseStage> = {
  submitted: 'review',
  sentToSupplier: 'quoting',
  approvedExternal: 'quoting',
  proformaAwaitingClerk: 'quoting',
  proformaReceived: 'quoted',
  proformaApproved: 'invoicing',
  finalInvoiceReceived: 'payment',
  partiallyPaid: 'payment',
  creditPurchase: 'payment',
  paid: 'done',
  creditAndPaid: 'done',
  deliveryNoteAttached: 'done',
  closed: 'done',
  rejected: 'rejected',
  cancelled: 'cancelled',
};

export interface Purchase {
  id: string;
  ref: string;
  req: Requisition;
  invoice: Invoice | null;
  stage: PurchaseStage;
  title: string;
  clerkId: string;
  clerkName: string;
  department: string;
  location: string;
  priority: string;
  requestedAt: string;
  updatedAt: string;
  supplierId: string;
  supplierName: string;
  /** Approved without a portal supplier: the clerk uploads the documents. */
  external: boolean;
  itemSummary: string;
  itemCount: number;
  /** Quotation value once a quotation exists, else the clerk's estimate. */
  amount: number;
  estimate: number;
  amountPaid: number;
  balance: number;
  payment: PaymentState | null;
  currency: string;
}

function newest(rows: Invoice[]): Invoice | null {
  if (!rows.length) return null;
  return [...rows].sort((a, b) => ts(b.updatedAt || b.createdAt) - ts(a.updatedAt || a.createdAt))[0];
}

export function buildPurchases(requisitions: Requisition[], invoices: Invoice[], currency = 'RWF'): Purchase[] {
  const byReq = new Map<string, Invoice[]>();
  for (const inv of invoices) {
    const key = String(inv.requisitionId || '');
    if (!key) continue;
    byReq.set(key, [...(byReq.get(key) || []), inv]);
  }
  return requisitions
    .filter((r) => r.status !== 'draft')
    .map((req) => {
      const invoice = newest(byReq.get(req.id) || []);
      const stage = STAGE_BY_STATUS[req.status] || 'quoting';
      const lines = req.lines || [];
      const names = lines.map((l) => l.description).filter(Boolean);
      const estimate = lines.reduce((sum, l) => sum + (Number(l.estimatedCost) || 0), 0);
      const amount = Number(invoice?.amount) || 0;
      const payable = stage === 'payment' || stage === 'done';
      const payment = payable ? paymentStateOf(invoice) || (stage === 'done' ? 'paid' : 'unpaid') : null;
      const amountPaid = payment === 'paid' ? Math.max(amount, Number(invoice?.amountPaid) || 0) : Number(invoice?.amountPaid) || 0;
      const balance = payment === 'paid' || !payable ? 0 : Math.max(0, amount - amountPaid);
      return {
        id: req.id,
        ref: displayOrderRef(req.id),
        req,
        invoice,
        stage,
        title: req.title || names[0] || 'Purchase request',
        clerkId: req.clerkId,
        clerkName: req.clerkName || 'Clerk',
        department: req.requestingDepartment || '',
        location: req.location || '',
        priority: req.priority || 'normal',
        requestedAt: req.requestedAt || req.updatedAt,
        updatedAt: invoice?.updatedAt || req.updatedAt || req.requestedAt,
        supplierId: req.supplierId || invoice?.supplierId || '',
        supplierName: req.supplierName || invoice?.supplierName || '',
        external: req.status === 'approvedExternal' || (!req.supplierId && stage !== 'review' && stage !== 'rejected'),
        itemSummary: names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2} more` : names.join(', ') || req.title,
        itemCount: lines.length,
        amount: amount || estimate,
        estimate,
        amountPaid,
        balance,
        payment,
        currency: invoice?.currency || currency,
      } satisfies Purchase;
    })
    .sort((a, b) => ts(b.requestedAt) - ts(a.requestedAt));
}

/** Index of the current step in `PURCHASE_STEPS`; rejected and cancelled stop at the first step. */
export function stepIndex(p: Purchase): number {
  return STEP_OF_STAGE[p.stage];
}

export const PRIORITY_RANK: Record<string, number> = { critical: 0, high: 1, normal: 2, low: 3 };

/** Days a purchase has been waiting at its current stage. */
export function daysWaiting(p: Purchase, now = Date.now()): number {
  const since = ts(p.stage === 'review' ? p.requestedAt : p.updatedAt);
  return since ? Math.floor((now - since) / 86400000) : 0;
}

/* ── Stock ───────────────────────────────────────────────────────────────── */

export type StockLevel = 'out' | 'low' | 'ok';

export function stockLevel(item: Pick<StockItem, 'quantity' | 'minThreshold'>): StockLevel {
  const q = Number(item.quantity) || 0;
  if (q <= 0) return 'out';
  if (q <= (Number(item.minThreshold) || 0)) return 'low';
  return 'ok';
}

export const STOCK_LEVEL_META: Record<StockLevel, { label: string; tone: Tone }> = {
  out: { label: 'Out of stock', tone: 'bad' },
  low: { label: 'Low stock', tone: 'warn' },
  ok: { label: 'In stock', tone: 'ok' },
};

export const EXPIRY_WARNING_DAYS = 90;

/** Days until expiry; null when no expiry date is recorded. */
export function daysToExpiry(item: Pick<StockItem, 'expiryDate'>, now = new Date()): number | null {
  const raw = String(item.expiryDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const exp = new Date(`${raw}T00:00:00`).getTime();
  return Math.floor((exp - startOfDay(now).getTime()) / 86400000);
}

export function expiryLabel(days: number | null): string {
  if (days == null) return '—';
  if (days < 0) return `Expired ${Math.abs(days)} day${days === -1 ? '' : 's'} ago`;
  if (days === 0) return 'Expires today';
  return `${days} day${days === 1 ? '' : 's'} left`;
}

/* ── People ──────────────────────────────────────────────────────────────── */

export type StaffRole = 'clerk' | 'accountant' | 'supervisor';

export const ROLE_META: Record<string, { label: string; plural: string; tone: Tone }> = {
  clerk: { label: 'Inventory clerk', plural: 'Inventory clerks', tone: 'info' },
  accountant: { label: 'Accountant', plural: 'Accountants', tone: 'brand' },
  supervisor: { label: 'Supervisor', plural: 'Supervisors', tone: 'neutral' },
  supplier: { label: 'Supplier', plural: 'Suppliers', tone: 'neutral' },
};

export function isStaff(u: PortalUser): u is PortalUser & { role: StaffRole } {
  return u.role === 'clerk' || u.role === 'accountant' || u.role === 'supervisor';
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

export function listNames(names: string[], max = 2) {
  if (names.length <= max) return names.join(' and ');
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

/* ── Departments ──────────────────────────────────────────────────────────── */

/**
 * The key a department name is matched on, the same way the server matches it
 * (orgScope.normalizeOrgScopePart): case and spacing ignored, a few common aliases.
 */
/**
 * Clerks and accountants work inside a department (a clerk's stock access follows it).
 * Supervisors run the whole workspace, so having no department is normal for them.
 */
export function needsDepartment(u: { role?: string }): boolean {
  return u.role === 'clerk' || u.role === 'accountant';
}

export function departmentKey(name: unknown): string {
  const v = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (v === 'nurse' || v === 'nurses') return 'nursing';
  if (v === 'lab' || v === 'labs' || v === 'laboratory') return 'laboratory';
  return v;
}

/** Turns an activity code like `requisition.approved` into “Requisition approved”. */
export function activityLabel(action: string): string {
  const words = String(action || '')
    .replace(/[._-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : 'Activity';
}

export const OPEN_STAGES: PurchaseStage[] = ['review', 'quoting', 'quoted', 'invoicing', 'payment'];
