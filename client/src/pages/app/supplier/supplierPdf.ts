/* PDF documents the supplier generates: in-platform quotations and purchase-order sheets. */
import { createPdf } from '../../../utils/buildPdf.ts';
import type { SupplierOrder } from './supplierModel.ts';
import { money, shortDate } from './supplierModel.ts';

export interface QuoteLine {
  description: string;
  unit: string;
  requested: number;
  supply: number;
  unitPrice: number;
}

export interface QuoteTerms {
  reference: string;
  currency: string;
  vat: boolean;
  validityDays: number;
  leadTime: string;
  paymentTerms: string;
  notes: string;
}

export const VAT_RATE = 0.18;

export function quoteTotals(lines: QuoteLine[], vat: boolean) {
  const subtotal = lines.reduce((sum, l) => sum + (Number(l.supply) || 0) * (Number(l.unitPrice) || 0), 0);
  const tax = vat ? Math.round(subtotal * VAT_RATE) : 0;
  return { subtotal, tax, total: subtotal + tax };
}

interface Issuer {
  companyName: string;
  logoUrl?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  location?: string;
}

/** Builds the quotation PDF and returns it as an uploadable File. */
/** What the quotation is prepared for: a supplier's order, or a clerk's request quoted by a supplier outside e-Cunga. */
export type QuoteFor = Pick<SupplierOrder, 'facility' | 'ref' | 'department' | 'location' | 'requester'>;

export async function buildQuotationPdf(order: QuoteFor, lines: QuoteLine[], terms: QuoteTerms, issuer: Issuer): Promise<File> {
  const issued = new Date();
  const validUntil = terms.validityDays > 0 ? new Date(issued.getTime() + terms.validityDays * 86400000) : null;
  const pdf = await createPdf({
    title: 'Quotation / Proforma Invoice',
    companyName: issuer.companyName,
    logoUrl: issuer.logoUrl,
    subtitle: `${terms.reference} · Prepared for ${order.facility}`,
    period: validUntil ? `Issued ${shortDate(issued.toISOString())} · Valid until ${shortDate(validUntil.toISOString())}` : `Issued ${shortDate(issued.toISOString())}`,
  });


  pdf.twoColumn(
    {
      title: 'Supplier',
      rows: [
        ['Company', issuer.companyName],
        ...(issuer.contactName ? [['Contact person', issuer.contactName] as [string, unknown]] : []),
        ...(issuer.phone ? [['Phone', issuer.phone] as [string, unknown]] : []),
        ...(issuer.email ? [['Email', issuer.email] as [string, unknown]] : []),
        ...(issuer.location ? [['Address', issuer.location] as [string, unknown]] : []),
      ],
    },
    {
      title: 'Prepared for',
      rows: [
        ['Health facility', order.facility],
        ['Purchase order', order.ref],
        ...(order.department ? [['Department / ward', order.department] as [string, unknown]] : []),
        ...(order.location ? [['Delivery location', order.location] as [string, unknown]] : []),
        ...(order.requester ? [['Requested by', order.requester] as [string, unknown]] : []),
      ],
    }
  );


  const quoted = lines.filter((l) => l.supply > 0);
  pdf.section('Items quoted', { count: quoted.length });
  pdf.table(
    ['#', 'Item description', 'Qty', 'Unit', 'Unit price', 'Amount'],
    quoted.map((l, i) => [
      i + 1,
      l.description,
      l.supply.toLocaleString(),
      l.unit || 'units',
      money(l.unitPrice, terms.currency),
      money(l.supply * l.unitPrice, terms.currency),
    ]),
    { colWidths: [10, 66, 20, 22, 32, 32] }
  );

  const { subtotal, tax, total } = quoteTotals(quoted, terms.vat);
  pdf.spacer(2);
  pdf.kv('Subtotal', money(subtotal, terms.currency));
  if (terms.vat) pdf.kv('VAT (18%)', money(tax, terms.currency), { shaded: true });
  pdf.kv('Total amount', money(total, terms.currency), { shaded: !terms.vat, valueColor: '#692751' });

  /* Only the terms that were given: a quotation typed in by a clerk may have none. */
  const termRows: [string, string][] = [
    ...(terms.paymentTerms ? [['Payment terms', terms.paymentTerms] as [string, string]] : []),
    ...(terms.leadTime ? [['Delivery lead time', terms.leadTime] as [string, string]] : []),
    ...(terms.validityDays > 0 ? [['Quotation validity', `${terms.validityDays} days`] as [string, string]] : []),
  ];
  if (termRows.length || terms.notes) pdf.section('Terms');
  termRows.forEach(([k, v], i) => pdf.kv(k, v, { shaded: i % 2 === 0 }));
  if (terms.notes) {
    pdf.spacer(2);
    pdf.para(terms.notes);
  }
  pdf.spacer(3);
  pdf.callout('Delivery is made with the supplier delivery note. Goods must be checked against this quotation at reception.', 'info');

  pdf.footer();
  const blob = pdf.doc.output('blob');
  const safeRef = terms.reference.replace(/[^A-Za-z0-9_-]+/g, '-');
  return new File([blob], `${safeRef || 'quotation'}.pdf`, { type: 'application/pdf' });
}

/** Downloads a printable sheet of the purchase order. */
export async function downloadOrderSheet(order: SupplierOrder, companyName: string, logoUrl?: string): Promise<void> {
  const pdf = await createPdf({
    title: 'Purchase Order',
    companyName,
    logoUrl,
    subtitle: `${order.ref} · ${order.facility}`,
    period: `Received ${shortDate(order.receivedAt)}`,
  });
  pdf.section('Order details');
  pdf.kv('Health facility', order.facility, { shaded: true });
  pdf.kv('Order reference', order.ref);
  pdf.kv('Department / ward', order.department || '—', { shaded: true });
  pdf.kv('Delivery location', order.location || '—');
  pdf.kv('Requested by', order.requester || '—', { shaded: true });
  pdf.kv('Priority', order.priority);
  if (order.req.clerkJustification) {
    pdf.spacer(2);
    pdf.para(`Clinical justification: ${order.req.clerkJustification}`);
  }
  pdf.section('Requested items', { count: order.lines.length });
  pdf.table(
    ['#', 'Item description', 'Requested', 'Unit', 'Supplied'],
    order.lines.map((l, i) => [
      i + 1,
      l.description,
      (Number(l.quantity) || 0).toLocaleString(),
      l.unit || 'units',
      l.suppliedQuantity != null ? Number(l.suppliedQuantity).toLocaleString() : '—',
    ]),
    { colWidths: [10, 92, 28, 26, 26] }
  );
  if (order.invoice) {
    pdf.section('Quotation');
    pdf.kv('Reference', order.invoice.reference || '—', { shaded: true });
    pdf.kv('Amount', money(order.amount, order.currency));
    pdf.kv('Paid', money(order.amountPaid, order.currency), { shaded: true });
    pdf.kv('Balance', money(order.balance, order.currency));
  }
  pdf.save(`${order.ref || 'purchase-order'}`);
}

const CHANNEL_LABEL: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  mobile_money: 'Mobile money',
  cash: 'Cash',
  check: 'Cheque',
  credit_card: 'Card',
  other: 'Other',
};

export function paymentChannelLabel(channel?: string) {
  return channel ? CHANNEL_LABEL[channel] || channel : '';
}

/** Receipt number derived from the order, so re-generating gives the same number. */
export function receiptNumber(order: SupplierOrder) {
  return `RCT-${order.ref.replace(/^(PO|REQ)-?/i, '')}`;
}

/** Builds a payment receipt for what the facility has paid so far, as an uploadable File. */
export async function buildReceiptPdf(order: SupplierOrder, issuer: Issuer, note = ''): Promise<File> {
  const inv = order.invoice;
  const number = receiptNumber(order);
  const issued = new Date();
  const pdf = await createPdf({
    title: 'Payment Receipt',
    companyName: issuer.companyName,
    logoUrl: issuer.logoUrl,
    subtitle: `${number} · Issued to ${order.facility}`,
    period: `Issued ${shortDate(issued.toISOString())}`,
  });


  pdf.twoColumn(
    {
      title: 'Issued by',
      rows: [
        ['Supplier', issuer.companyName],
        ...(issuer.contactName ? [['Contact person', issuer.contactName] as [string, unknown]] : []),
        ...(issuer.phone ? [['Phone', issuer.phone] as [string, unknown]] : []),
        ...(issuer.email ? [['Email', issuer.email] as [string, unknown]] : []),
        ...(issuer.location ? [['Address', issuer.location] as [string, unknown]] : []),
      ],
    },
    {
      title: 'Received from',
      rows: [
        ['Health facility', order.facility],
        ['Purchase order', order.ref],
        ...(inv?.reference ? [['Quotation', inv.reference] as [string, unknown]] : []),
        ...(inv?.invoiceNumber ? [['Invoice number', inv.invoiceNumber] as [string, unknown]] : []),
      ],
    }
  );


  const paidInstallments = (inv?.installments || []).filter((x) => x.paid && Number(x.amount) > 0);
  if (paidInstallments.length > 1) {
    pdf.section('Payments', { count: paidInstallments.length });
    pdf.table(
      ['#', 'Date', 'Amount'],
      paidInstallments.map((x, i) => [i + 1, x.paidAt ? shortDate(x.paidAt) : '—', money(x.amount, order.currency)]),
      { colWidths: [12, 90, 80] }
    );
  }

  pdf.section('Payment');
  pdf.kv('Order total', money(order.amount, order.currency), { shaded: true });
  pdf.kv('Amount received', money(order.amountPaid, order.currency), { valueColor: '#15803d' });
  pdf.kv('Balance remaining', money(order.balance, order.currency), { shaded: true });
  if (inv?.paidAt) pdf.kv('Paid on', shortDate(inv.paidAt));
  const channel = paymentChannelLabel(inv?.paymentChannel);
  if (channel) pdf.kv('Payment method', channel, { shaded: true });

  if (note.trim()) {
    pdf.spacer(2);
    pdf.para(note.trim());
  }
  pdf.spacer(3);
  pdf.callout(
    order.balance > 0
      ? `Received with thanks. ${money(order.balance, order.currency)} remains due on this order.`
      : 'Received with thanks. This order is paid in full.',
    'info'
  );

  pdf.footer();
  const blob = pdf.doc.output('blob');
  return new File([blob], `${number}.pdf`, { type: 'application/pdf' });
}
