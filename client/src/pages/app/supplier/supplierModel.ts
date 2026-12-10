/**
 * Supplier workspace — pure data helpers.
 * Turns raw requisitions / invoices / activity from the portal state into the
 * purchase-order model the supplier pages work with.
 */
import type { ActivityEntry, Invoice, Requisition, RequisitionLine, SupplierCatalogItem } from '../../../types/portal.ts';

/* ── Order stages ─────────────────────────────────────────────────────────── */

export type OrderStage = 'new' | 'quoted' | 'approved' | 'invoiced' | 'completed' | 'cancelled';
export type PaymentState = 'paid' | 'partial' | 'unpaid';
export type Tone = 'info' | 'ok' | 'warn' | 'bad' | 'brand' | 'neutral';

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

export function ts(value: string | undefined | null): number {
  if (!value) return 0;
  const n = new Date(value).getTime();
  return Number.isFinite(n) ? n : 0;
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

/* ── Periods ─────────────────────────────────────────────────────────────── */

export type PeriodKey = 'today' | 'week' | 'month' | 'year' | 'custom';

export const PERIOD_OPTIONS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'year', label: 'This year' },
  { key: 'custom', label: 'Custom range' },
];

export interface PeriodRange {
  start: Date;
  end: Date;
  label: string;
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

export function toInputDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function periodRange(key: PeriodKey, customFrom?: string, customTo?: string, now = new Date()): PeriodRange {
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  if (key === 'today') {
    return { start: startOfDay(now), end: endOfDay(now), label: fmt(now) };
  }
  if (key === 'week') {
    const s = startOfDay(now);
    const dow = (s.getDay() + 6) % 7; // Monday = 0
    s.setDate(s.getDate() - dow);
    const e = endOfDay(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6));
    return { start: s, end: e, label: `${fmt(s)} – ${fmt(e)}` };
  }
  if (key === 'month') {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    const e = endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    return { start: s, end: e, label: s.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) };
  }
  if (key === 'year') {
    const s = new Date(now.getFullYear(), 0, 1);
    const e = endOfDay(new Date(now.getFullYear(), 11, 31));
    return { start: s, end: e, label: String(now.getFullYear()) };
  }
  const from = customFrom ? startOfDay(new Date(`${customFrom}T00:00:00`)) : startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
  const to = customTo ? endOfDay(new Date(`${customTo}T00:00:00`)) : endOfDay(now);
  const [s, e] = from <= to ? [from, to] : [startOfDay(to), endOfDay(from)];
  return { start: s, end: e, label: `${fmt(s)} – ${fmt(e)}` };
}

/** The equally long window just before `range`, for "vs previous period" deltas. */
export function previousRange(range: PeriodRange): PeriodRange {
  const len = range.end.getTime() - range.start.getTime();
  const end = new Date(range.start.getTime() - 1);
  const start = new Date(end.getTime() - len);
  return { start, end, label: 'previous period' };
}

export function inRange(value: string | undefined | null, range: PeriodRange): boolean {
  const t = ts(value);
  return t >= range.start.getTime() && t <= range.end.getTime();
}

export interface Bucket {
  label: string;
  start: number;
  end: number;
  count: number;
  value: number;
}

/** Splits a range into chart buckets: hours (today), days (≤ 45 days) or months. */
export function makeBuckets(range: PeriodRange, key: PeriodKey): Bucket[] {
  const out: Bucket[] = [];
  const s = range.start;
  const days = Math.round((range.end.getTime() - range.start.getTime()) / 86400000);
  if (key === 'today') {
    for (let h = 0; h < 24; h += 2) {
      const a = new Date(s.getFullYear(), s.getMonth(), s.getDate(), h);
      const b = new Date(s.getFullYear(), s.getMonth(), s.getDate(), h + 2);
      out.push({ label: `${String(h).padStart(2, '0')}h`, start: a.getTime(), end: b.getTime() - 1, count: 0, value: 0 });
    }
    return out;
  }
  if (days <= 45) {
    for (let i = 0; i <= days; i++) {
      const a = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i);
      const b = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i + 1);
      const label =
        key === 'week'
          ? a.toLocaleDateString(undefined, { weekday: 'short' })
          : String(a.getDate());
      out.push({ label, start: a.getTime(), end: b.getTime() - 1, count: 0, value: 0 });
    }
    return out;
  }
  let cursor = new Date(s.getFullYear(), s.getMonth(), 1);
  while (cursor <= range.end) {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    out.push({
      label: cursor.toLocaleDateString(undefined, { month: 'short' }),
      start: cursor.getTime(),
      end: next.getTime() - 1,
      count: 0,
      value: 0,
    });
    cursor = next;
  }
  return out;
}

export function fillBuckets<T>(buckets: Bucket[], rows: T[], dateOf: (r: T) => string, valueOf?: (r: T) => number): Bucket[] {
  const copy = buckets.map((b) => ({ ...b }));
  for (const r of rows) {
    const t = ts(dateOf(r));
    const b = copy.find((x) => t >= x.start && t <= x.end);
    if (!b) continue;
    b.count += 1;
    b.value += valueOf ? valueOf(r) : 0;
  }
  return copy;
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

/* ── Formatting ──────────────────────────────────────────────────────────── */

export function money(value: number, currency = 'RWF'): string {
  const n = Number(value) || 0;
  return `${currency} ${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function compactMoney(value: number, currency = 'RWF'): string {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${currency} ${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
  if (abs >= 1e6) return `${currency} ${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1e4) return `${currency} ${(n / 1e3).toFixed(0)}K`;
  return money(n, currency);
}

export function shortDate(value: string | undefined | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function dateTime(value: string | undefined | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function relativeTime(value: string | undefined | null, now = Date.now()): string {
  const t = ts(value);
  if (!t) return '—';
  const diff = Math.round((now - t) / 1000);
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 86400 * 31) {
    const d = Math.floor(diff / 86400);
    return d === 1 ? 'Yesterday' : `${d} days ago`;
  }
  return shortDate(value);
}

export function initials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '·';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

export function quantityLabel(n: number, unit: string): string {
  const v = Number(n) || 0;
  return `${v.toLocaleString()} ${unit || 'units'}`;
}
