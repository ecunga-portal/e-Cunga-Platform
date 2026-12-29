/**
 * Accountant workspace — pure data helpers.
 * Turns the company's invoices and requisitions into the bills the accountant works with:
 * quotations to approve, approved bills to pay, part payments, credit and settled bills.
 */
import type { Invoice, InvoiceInstallment, Requisition } from '../../../types/portal.ts';
import { displayOrderRef } from '../supplier/supplierModel.ts';
import { startOfDay, ts, type Tone } from '../workspace/format.ts';

export { displayOrderRef } from '../supplier/supplierModel.ts';
export { plural } from '../supervisor/supervisorModel.ts';
export * from '../workspace/format.ts';

/* ── Stages ──────────────────────────────────────────────────────────────── */

/**
 * Where a bill stands for the accountant:
 * review (quotation to approve) → topay → partial / credit → paid.
 * `outside` is bought from a supplier who is not on e-Cunga: the clerk handles its documents,
 * so there is nothing to approve or pay here.
 */
export type BillStage = 'review' | 'topay' | 'partial' | 'credit' | 'paid' | 'rejected' | 'outside';

export const STAGE_META: Record<BillStage, { label: string; short: string; tone: Tone; hint: string }> = {
  review: {
    label: 'Waiting for your approval',
    short: 'To approve',
    tone: 'brand',
    hint: 'Check the quotation against the request, then approve it or reject it with a reason',
  },
  topay: { label: 'Approved, waiting for payment', short: 'To pay', tone: 'warn', hint: 'Pay it in full or in part, or let the supplier deliver on credit' },
  partial: { label: 'Partly paid', short: 'Part paid', tone: 'info', hint: 'Record the next payment when it goes out' },
  credit: { label: 'Bought on credit', short: 'On credit', tone: 'info', hint: 'The supplier delivers now; record the payment when you pay' },
  paid: { label: 'Paid', short: 'Paid', tone: 'ok', hint: 'Paid in full' },
  rejected: { label: 'Rejected', short: 'Rejected', tone: 'bad', hint: 'The quotation was rejected' },
  outside: { label: 'Bought outside e-Cunga', short: 'Outside', tone: 'neutral', hint: 'The clerk handles the documents of outside suppliers' },
};

/** Stages with money still owed to the supplier. */
export const OWED_STAGES: BillStage[] = ['topay', 'partial', 'credit'];

/** The four steps in a bill's progress bar. */
export const BILL_STEPS = ['Quotation', 'Approved', 'Payment', 'Paid'];

export function stepOf(stage: BillStage): number {
  if (stage === 'review' || stage === 'rejected') return 0;
  if (stage === 'topay') return 1;
  if (stage === 'partial' || stage === 'credit') return 2;
  return 3;
}

const PAID_STATUSES = ['paid', 'creditAndPaid', 'deliveryNoteAttached', 'closed'];

function stageOf(inv: Invoice, req: Requisition | undefined): BillStage | 'clerk' {
  const s = inv.status;
  if (s === 'rejected') return 'rejected';
  const external = !String(inv.supplierId || '').trim();
  if (['proformaReceived', 'sent', 'draft'].includes(s)) {
    /* The clerk accepts the supplier's quotation first; only then does it reach finance. */
    if (req?.status === 'proformaAwaitingClerk') return 'clerk';
    return external ? 'outside' : 'review';
  }
  if (PAID_STATUSES.includes(s)) return 'paid';
  if (external) return 'outside';
  if (s === 'proformaApproved') return 'topay';
  if (s === 'partiallyPaid') return 'partial';
  if (s === 'creditPurchase') return 'credit';
  return 'outside';
}

/* ── Payment methods ─────────────────────────────────────────────────────── */

/** The server's payment channels, in plain words. */
export const PAYMENT_METHODS = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'cash', label: 'Cash' },
  { value: 'check', label: 'Cheque' },
  { value: 'credit_card', label: 'Card' },
  { value: 'other', label: 'Other' },
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['value'];

export function methodLabel(value: string): string {
  return PAYMENT_METHODS.find((m) => m.value === value)?.label || '';
}

/* ── Bills ───────────────────────────────────────────────────────────────── */

export interface BillDocs {
  quotation: string;
  finalInvoice: string;
  deliveryNote: string;
  proof: string;
  receipt: string;
}

export interface Bill {
  id: string;
  /** Quotation or invoice number from the supplier. */
  ref: string;
  /** The purchase request it pays for (REQ-…), when there is one. */
  reqRef: string;
  invoice: Invoice;
  req: Requisition | undefined;
  stage: BillStage;
  title: string;
  supplierId: string;
  supplierName: string;
  clerkName: string;
  department: string;
  itemSummary: string;
  itemCount: number;
  amount: number;
  /** What the clerk expected it to cost, from the request lines. */
  estimate: number;
  amountPaid: number;
  balance: number;
  currency: string;
  issuedAt: string;
  updatedAt: string;
  paidAt: string;
  /** Pay-by date (credit or the next part payment); empty when none was set. */
  dueAt: string;
  method: string;
  installments: InvoiceInstallment[];
  docs: BillDocs;
}

function newestFirst(a: Invoice, b: Invoice) {
  return ts(b.updatedAt || b.createdAt) - ts(a.updatedAt || a.createdAt);
}

const clean = (v: unknown) => String(v || '').trim();

/**
 * One bill per purchase request: the newest invoice, with the documents of every invoice on that
 * request (an older final-invoice row may carry the tax invoice or the delivery note).
 * Invoices with no request stand on their own.
 */
export function buildBills(invoices: Invoice[], requisitions: Requisition[], currency = 'RWF'): Bill[] {
  const reqById = new Map(requisitions.map((r) => [String(r.id), r]));
  const groups = new Map<string, Invoice[]>();
  for (const inv of invoices) {
    const key = clean(inv.requisitionId) || `inv:${inv.id}`;
    groups.set(key, [...(groups.get(key) || []), inv]);
  }

  const bills: Bill[] = [];
  for (const [key, rows] of groups) {
    const sorted = [...rows].sort(newestFirst);
    const inv = sorted[0];
    const req = key.startsWith('inv:') ? undefined : reqById.get(key);
    const stage = stageOf(inv, req);
    if (stage === 'clerk') continue;

    const pick = (get: (i: Invoice) => string) => clean(get(inv)) || clean(sorted.map(get).find((v) => clean(v)));
    const docs: BillDocs = {
      quotation: clean(sorted.find((i) => i.type === 'proforma' && clean(i.attachmentUrl))?.attachmentUrl) || (inv.type === 'proforma' ? clean(inv.attachmentUrl) : ''),
      finalInvoice: pick((i) => i.finalInvoiceUrl) || clean(sorted.find((i) => i.type === 'final' && clean(i.attachmentUrl))?.attachmentUrl),
      deliveryNote: pick((i) => i.deliveryNoteUrl),
      /* A part payment may carry its proof on the instalment only. */
      proof: pick((i) => i.paymentProofUrl) || clean([...(inv.installments || [])].reverse().find((x) => clean(x.paymentProofUrl))?.paymentProofUrl),
      receipt: pick((i) => i.receiptUrl),
    };

    const amount = Number(inv.amount) || 0;
    const paid = stage === 'paid';
    const amountPaid = paid ? Math.max(amount, Number(inv.amountPaid) || 0) : Number(inv.amountPaid) || 0;
    const owed = OWED_STAGES.includes(stage as BillStage);
    const balance = owed ? Math.max(0, amount - amountPaid) : 0;
    const lines = req?.lines || [];
    const names = lines.map((l) => l.description).filter(Boolean);

    bills.push({
      id: inv.id,
      ref: inv.invoiceNumber || inv.reference || inv.id,
      reqRef: req ? displayOrderRef(req.id) : '',
      invoice: inv,
      req,
      stage: stage as BillStage,
      title: req?.title || names[0] || 'Supplier invoice',
      supplierId: clean(inv.supplierId || req?.supplierId),
      supplierName: inv.supplierName || req?.supplierName || 'Outside supplier',
      clerkName: req?.clerkName || '',
      department: req?.requestingDepartment || '',
      itemSummary: names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2} more` : names.join(', '),
      itemCount: lines.length,
      amount,
      estimate: lines.reduce((sum, l) => sum + (Number(l.estimatedCost) || 0), 0),
      amountPaid,
      balance,
      currency: inv.currency || currency,
      issuedAt: inv.createdAt,
      updatedAt: inv.updatedAt || inv.createdAt,
      paidAt: inv.paidAt || (paid ? inv.updatedAt : ''),
      dueAt: owed ? inv.paymentDeadline || inv.dueDate || '' : '',
      /* The server defaults the channel to "other", so it only means something once money moved or credit was agreed. */
      method: amountPaid > 0 || stage === 'credit' ? inv.paymentChannel || '' : '',
      installments: inv.installments || [],
      docs,
    });
  }
  return bills.sort((a, b) => ts(b.updatedAt) - ts(a.updatedAt));
}

/* ── Due dates ───────────────────────────────────────────────────────────── */

/** Whole days until the pay-by date (negative when late); null when there is none. */
export function daysUntilDue(bill: Pick<Bill, 'dueAt'>, now = new Date()): number | null {
  const t = ts(bill.dueAt);
  if (!t) return null;
  return Math.round((startOfDay(new Date(t)).getTime() - startOfDay(now).getTime()) / 86400000);
}

export type DueState = 'late' | 'soon' | 'later' | 'none';

/** Within a week counts as soon: the server reminds everyone 7 days and 1 day before. */
export function dueState(bill: Pick<Bill, 'dueAt' | 'balance'>, now = new Date()): DueState {
  if (!bill.balance) return 'none';
  const d = daysUntilDue(bill, now);
  if (d == null) return 'none';
  if (d < 0) return 'late';
  if (d <= 7) return 'soon';
  return 'later';
}

export function dueText(bill: Pick<Bill, 'dueAt' | 'balance'>, now = new Date()): string {
  const d = daysUntilDue(bill, now);
  if (d == null) return '';
  if (d < -1) return `${Math.abs(d)} days late`;
  if (d === -1) return '1 day late';
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  return `Due in ${d} days`;
}

/** Days a quotation has waited for the accountant. */
export function daysWaiting(bill: Pick<Bill, 'updatedAt'>, now = Date.now()): number {
  const t = ts(bill.updatedAt);
  return t ? Math.max(0, Math.floor((now - t) / 86400000)) : 0;
}

/** How far the quotation is from the clerk's estimate, as a signed percentage; null without an estimate. */
export function estimateGap(bill: Pick<Bill, 'amount' | 'estimate'>): number | null {
  if (!bill.estimate || !bill.amount) return null;
  return Math.round(((bill.amount - bill.estimate) / bill.estimate) * 100);
}

/* ── Payments ────────────────────────────────────────────────────────────── */

export interface PaymentEntry {
  id: string;
  bill: Bill;
  at: string;
  amount: number;
  method: string;
  proof: string;
  /** Set for a recorded part payment, so a proof can be attached to it later. */
  installmentId?: string;
}

/**
 * Every payment that went out: each recorded part payment, plus one entry for a bill
 * paid in one go (no part payments on record).
 */
export function buildPayments(bills: Bill[]): PaymentEntry[] {
  const out: PaymentEntry[] = [];
  for (const b of bills) {
    const parts = b.installments.filter((i) => i.paid && Number(i.amount) > 0);
    parts.forEach((p, i) =>
      out.push({
        id: `${b.id}:${p.id || i}`,
        bill: b,
        at: p.paidAt || b.updatedAt,
        amount: Number(p.amount) || 0,
        method: b.method,
        proof: clean(p.paymentProofUrl),
        installmentId: p.id || undefined,
      })
    );
    const recorded = parts.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const rest = b.amountPaid - recorded;
    if (rest > 0.5 && (b.stage === 'paid' || b.stage === 'partial' || b.stage === 'credit')) {
      /* A part payment also copies its proof onto the bill, so that copy is not proof of this payment. */
      const partProofs = new Set(parts.map((p) => clean(p.paymentProofUrl)).filter(Boolean));
      const own = clean(b.invoice.paymentProofUrl);
      const proof = parts.length ? (partProofs.has(own) ? '' : own) : b.docs.proof;
      out.push({ id: `${b.id}:full`, bill: b, at: b.paidAt || b.updatedAt, amount: rest, method: b.method, proof });
    }
  }
  return out.sort((a, b) => ts(b.at) - ts(a.at));
}

/* ── Suppliers ───────────────────────────────────────────────────────────── */

export interface SupplierLedger {
  key: string;
  supplierId: string;
  name: string;
  bills: Bill[];
  billed: number;
  paid: number;
  owed: number;
  late: number;
  toApprove: number;
  lastAt: string;
}

/** Totals per supplier across every approved bill (quotations still under review count as waiting). */
export function buildLedgers(bills: Bill[]): SupplierLedger[] {
  const map = new Map<string, SupplierLedger>();
  for (const b of bills) {
    if (b.stage === 'rejected') continue;
    const key = b.supplierId || `name:${b.supplierName.toLowerCase()}`;
    const row =
      map.get(key) ||
      ({ key, supplierId: b.supplierId, name: b.supplierName, bills: [], billed: 0, paid: 0, owed: 0, late: 0, toApprove: 0, lastAt: '' } satisfies SupplierLedger);
    row.bills.push(b);
    if (b.stage === 'review') row.toApprove += 1;
    else row.billed += b.amount;
    row.paid += b.amountPaid;
    row.owed += b.balance;
    if (dueState(b) === 'late') row.late += 1;
    if (ts(b.updatedAt) > ts(row.lastAt)) row.lastAt = b.updatedAt;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.owed - a.owed || b.billed - a.billed);
}

export function supplierKey(b: Pick<Bill, 'supplierId' | 'supplierName'>): string {
  return b.supplierId || `name:${b.supplierName.toLowerCase()}`;
}

/* ── Ordering ────────────────────────────────────────────────────────────── */

/** Bills to pay, most urgent first: by pay-by date, then the ones without a date, oldest first. */
export function byUrgency(a: Bill, b: Bill): number {
  const da = ts(a.dueAt);
  const db = ts(b.dueAt);
  if (da && db) return da - db;
  if (da) return -1;
  if (db) return 1;
  return ts(a.issuedAt) - ts(b.issuedAt);
}

/** Quotations to approve, the one waiting longest first. */
export function byWaiting(a: Bill, b: Bill): number {
  return ts(a.updatedAt) - ts(b.updatedAt);
}
