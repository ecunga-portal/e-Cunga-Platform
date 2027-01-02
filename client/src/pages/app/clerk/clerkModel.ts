/* What the clerk pages derive from the portal state: their requests, usage records and the words for each state. */
import type { Consumption, Invoice, Requisition } from '../../../types/portal.ts';
import { buildPurchases, type Purchase, type PurchaseStage } from '../supervisor/supervisorModel.ts';
import { resolvePortalDocumentUrl } from '../../../components/InvoiceDocumentActions.tsx';
import type { Tone } from '../workspace/format.ts';

export * from '../supervisor/supervisorModel.ts';

export type RequestStage = PurchaseStage | 'draft';

/** A purchase request as the clerk who wrote it sees it. */
export interface ClerkRequest extends Omit<Purchase, 'stage'> {
  stage: RequestStage;
  /** The next thing this clerk has to do on it, if anything. */
  todo: ClerkTodo | null;
  proformaUrl: string;
  finalInvoiceUrl: string;
  deliveryNoteUrl: string;
  /** Invoice the delivery note goes on, once finance has paid or released it. */
  deliveryNoteInvoice: Invoice | null;
  totalQty: number;
}

export type ClerkTodo = 'send' | 'fix' | 'checkQuote' | 'uploadQuote' | 'uploadInvoice' | 'uploadDelivery';

export const TODO_LABEL: Record<ClerkTodo, string> = {
  send: 'Finish and send',
  fix: 'Fix and send again',
  checkQuote: 'Check the quotation',
  uploadQuote: 'Add the quotation',
  uploadInvoice: 'Upload the invoice',
  uploadDelivery: 'Upload the delivery note',
};

export const REQUEST_STAGE_META: Record<RequestStage, { label: string; short: string; tone: Tone; hint: string }> = {
  draft: { label: 'Draft', short: 'Draft', tone: 'neutral', hint: 'Not sent yet. Finish it and send it to your supervisor' },
  review: { label: 'Waiting for approval', short: 'Pending', tone: 'warn', hint: 'Your supervisor approves it, changes it or rejects it' },
  quoting: { label: 'Waiting for a quotation', short: 'Quoting', tone: 'info', hint: 'Approved. The supplier prepares the quotation' },
  quoted: { label: 'Quotation under review', short: 'Quoted', tone: 'info', hint: 'Finance checks the quotation before it is accepted' },
  invoicing: { label: 'Waiting for the invoice', short: 'Invoicing', tone: 'info', hint: 'Quotation accepted. The supplier sends the final invoice' },
  payment: { label: 'Waiting for payment', short: 'To pay', tone: 'info', hint: 'Invoice received. The accountant records the payment' },
  done: { label: 'Completed', short: 'Completed', tone: 'ok', hint: 'Paid and closed' },
  rejected: { label: 'Rejected', short: 'Rejected', tone: 'bad', hint: 'Your supervisor rejected it. Fix it and send it again' },
  cancelled: { label: 'Cancelled', short: 'Cancelled', tone: 'neutral', hint: 'This request was cancelled' },
};

export const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low', hint: 'Routine restock' },
  { value: 'normal', label: 'Normal', hint: 'Needed in a few days' },
  { value: 'high', label: 'High', hint: 'Needed within a day' },
  { value: 'critical', label: 'Urgent', hint: 'Needed now' },
] as const;

function docUrl(url: unknown) {
  return resolvePortalDocumentUrl(url);
}

function invoicesFor(invoices: Invoice[], id: string) {
  return invoices.filter((i) => String(i.requisitionId || (i as Invoice & { stockRequestId?: string }).stockRequestId || '').trim() === id);
}

function todoOf(stage: RequestStage, req: Requisition, r: Pick<ClerkRequest, 'external' | 'proformaUrl' | 'finalInvoiceUrl' | 'deliveryNoteUrl' | 'deliveryNoteInvoice'>): ClerkTodo | null {
  if (stage === 'draft') return 'send';
  if (stage === 'rejected') return 'fix';
  if (req.status === 'proformaAwaitingClerk') return 'checkQuote';
  const approved = !['review', 'rejected', 'cancelled'].includes(stage);
  if (r.external && approved && !r.proformaUrl) return 'uploadQuote';
  if (r.external && approved && r.proformaUrl && !r.finalInvoiceUrl) return 'uploadInvoice';
  if (!r.deliveryNoteUrl && (r.deliveryNoteInvoice || (r.external && r.finalInvoiceUrl))) return 'uploadDelivery';
  return null;
}

/** Every request this clerk can see, drafts included, newest first. */
export function buildClerkRequests(requisitions: Requisition[], invoices: Invoice[], currency: string): ClerkRequest[] {
  const sent = new Map(buildPurchases(requisitions, invoices, currency).map((p) => [p.id, p]));
  const drafts = buildPurchases(
    requisitions.filter((r) => r.status === 'draft').map((r) => ({ ...r, status: 'submitted' as Requisition['status'] })),
    invoices,
    currency
  );
  const draftIds = new Set(drafts.map((d) => d.id));
  return requisitions
    .map((req) => {
      const base = draftIds.has(req.id) ? drafts.find((d) => d.id === req.id) : sent.get(req.id);
      if (!base) return null;
      const stage: RequestStage = draftIds.has(req.id) ? 'draft' : base.stage;
      const own = invoicesFor(invoices, req.id);
      const proformaUrl = docUrl(own.find((i) => String(i.attachmentUrl || '').trim())?.attachmentUrl);
      const finalInvoiceUrl = docUrl(own.find((i) => String(i.finalInvoiceUrl || '').trim())?.finalInvoiceUrl);
      const deliveryNoteUrl = docUrl(own.find((i) => String(i.deliveryNoteUrl || '').trim())?.deliveryNoteUrl);
      const deliveryNoteInvoice =
        own.find((i) => ['paid', 'creditPurchase', 'finalInvoiceReceived'].includes(i.status) && !String(i.deliveryNoteUrl || '').trim()) || null;
      const external = !String(req.supplierId || '').trim() && !['draft', 'review', 'rejected', 'cancelled'].includes(stage);
      const docs = { external, proformaUrl, finalInvoiceUrl, deliveryNoteUrl, deliveryNoteInvoice };
      return {
        ...base,
        req,
        stage,
        ...docs,
        todo: todoOf(stage, req, docs),
        totalQty: (req.lines || []).reduce((sum, l) => sum + (Number(l.quantity) || 0), 0),
        requestedAt: req.requestedAt || req.updatedAt,
      } satisfies ClerkRequest;
    })
    .filter((r): r is ClerkRequest => r !== null)
    .sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt)));
}

/* ── Usage records ───────────────────────────────────────────────────────── */

const BILL_PREFIX = 'Bill:';

export function isBill(c: Pick<Consumption, 'consumptionKind' | 'purpose'>) {
  return c.consumptionKind === 'bill' || String(c.purpose || '').startsWith(BILL_PREFIX);
}

/** Who a bill was for and any note, from the `Bill: recipient — note` purpose older records use. */
export function billParts(purpose: unknown): { recipient: string; note: string } {
  const p = String(purpose || '').trim();
  if (!p.startsWith(BILL_PREFIX)) return { recipient: p, note: '' };
  const rest = p.slice(BILL_PREFIX.length).trim();
  const sep = rest.indexOf(' — ');
  if (sep === -1) return { recipient: rest, note: '' };
  return { recipient: rest.slice(0, sep).trim(), note: rest.slice(sep + 3).trim() };
}

export function billPurpose(recipient: string, note: string) {
  const who = recipient.trim() || 'General';
  return note.trim() ? `${BILL_PREFIX} ${who} — ${note.trim()}` : `${BILL_PREFIX} ${who}`;
}

/** Sentence-case words for the purpose a usage record was saved with. */
export function usageFor(c: Pick<Consumption, 'consumptionKind' | 'purpose'>): string {
  const { recipient, note } = billParts(c.purpose);
  const who = recipient === 'Billed to patient/procedure' ? 'Patient or procedure' : recipient;
  if (!who) return 'Not recorded';
  const text = note ? `${who} · ${note}` : who;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The movement helper's labels, in plain words. */
export const MOVEMENT_LABEL: Record<string, string> = {
  'Initial Stock': 'Opening stock',
  'Stock Adjustment (+)': 'Count corrected up',
  'Stock Adjustment (−)': 'Count corrected down',
  Billed: 'Used',
  Usage: 'Used',
  Consumption: 'Used',
  'Stock Addition': 'Restocked',
  Requisition: 'Delivered from a request',
  'Requisition (partial)': 'Part delivered from a request',
};

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}
