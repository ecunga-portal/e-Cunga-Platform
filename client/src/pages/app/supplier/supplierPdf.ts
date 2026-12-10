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
export async function buildQuotationPdf(order: SupplierOrder, lines: QuoteLine[], terms: QuoteTerms, issuer: Issuer): Promise<File> {
  const issued = new Date();
  const validUntil = new Date(issued.getTime() + terms.validityDays * 86400000);
  const pdf = await createPdf({
    title: 'Quotation / Proforma Invoice',
    companyName: issuer.companyName,
    logoUrl: issuer.logoUrl,
    subtitle: `${terms.reference} · Prepared for ${order.facility}`,
    period: `Issued ${shortDate(issued.toISOString())} · Valid until ${shortDate(validUntil.toISOString())}`,
  });

  pdf.section('Supplier');
  pdf.kv('Company', issuer.companyName, { shaded: true });
  if (issuer.contactName) pdf.kv('Contact person', issuer.contactName);
  if (issuer.phone) pdf.kv('Phone', issuer.phone, { shaded: true });
  if (issuer.email) pdf.kv('Email', issuer.email);
  if (issuer.location) pdf.kv('Address', issuer.location, { shaded: true });

  pdf.section('Prepared for');
  pdf.kv('Health facility', order.facility, { shaded: true });
  pdf.kv('Purchase order', order.ref);
  if (order.department) pdf.kv('Department / ward', order.department, { shaded: true });
  if (order.location) pdf.kv('Delivery location', order.location);
  if (order.requester) pdf.kv('Requested by', order.requester, { shaded: true });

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

  pdf.section('Terms');
  pdf.kv('Payment terms', terms.paymentTerms || '—', { shaded: true });
  pdf.kv('Delivery lead time', terms.leadTime || '—');
  pdf.kv('Quotation validity', `${terms.validityDays} days`, { shaded: true });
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
