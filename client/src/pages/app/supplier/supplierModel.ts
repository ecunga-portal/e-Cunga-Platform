/**
 * Supplier workspace — pure data helpers.
 * Turns raw requisitions / invoices / activity from the portal state into the
 * purchase-order model the supplier pages work with.
 */
import type { ActivityEntry, Invoice, Requisition, RequisitionLine, SupplierCatalogItem } from '../../../types/portal.ts';
import { startOfDay, ts, type Tone } from '../workspace/format.ts';

export * from '../workspace/format.ts';

/* ── Order stages ─────────────────────────────────────────────────────────── */

export type OrderStage = 'new' | 'quoted' | 'approved' | 'invoiced' | 'completed' | 'cancelled';
export type PaymentState = 'paid' | 'partial' | 'unpaid';

export const STAGE_META: Record<OrderStage, { label: string; short: string; tone: Tone; hint: string }> = {
  new: {
    label: 'New purchase order',
    short: 'New',
    tone: 'brand',
    hint: 'The facility is waiting for your quotation.',
  },
  quoted: {
    label: 'Quotation under review',
    short: 'Under review',
    tone: 'neutral',
    hint: 'Your quotation was sent and the facility is reviewing it.',
  },
  approved: {
    label: 'Quotation approved — invoice due',
    short: 'Invoice due',
    tone: 'warn',
    hint: 'Attach the official tax invoice for the approved items.',
  },
  invoiced: {
    label: 'Invoiced — awaiting delivery',
    short: 'Invoiced',
    tone: 'info',
    hint: 'Deliver the items with your delivery note. The facility confirms receipt.',
  },
  completed: {
    label: 'Completed',
    short: 'Completed',
    tone: 'ok',
    hint: 'Goods received and the order is closed.',
  },
  cancelled: {
    label: 'Cancelled',
    short: 'Cancelled',
    tone: 'bad',
    hint: 'This order or quotation was declined or cancelled.',
  },
};

export const STAGE_ORDER: OrderStage[] = ['new', 'quoted', 'approved', 'invoiced', 'completed'];

export const PAYMENT_META: Record<PaymentState, { label: string; tone: Tone }> = {
  paid: { label: 'Paid', tone: 'ok' },
  partial: { label: 'Partially paid', tone: 'warn' },
  unpaid: { label: 'Unpaid', tone: 'bad' },
};

export const PRIORITY_META: Record<string, { label: string; tone: Tone }> = {
  critical: { label: 'Critical', tone: 'bad' },
  high: { label: 'Urgent', tone: 'warn' },
  normal: { label: 'Routine', tone: 'neutral' },
  low: { label: 'Low priority', tone: 'neutral' },
};

const APPROVED_INVOICE = new Set([
  'proformaApproved',
  'partiallyPaid',
  'paid',
  'creditPurchase',
  'creditAndPaid',
  'deliveryNoteAttached',
  'finalInvoiceReceived',
]);
const APPROVED_REQ = new Set([
  'proformaApproved',
  'partiallyPaid',
  'paid',
  'creditPurchase',
  'creditAndPaid',
  'deliveryNoteAttached',
]);
const CANCELLED_REQ = new Set(['rejected', 'cancelled']);

export interface OrderLine extends RequisitionLine {
  suppliedQuantity?: number;
}

export interface SupplierOrder {
  id: string;
  ref: string;
  req: Requisition;
  invoice: Invoice | null;
  stage: OrderStage;
  payment: PaymentState | null;
  facility: string;
  facilityLogo: string;
  requester: string;
  department: string;
  location: string;
  priority: string;
  receivedAt: string;
  updatedAt: string;
  lines: OrderLine[];
  itemSummary: string;
  amount: number;
  amountPaid: number;
  balance: number;
  currency: string;
  cancelReason: string;
}

export function displayOrderRef(id: string): string {
  if (!id) return '';
  if (id.startsWith('Req-')) return id.replace(/^Req/, 'REQ');
  return id.replace(/^req_/, 'REQ-');
}

export function defaultQuotationRef(id: string): string {
  const ref = displayOrderRef(id);
  return ref ? `PRO-${ref}` : 'PRO-';
}

function newest<T extends { updatedAt?: string; createdAt?: string }>(rows: T[]): T | null {
  if (!rows.length) return null;
  return [...rows].sort(
    (a, b) => ts(b.updatedAt || b.createdAt) - ts(a.updatedAt || a.createdAt)
  )[0];
}

export function paymentStateOf(inv: Invoice | null): PaymentState | null {
  if (!inv) return null;
  const amount = Number(inv.amount) || 0;
  const paid = Number(inv.amountPaid) || 0;
  if (inv.paidAt || inv.status === 'paid' || inv.status === 'creditAndPaid' || (amount > 0 && paid >= amount)) return 'paid';
  if (paid > 0 || inv.status === 'partiallyPaid') return 'partial';
  return 'unpaid';
}

function stageOf(req: Requisition, inv: Invoice | null): OrderStage {
  if (CANCELLED_REQ.has(req.status) || inv?.status === 'rejected') return 'cancelled';
  if (req.status === 'closed' || inv?.status === 'closed') return 'completed';
  if (inv && String(inv.finalInvoiceUrl || '').trim()) return 'invoiced';
  if (req.status === 'finalInvoiceReceived') return 'invoiced';
  if ((inv && APPROVED_INVOICE.has(inv.status)) || APPROVED_REQ.has(req.status)) return 'approved';
  if (req.status === 'sentToSupplier') return 'new';
  return inv ? 'quoted' : 'new';
}

export function buildOrders(requisitions: Requisition[], invoices: Invoice[]): SupplierOrder[] {
  const byReq = new Map<string, Invoice[]>();
  for (const inv of invoices) {
    const key = String(inv.requisitionId || '');
    if (!key) continue;
    const list = byReq.get(key) || [];
    list.push(inv);
    byReq.set(key, list);
  }
  const relevant = requisitions.filter((r) => r.status !== 'draft' && r.status !== 'submitted' && r.status !== 'approvedExternal');
  return relevant
    .map((req) => {
      const invoice = newest(byReq.get(req.id) || []);
      const stage = stageOf(req, invoice);
      const lines = (req.lines || []) as OrderLine[];
      const amount = Number(invoice?.amount) || 0;
      const payable = stage === 'approved' || stage === 'invoiced' || stage === 'completed';
      const payment = payable ? paymentStateOf(invoice) : null;
      /* "Mark as paid" only flips the status on older records, so a paid quotation counts as fully received. */
      const amountPaid = payment === 'paid' ? Math.max(amount, Number(invoice?.amountPaid) || 0) : Number(invoice?.amountPaid) || 0;
      const balance =
        payment === 'paid'
          ? 0
          : invoice
            ? Number(invoice.balanceDue ?? Math.max(0, amount - amountPaid)) || Math.max(0, amount - amountPaid)
            : 0;
      const names = lines.map((l) => l.description).filter(Boolean);
      return {
        id: req.id,
        ref: displayOrderRef(req.id),
        req,
        invoice,
        stage,
        payment,
        facility: req.buyerCompanyName || 'Health facility',
        facilityLogo: req.buyerLogoUrl || '',
        requester: req.reviewedByName || req.clerkName || '',
        department: req.requestingDepartment || '',
        location: req.location || '',
        priority: req.priority || 'normal',
        receivedAt: req.reviewedAt || req.requestedAt || req.updatedAt,
        updatedAt: invoice?.updatedAt || req.updatedAt || req.requestedAt,
        lines,
        itemSummary: names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2} more` : names.join(', ') || req.title,
        amount,
        amountPaid,
        balance: payable ? balance : 0,
        currency: invoice?.currency || 'RWF',
        cancelReason: stage === 'cancelled' ? String(req.supervisorNote || invoice?.notes || '').trim() : '',
      } satisfies SupplierOrder;
    })
    .sort((a, b) => ts(b.receivedAt) - ts(a.receivedAt));
}

/** Which of the five progress steps is active (cancelled orders return the last reached step). */
export function stageIndex(order: SupplierOrder): number {
  if (order.stage === 'cancelled') return order.invoice ? 1 : 0;
  return STAGE_ORDER.indexOf(order.stage);
}

/* ── "Seen" tracking for new purchase orders ─────────────────────────────── */

const seenKey = (uid: string) => `ec_supplier_seen_orders_${uid || 'me'}`;

export function readSeen(uid: string): Set<string> {
  try {
    const raw = localStorage.getItem(seenKey(uid));
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

export function markSeen(uid: string, orderId: string): Set<string> {
  const seen = readSeen(uid);
  if (!seen.has(orderId)) {
    seen.add(orderId);
    try {
      localStorage.setItem(seenKey(uid), JSON.stringify([...seen].slice(-500)));
    } catch {
      /* storage full or blocked — badge just stays */
    }
    window.dispatchEvent(new Event('ec-supplier-seen'));
  }
  return seen;
}

/* ── Inventory ───────────────────────────────────────────────────────────── */

export type StockLevel = 'out' | 'low' | 'ok';

export function stockLevel(item: SupplierCatalogItem): StockLevel {
  const q = Number(item.quantity) || 0;
  if (q <= 0) return 'out';
  const min = Number(item.minThreshold) || 0;
  if (min > 0 && q <= min) return 'low';
  return 'ok';
}

export const STOCK_LEVEL_META: Record<StockLevel, { label: string; tone: Tone }> = {
  out: { label: 'Out of stock', tone: 'bad' },
  low: { label: 'Low stock', tone: 'warn' },
  ok: { label: 'In stock', tone: 'ok' },
};

/** Days until expiry; null when no expiry date is recorded. */
export function daysToExpiry(item: SupplierCatalogItem, now = new Date()): number | null {
  const raw = String(item.expiryDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const exp = new Date(`${raw}T00:00:00`).getTime();
  return Math.floor((exp - startOfDay(now).getTime()) / 86400000);
}

export const EXPIRY_WARNING_DAYS = 90;

export type MovementKind = 'created' | 'received' | 'issued' | 'updated' | 'deleted';

export interface StockMovement {
  id: string;
  kind: MovementKind;
  listingId: string;
  name: string;
  unit: string;
  delta: number;
  quantityAfter: number | null;
  reason: string;
  actor: string;
  at: string;
  /** Purchase order a stock out was delivered against, when linked. */
  orderId: string;
  orderRef: string;
}

export const MOVEMENT_META: Record<MovementKind, { label: string; tone: Tone }> = {
  created: { label: 'Product registered', tone: 'brand' },
  received: { label: 'Stock in', tone: 'ok' },
  issued: { label: 'Stock out', tone: 'warn' },
  updated: { label: 'Details updated', tone: 'neutral' },
  deleted: { label: 'Product removed', tone: 'bad' },
};

function movementKind(action: string, delta: number): MovementKind | null {
  if (action === 'supplier.catalog.created') return 'created';
  if (action === 'supplier.catalog.deleted') return 'deleted';
  if (action === 'supplier.stock.received') return 'received';
  if (action === 'supplier.stock.issued') return 'issued';
  if (action === 'supplier.catalog.updated') {
    if (delta > 0) return 'received';
    if (delta < 0) return 'issued';
    return 'updated';
  }
  return null;
}

export function buildMovements(activity: ActivityEntry[]): StockMovement[] {
  const out: StockMovement[] = [];
  for (const a of activity || []) {
    const action = String(a.action || '');
    if (!action.startsWith('supplier.catalog') && !action.startsWith('supplier.stock')) continue;
    const meta = (a.meta || {}) as Record<string, unknown>;
    const delta = Number(meta.delta) || 0;
    const kind = movementKind(action, delta);
    if (!kind) continue;
    const after = meta.quantityAfter;
    out.push({
      id: a.id,
      kind,
      listingId: String(meta.listingId || ''),
      name: String(meta.name || 'Product'),
      unit: String(meta.unit || ''),
      delta,
      quantityAfter: after == null || after === '' ? null : Number(after),
      reason: String(meta.reason || ''),
      actor: a.actorName || '',
      at: a.createdAt,
      orderId: String(meta.orderId || ''),
      orderRef: String(meta.orderRef || ''),
    });
  }
  return out.sort((x, y) => ts(y.at) - ts(x.at));
}

/* ── Order ↔ stock out ───────────────────────────────────────────────────── */

export const SUPPLIED_REASON = 'Supplied to facility';

/** Orders past approval: the goods are being, or have been, delivered. */
export const DELIVERABLE_STAGES: OrderStage[] = ['approved', 'invoiced', 'completed'];

const normName = (v: unknown) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Whether an order line names this product (exact, or one name contains the other). */
export function lineMatchesProduct(line: OrderLine, productName: string) {
  const a = normName(line.description);
  const b = normName(productName);
  return !!a && !!b && (a === b || a.includes(b) || b.includes(a));
}

/** The quantity being delivered: what was quoted, else what was requested. */
export function deliveredQty(line: OrderLine) {
  return Math.max(0, Math.floor(Number(line.suppliedQuantity ?? line.quantity) || 0));
}

/** Best product for an order line: exact name first, then a partial match. */
export function matchProduct<T extends { id: string; name: string }>(line: OrderLine, products: T[]): T | undefined {
  const exact = products.find((p) => normName(p.name) === normName(line.description));
  return exact || products.find((p) => lineMatchesProduct(line, p.name));
}

export function stockOutRecorded(movements: StockMovement[], orderId: string, listingId: string) {
  return movements.find((m) => m.kind === 'issued' && m.orderId === orderId && m.listingId === listingId) || null;
}

export function suppliedReason(order: { facility: string; ref: string }) {
  return `Supplied to ${order.facility} · ${order.ref}`;
}

export const STOCK_IN_REASONS = ['New delivery from manufacturer', 'Customer return', 'Stock count correction', 'Transfer in'];
export const STOCK_OUT_REASONS = [SUPPLIED_REASON, 'Expired — disposed', 'Damaged / quality rejected', 'Stock count correction', 'Product recall'];
