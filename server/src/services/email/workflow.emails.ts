import { sendMail } from './transport.js';
import User from '../../models/User.js';

/** Requisition fields the workflow emails read. */
export interface WorkflowEmailRequisition {
  _id?: unknown;
  id?: unknown;
  companyId?: string | null;
  title: string;
  clerkId?: string | null;
  clerkName?: string | null;
  location?: string | null;
  priority?: string | null;
  supplierId?: string | null;
  lines?: readonly unknown[] | null;
}

/** Invoice (proforma / final) fields the workflow emails read. */
export interface WorkflowEmailInvoice {
  reference: string;
  amount: number;
  amountPaid?: number | null;
  currency?: string | null;
  status?: string | null;
  companyId?: string | null;
  supplierId?: string | null;
  supplierName?: string | null;
}

/** An already-loaded supplier user, to skip a lookup. */
interface WorkflowEmailSupplier {
  _id?: unknown;
  id?: unknown;
  email: string;
  fullName?: string | null;
}

export interface FinanceDecisionEmailArgs {
  invoice: WorkflowEmailInvoice;
  requisition: WorkflowEmailRequisition;
  hospitalName: string | null | undefined;
  decision: string;
  financeNote?: string | null | undefined;
}

export interface FinalInvoiceEmailArgs {
  invoice: WorkflowEmailInvoice;
  requisition: WorkflowEmailRequisition;
  hospitalName: string | null | undefined;
}

export interface InstallmentPaymentEmailArgs extends Omit<FinalInvoiceEmailArgs, 'requisition'> {
  /** May be null when the requisition isn't found; the email shows "—" instead. */
  requisition: WorkflowEmailRequisition | null;
  amountPaid: number;
  balanceRemaining: number;
}

/** Respect user opt-out for order / proforma / payment emails (default on). */
async function workflowEmailsEnabled(userId: unknown) {
  if (!userId) return false;
  const user = await User.findById(userId).select('notifyWorkflowEmails').lean();
  if (!user) return false;
  return user.notifyWorkflowEmails !== false;
}
import {
  MAIL_PRODUCT_NAME,
  buildEmailDocument,
  clientBaseUrl,
  emailDetailCard,
  emailParagraph,
  escapeHtml,
  mailSubjectPrefix,
} from './layout.js';

/**
 * Notify Supervisors that a clerk has submitted a new requisition
 */
export async function emailNewRequisitionToSupervisors(requisition: WorkflowEmailRequisition, companyName: string | null | undefined) {
  const supervisors = await User.find({
    companyId: requisition.companyId,
    role: 'supervisor',
    isActive: true,
  })
    .select('email fullName')
    .lean();

  const subject = `${mailSubjectPrefix()} New requisition — ${requisition.title}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Title', escapeHtml(requisition.title)],
    ['Submitted by', escapeHtml(requisition.clerkName)],
    ['Location', escapeHtml(requisition.location)],
    ['Priority', escapeHtml(String(requisition.priority || '').toUpperCase())],
    ['Line items', escapeHtml(String(requisition.lines?.length ?? 0))],
  ]);

  for (const s of supervisors) {
    const html = buildEmailDocument({
      preheader: subject,
      headline: 'New procurement request',
      accent: 'neutral',
      bodyHtml: `${emailParagraph(`Hello ${escapeHtml(s.fullName)},`)}
        ${emailParagraph(
          `A new requisition has been submitted for <strong>${escapeHtml(requisition.location)}</strong>. Please review and assign or approve in ${MAIL_PRODUCT_NAME}.`
        )}${card}`,
      ctaLabel: 'Review requisition',
      ctaPath: '/login',
      secondaryCtaLabel: 'Reset password',
      secondaryCtaPath: '/forgot-password',
      footerLine: `${escapeHtml(companyName)} · ${MAIL_PRODUCT_NAME}`,
    });

    await sendMail({
      to: s.email,
      subject,
      html,
      text: `New requisition: ${requisition.title} by ${requisition.clerkName}. Review at ${base}/login`,
    });
  }
}

/**
 * Notify Supplier that they have been selected to provide a proforma
 * EMAIL 1 of 3 for suppliers: Proforma requested
 */
export async function emailRequisitionAssignedToSupplier(requisition: WorkflowEmailRequisition, hospitalName: string | null | undefined) {
  if (!(await workflowEmailsEnabled(requisition.supplierId))) return;
  const supplier = await User.findById(requisition.supplierId).select('email fullName').lean();
  if (!supplier) return;

  const subject = `${mailSubjectPrefix()} Proforma requested — ${hospitalName}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Buyer organization', escapeHtml(hospitalName)],
    ['Request', escapeHtml(requisition.title)],
    ['Items', escapeHtml(String(requisition.lines?.length ?? 0))],
  ]);

  const html = buildEmailDocument({
    preheader: subject,
    headline: 'Supply chain request',
    accent: 'brand',
    bodyHtml: `${emailParagraph(`Hello ${escapeHtml(supplier.fullName || 'Partner')},`)}
      ${emailParagraph(
        `<strong>${escapeHtml(hospitalName)}</strong> has selected you to provide a proforma for their procurement request. Sign in to review line items and upload your quotation.`
      )}${card}`,
    ctaLabel: `Open ${MAIL_PRODUCT_NAME}`,
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${MAIL_PRODUCT_NAME} · supplier network`,
  });

  await sendMail({
    to: supplier.email,
    subject,
    html,
    text: `New proforma request from ${hospitalName}. Login at ${base}/login`,
  });
}

/**
 * Notify the requesting clerk that their requisition was approved and sent to a supplier.
 */
export async function emailRequisitionApprovedToClerk(
  requisition: WorkflowEmailRequisition,
  hospitalName: string | null | undefined,
  supplierLabel: string | null | undefined
) {
  const clerk = await User.findById(requisition.clerkId).select('email fullName').lean();
  if (!clerk?.email) return;

  const subject = `${mailSubjectPrefix()} Approved — ${requisition.title}`;
  const base = clientBaseUrl();
  const name = clerk.fullName || 'there';

  const html = buildEmailDocument({
    preheader: subject,
    headline: 'Requisition approved',
    accent: 'success',
    bodyHtml: `${emailParagraph(`Hello ${escapeHtml(name)},`)}
      ${emailParagraph(
        `Your supervisor has approved <strong>${escapeHtml(requisition.title)}</strong> and assigned it to <strong>${escapeHtml(supplierLabel || 'a supplier')}</strong> for a proforma.`
      )}
      ${emailParagraph(`Reference: <strong>${escapeHtml(String(requisition._id || requisition.id))}</strong>`)}`,
    ctaLabel: 'Track in portal',
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
  });

  await sendMail({
    to: clerk.email,
    subject,
    html,
    text: `Requisition "${requisition.title}" approved. ${base}/login`,
  });
}

/**
 * Notify the requesting clerk that the supervisor rejected the requisition
 */
export async function emailRequisitionRejectedToClerk(
  requisition: WorkflowEmailRequisition,
  hospitalName: string | null | undefined,
  supervisorNote: string | null | undefined
) {
  const clerk = await User.findById(requisition.clerkId).select('email fullName').lean();
  if (!clerk?.email) return;

  const ref = requisition._id || requisition.id;
  const reasonBlock =
    supervisorNote && String(supervisorNote).trim()
      ? `<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px;margin:18px 0;">
           <p style="margin:0;font-size:12px;color:#991b1b;font-weight:700;text-transform:uppercase;">Supervisor note</p>
           <p style="margin:8px 0 0;font-size:15px;color:#1e293b;white-space:pre-wrap;">${escapeHtml(String(supervisorNote).trim())}</p>
         </div>`
      : emailParagraph('<span style="color:#64748b;">No additional note was provided. Open the portal for details.</span>');

  const subject = `${mailSubjectPrefix()} Not approved — ${requisition.title}`;
  const base = clientBaseUrl();
  const name = clerk.fullName || 'there';

  const html = buildEmailDocument({
    preheader: subject,
    headline: 'Requisition not approved',
    accent: 'danger',
    bodyHtml: `${emailParagraph(`Hello ${escapeHtml(name)},`)}
      ${emailParagraph(
        `Your requisition <strong>${escapeHtml(requisition.title)}</strong> was not approved by a supervisor at <strong>${escapeHtml(hospitalName)}</strong>.`
      )}
      ${emailParagraph(`Reference: <strong>${escapeHtml(String(ref))}</strong>`)}
      ${reasonBlock}`,
    ctaLabel: 'View in portal',
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
  });

  const textReason =
    supervisorNote && String(supervisorNote).trim()
      ? ` Reason: ${String(supervisorNote).trim()}`
      : '';
  await sendMail({
    to: clerk.email,
    subject,
    html,
    text: `Requisition "${requisition.title}" was rejected.${textReason} ${base}/login`,
  });
}

/**
 * Clerk: supplier uploaded proforma
 */
export async function emailProformaSubmittedToClerk(
  requisition: WorkflowEmailRequisition,
  invoice: WorkflowEmailInvoice,
  hospitalName: string | null | undefined,
  supplierLabel: string | null | undefined
) {
  const clerk = await User.findById(requisition.clerkId).select('email fullName').lean();
  if (!clerk?.email) return;

  const ref = requisition._id || requisition.id;
  const subject = `${mailSubjectPrefix()} Proforma received — ${requisition.title}`;
  const base = clientBaseUrl();
  const name = clerk.fullName || 'there';
  const sup = escapeHtml(supplierLabel || invoice.supplierName || 'Supplier');
  const amt = `${invoice.currency || 'RWF'} ${Number(invoice.amount || 0).toLocaleString()}`;

  const card = emailDetailCard([
    ['Requisition', escapeHtml(requisition.title)],
    ['Request ID', escapeHtml(String(ref))],
    ['Proforma reference', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(amt)],
    ['Supplier', sup],
  ]);

  const html = buildEmailDocument({
    preheader: subject,
    headline: 'Supplier submitted proforma',
    accent: 'brand',
    bodyHtml: `${emailParagraph(`Hello ${escapeHtml(name)},`)}
      ${emailParagraph(
        `<strong>${sup}</strong> has uploaded a proforma for <strong>${escapeHtml(requisition.title)}</strong>. Finance will review next.`
      )}${card}`,
    ctaLabel: 'Open portal',
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
  });

  await sendMail({
    to: clerk.email,
    subject,
    html,
    text: `Proforma ${invoice.reference} for "${requisition.title}". ${base}/login`,
  });
}

/**
 * Supplier: confirmation that proforma was recorded
 * NOTE: Suppliers receive in-app notification only for this event.
 * Email is suppressed per workflow policy — only 3 emails go to suppliers:
 *   1. Requisition assigned (proforma requested)
 *   2. Proforma approved by finance
 *   3. Payment confirmed
 */
export async function emailProformaSubmittedConfirmationToSupplier(
  requisition: WorkflowEmailRequisition,
  invoice: WorkflowEmailInvoice,
  hospitalName: string | null | undefined,
  supplierUser?: WorkflowEmailSupplier | null
) {
  if (!(await workflowEmailsEnabled(supplierUser?._id || supplierUser?.id || requisition.supplierId))) return;
  const supplier = supplierUser || await User.findById(requisition.supplierId).select('email fullName').lean();
  if (!supplier?.email) return;

  const subject = `${mailSubjectPrefix()} Proforma submitted — ${invoice.reference}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Buyer', escapeHtml(hospitalName)],
    ['Requisition', escapeHtml(requisition.title)],
    ['Proforma reference', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(`${invoice.currency || 'RWF'} ${Number(invoice.amount || 0).toLocaleString()}`)],
  ]);

  const html = buildEmailDocument({
    preheader: subject,
    headline: 'Proforma submitted successfully',
    accent: 'success',
    bodyHtml: `${emailParagraph(`Hello ${escapeHtml(supplier.fullName || 'Partner')},`)}
      ${emailParagraph(
        `Your proforma <strong>${escapeHtml(invoice.reference)}</strong> has been submitted to <strong>${escapeHtml(hospitalName)}</strong> for review. The hospital clerk will confirm receipt before finance reviews it.`
      )}${card}`,
    ctaLabel: `Open ${MAIL_PRODUCT_NAME}`,
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${MAIL_PRODUCT_NAME} · supplier network`,
  });

  await sendMail({
    to: supplier.email,
    subject,
    html,
    text: `Your proforma ${invoice.reference} was submitted to ${hospitalName}. ${base}/login`,
  });
}

/**
 * Notify Accountants that a supplier has uploaded a proforma
 */
export async function emailProformaReceivedToAccountants(
  invoice: WorkflowEmailInvoice,
  companyName: string | null | undefined,
  requisitionTitle: string | null | undefined
) {
  const accountants = await User.find({
    companyId: invoice.companyId,
    role: 'accountant',
    isActive: true,
  })
    .select('email fullName')
    .lean();

  const subject = `${mailSubjectPrefix()} Finance review — ${invoice.reference}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Supplier', escapeHtml(invoice.supplierName || '—')],
    ['Requisition', escapeHtml(requisitionTitle)],
    ['Invoice reference', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(`${invoice.currency} ${invoice.amount.toLocaleString()}`)],
  ]);

  for (const a of accountants) {
    const html = buildEmailDocument({
      preheader: subject,
      headline: 'Proforma ready for finance',
      accent: 'neutral',
      bodyHtml: `${emailParagraph(`Hello ${escapeHtml(a.fullName)},`)}
        ${emailParagraph(
          `A proforma has been received from <strong>${escapeHtml(invoice.supplierName)}</strong> for <em>${escapeHtml(requisitionTitle)}</em>.`
        )}${card}`,
      ctaLabel: `Open ${MAIL_PRODUCT_NAME}`,
      ctaPath: '/login',
      secondaryCtaLabel: 'Reset password',
      secondaryCtaPath: '/forgot-password',
      footerLine: `${escapeHtml(companyName)} · ${MAIL_PRODUCT_NAME}`,
    });

    await sendMail({
      to: a.email,
      subject,
      html,
      text: `Proforma from ${invoice.supplierName} for ${requisitionTitle}. ${base}/login`,
    });
  }
}

/**
 * Email 3: Notify Supplier that proforma has been marked PAID or CREDIT PURCHASE
 * This is the final essential email - supplier can now upload delivery note and final invoice
 */
export async function emailPaymentConfirmedToSupplier(invoice: WorkflowEmailInvoice, hospitalName: string | null | undefined) {
  if (!(await workflowEmailsEnabled(invoice.supplierId))) return;
  const supplier = await User.findById(invoice.supplierId).select('email fullName').lean();
  if (!supplier) return;

  const isCreditPurchase = invoice.status === 'creditPurchase';
  const subject = isCreditPurchase
    ? `${mailSubjectPrefix()} Credit Purchase Approved — ${invoice.reference}`
    : `${mailSubjectPrefix()} Payment Confirmed — ${invoice.reference}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Invoice', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(`${invoice.currency} ${invoice.amount.toLocaleString()}`)],
    ['Buyer', escapeHtml(hospitalName)],
    ['Payment Type', isCreditPurchase ? 'Credit Purchase' : 'Paid'],
  ]);

  const bodyMessage = isCreditPurchase
    ? `<strong>${escapeHtml(hospitalName)}</strong> has approved a credit purchase for proforma <strong>${escapeHtml(invoice.reference)}</strong>. You may now proceed with fulfillment.`
    : `<strong>${escapeHtml(hospitalName)}</strong> has confirmed payment for proforma <strong>${escapeHtml(invoice.reference)}</strong>. You may now proceed with fulfillment.`;

  const html = buildEmailDocument({
    preheader: subject,
    headline: isCreditPurchase ? 'Credit Purchase Approved' : 'Payment Confirmed',
    accent: 'success',
    bodyHtml: `${emailParagraph(`Hello ${escapeHtml(supplier.fullName)},`)}
      ${emailParagraph(bodyMessage)}
      ${emailParagraph(`<strong>Next Steps:</strong>`)}
      <ul style="margin: 10px 0; padding-left: 20px; line-height: 1.7;">
        <li>Prepare and deliver the materials</li>
        <li>Upload the delivery note in the portal</li>
        <li>Upload the final invoice to close the order</li>
      </ul>
      ${card}`,
    ctaLabel: 'Upload Delivery Documents',
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${MAIL_PRODUCT_NAME} · supplier network`,
  });

  await sendMail({
    to: supplier.email,
    subject,
    html,
    text: `${isCreditPurchase ? 'Credit purchase approved' : 'Payment confirmed'} for ${invoice.reference} by ${hospitalName}. Upload delivery documents at ${base}/login`,
  });
}

export async function emailProformaDeclinedByClerk(
  requisition: WorkflowEmailRequisition,
  /** Only the reference is shown; without a proforma the requisition title is used. */
  invoice: Partial<Pick<WorkflowEmailInvoice, 'reference'>>,
  hospitalName: string | null | undefined,
  clerkNote: string | null | undefined
) {
  if (!(await workflowEmailsEnabled(requisition.supplierId))) return;
  const supplier = await User.findById(requisition.supplierId).select('email fullName').lean();
  if (!supplier?.email) return;

  const subject = `${mailSubjectPrefix()} Proforma not accepted — ${invoice.reference || requisition.title}`;
  const base = clientBaseUrl();

  const reasonBlock =
    clerkNote && String(clerkNote).trim()
      ? `<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:16px;margin:18px 0;">
           <p style="margin:0;font-size:12px;color:#991b1b;font-weight:700;text-transform:uppercase;">Hospital note</p>
           <p style="margin:8px 0 0;font-size:15px;color:#1e293b;white-space:pre-wrap;">${escapeHtml(String(clerkNote).trim())}</p>
         </div>`
      : emailParagraph('<span style="color:#64748b;">No additional note was provided.</span>');

  const html = buildEmailDocument({
    preheader: subject,
    headline: 'Proforma was not accepted',
    accent: 'danger',
    bodyHtml: `${emailParagraph(`Hello ${escapeHtml(supplier.fullName || 'Partner')},`)}
      ${emailParagraph(
        `The hospital clerk has not accepted your proforma for <strong>${escapeHtml(requisition.title)}</strong> at <strong>${escapeHtml(hospitalName)}</strong>. Please review the note below and follow up as needed.`
      )}${reasonBlock}`,
    ctaLabel: `Open ${MAIL_PRODUCT_NAME}`,
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${MAIL_PRODUCT_NAME} · supplier network`,
  });

  const textReason = clerkNote && String(clerkNote).trim() ? ` Note: ${String(clerkNote).trim()}` : '';
  await sendMail({
    to: supplier.email,
    subject,
    html,
    text: `Your proforma for ${requisition.title} was not accepted by ${hospitalName}.${textReason} ${base}/login`,
  });
}

/**
 * EMAIL 2 of 3 for suppliers: Finance approved proforma (awaiting payment).
 * Finance rejection is notification-only per supplier email policy.
 */
export async function emailFinanceProformaDecisionToSupplier({
  invoice,
  requisition,
  hospitalName,
  decision,
  financeNote,
}: FinanceDecisionEmailArgs) {
  // Per supplier email policy: only send email when approved. Rejection goes to notification center.
  if (decision !== 'approved') return;

  if (!(await workflowEmailsEnabled(invoice.supplierId))) return;
  const base = clientBaseUrl();
  const subject = `${mailSubjectPrefix()} Proforma Approved - Awaiting Payment — ${invoice.reference}`;

  const cardRows: [string, string][] = [
    ['Requisition', escapeHtml(requisition?.title || '—')],
    ['Proforma', escapeHtml(invoice.reference || '—')],
    ['Amount', escapeHtml(`${invoice.currency || 'RWF'} ${Number(invoice.amount || 0).toLocaleString()}`)],
  ];
  if (financeNote && String(financeNote).trim()) {
    cardRows.push(['Finance note', escapeHtml(String(financeNote).trim())]);
  }
  const card = emailDetailCard(cardRows);

  const supplier = await User.findById(invoice.supplierId).select('email fullName').lean();
  if (!supplier?.email) return;

  const supIntro = `<strong>${escapeHtml(hospitalName)}</strong> approved your proforma <strong>${escapeHtml(invoice.reference)}</strong>. You will receive a payment confirmation email once payment is processed. Then you can upload the delivery note and final invoice.`;

  const html = buildEmailDocument({
    preheader: subject,
    headline: 'Proforma approved — awaiting payment',
    accent: 'success',
    bodyHtml: `<p style="margin:0 0 16px;">Hello ${escapeHtml(supplier.fullName || 'there')},</p><p style="margin:0 0 16px;line-height:1.65;">${supIntro}</p>${card}`,
    ctaLabel: `Open ${MAIL_PRODUCT_NAME}`,
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
  });

  const plain = supIntro.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  await sendMail({
    to: supplier.email,
    subject,
    html,
    text: `${plain} ${base}/login`,
  });
}

/**
 * Notify Clerk that finance has approved or rejected the proforma
 */
export async function emailFinanceProformaDecisionToClerk({
  invoice,
  requisition,
  hospitalName,
  decision,
  financeNote,
}: FinanceDecisionEmailArgs) {
  const clerk = await User.findById(requisition.clerkId).select('email fullName').lean();
  if (!clerk?.email) return;

  const isApp = decision === 'approved';
  const subject = isApp
    ? `${mailSubjectPrefix()} Proforma Approved — ${invoice.reference}`
    : `${mailSubjectPrefix()} Proforma Rejected — ${invoice.reference}`;
  const base = clientBaseUrl();

  const cardRows: [string, string][] = [
    ['Requisition', escapeHtml(requisition.title)],
    ['Proforma', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(`${invoice.currency || 'RWF'} ${Number(invoice.amount || 0).toLocaleString()}`)],
  ];
  if (financeNote && String(financeNote).trim()) {
    cardRows.push(['Finance note', escapeHtml(String(financeNote).trim())]);
  }
  const card = emailDetailCard(cardRows);

  const clerkIntro = isApp
    ? `<strong>${escapeHtml(hospitalName)}</strong> approved proforma <strong>${escapeHtml(invoice.reference)}</strong> for <strong>${escapeHtml(requisition.title)}</strong>. Payment will be processed next.`
    : `<strong>${escapeHtml(hospitalName)}</strong> did not approve proforma <strong>${escapeHtml(invoice.reference)}</strong> for <strong>${escapeHtml(requisition.title)}</strong>. Please review the note and coordinate with the supplier.`;

  const html = buildEmailDocument({
    preheader: subject,
    headline: isApp ? 'Proforma approved' : 'Proforma rejected',
    accent: isApp ? 'success' : 'danger',
    bodyHtml: `<p style="margin:0 0 16px;">Hello ${escapeHtml(clerk.fullName || 'there')},</p><p style="margin:0 0 16px;line-height:1.65;">${clerkIntro}</p>${card}`,
    ctaLabel: 'Open portal',
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
  });

  const plain = clerkIntro.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  await sendMail({
    to: clerk.email,
    subject,
    html,
    text: `${plain} ${base}/login`,
  });
}

/**
 * Notify Accountants that clerk uploaded external proforma for external supplier workflow
 */
export async function emailExternalProformaUploadedToAccountants(
  requisition: WorkflowEmailRequisition,
  invoice: WorkflowEmailInvoice,
  hospitalName: string | null | undefined
) {
  const accountants = await User.find({
    companyId: requisition.companyId,
    role: 'accountant',
    isActive: true,
  })
    .select('email fullName')
    .lean();

  const subject = `${mailSubjectPrefix()} External Proforma Ready for Review — ${invoice.reference}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Requisition', escapeHtml(requisition.title)],
    ['Request ID', escapeHtml(String(requisition._id || requisition.id))],
    ['Proforma reference', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(`${invoice.currency || 'RWF'} ${Number(invoice.amount || 0).toLocaleString()}`)],
    ['Supplier', 'External Supplier'],
  ]);

  for (const a of accountants) {
    const html = buildEmailDocument({
      preheader: subject,
      headline: 'External proforma received',
      accent: 'brand',
      bodyHtml: `<p style="margin:0 0 16px;">Hello ${escapeHtml(a.fullName)},</p>
        <p style="margin:0 0 16px;line-height:1.65;">A clerk has uploaded an external proforma for <strong>${escapeHtml(requisition.title)}</strong>. Please review and approve or reject.</p>${card}`,
      ctaLabel: `Open ${MAIL_PRODUCT_NAME}`,
      ctaPath: '/login',
      secondaryCtaLabel: 'Reset password',
      secondaryCtaPath: '/forgot-password',
      footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
    });

    await sendMail({
      to: a.email,
      subject,
      html,
      text: `External proforma ${invoice.reference} for ${requisition.title}. ${base}/login`,
    });
  }
}

/**
 * Notify Accountants that clerk uploaded external final invoice for external supplier workflow
 */
export async function emailExternalFinalInvoiceUploadedToAccountants(
  requisition: WorkflowEmailRequisition,
  invoice: WorkflowEmailInvoice,
  hospitalName: string | null | undefined
) {
  const accountants = await User.find({
    companyId: requisition.companyId,
    role: 'accountant',
    isActive: true,
  })
    .select('email fullName')
    .lean();

  const subject = `${mailSubjectPrefix()} External Final Invoice Received — ${invoice.reference}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Requisition', escapeHtml(requisition.title)],
    ['Request ID', escapeHtml(String(requisition._id || requisition.id))],
    ['Final invoice reference', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(`${invoice.currency || 'RWF'} ${Number(invoice.amount || 0).toLocaleString()}`)],
    ['Supplier', 'External Supplier'],
  ]);

  for (const a of accountants) {
    const html = buildEmailDocument({
      preheader: subject,
      headline: 'External final invoice received',
      accent: 'brand',
      bodyHtml: `<p style="margin:0 0 16px;">Hello ${escapeHtml(a.fullName)},</p>
        <p style="margin:0 0 16px;line-height:1.65;">A clerk has uploaded an external final invoice for <strong>${escapeHtml(requisition.title)}</strong>. The delivery note should be uploaded next to complete the workflow.</p>${card}`,
      ctaLabel: `Open ${MAIL_PRODUCT_NAME}`,
      ctaPath: '/login',
      secondaryCtaLabel: 'Reset password',
      secondaryCtaPath: '/forgot-password',
      footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
    });

    await sendMail({
      to: a.email,
      subject,
      html,
      text: `External final invoice ${invoice.reference} for ${requisition.title}. ${base}/login`,
    });
  }
}

/**
 * Notify Clerk that external proforma was uploaded (confirmation)
 */
export async function emailExternalProformaUploadedToClerk(
  requisition: WorkflowEmailRequisition,
  invoice: WorkflowEmailInvoice,
  hospitalName: string | null | undefined
) {
  const clerk = await User.findById(requisition.clerkId).select('email fullName').lean();
  if (!clerk?.email) return;

  const subject = `${mailSubjectPrefix()} External Proforma Uploaded — ${invoice.reference}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Requisition', escapeHtml(requisition.title)],
    ['Proforma reference', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(`${invoice.currency || 'RWF'} ${Number(invoice.amount || 0).toLocaleString()}`)],
  ]);

  const html = buildEmailDocument({
    preheader: subject,
    headline: 'External proforma uploaded',
    accent: 'success',
    bodyHtml: `<p style="margin:0 0 16px;">Hello ${escapeHtml(clerk.fullName || 'there')},</p>
      <p style="margin:0 0 16px;line-height:1.65;">Your external proforma <strong>${escapeHtml(invoice.reference)}</strong> for <strong>${escapeHtml(requisition.title)}</strong> has been uploaded successfully. Finance will review it next.</p>${card}`,
    ctaLabel: 'Open portal',
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
  });

  await sendMail({
    to: clerk.email,
    subject,
    html,
    text: `External proforma ${invoice.reference} uploaded for ${requisition.title}. ${base}/login`,
  });
}

/**
 * Notify Clerk that external final invoice was uploaded (confirmation)
 */
export async function emailExternalFinalInvoiceUploadedToClerk(
  requisition: WorkflowEmailRequisition,
  invoice: WorkflowEmailInvoice,
  hospitalName: string | null | undefined
) {
  const clerk = await User.findById(requisition.clerkId).select('email fullName').lean();
  if (!clerk?.email) return;

  const subject = `${mailSubjectPrefix()} External Final Invoice Uploaded — ${invoice.reference}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Requisition', escapeHtml(requisition.title)],
    ['Final invoice reference', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(`${invoice.currency || 'RWF'} ${Number(invoice.amount || 0).toLocaleString()}`)],
  ]);

  const html = buildEmailDocument({
    preheader: subject,
    headline: 'External final invoice uploaded',
    accent: 'success',
    bodyHtml: `<p style="margin:0 0 16px;">Hello ${escapeHtml(clerk.fullName || 'there')},</p>
      <p style="margin:0 0 16px;line-height:1.65;">Your external final invoice <strong>${escapeHtml(invoice.reference)}</strong> for <strong>${escapeHtml(requisition.title)}</strong> has been uploaded successfully. Please upload the delivery note to complete the workflow.</p>${card}`,
    ctaLabel: 'Open portal',
    ctaPath: '/login',
    secondaryCtaLabel: 'Reset password',
    secondaryCtaPath: '/forgot-password',
    footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
  });

  await sendMail({
    to: clerk.email,
    subject,
    html,
    text: `External final invoice ${invoice.reference} uploaded for ${requisition.title}. ${base}/login`,
  });
}

/** @deprecated Use emailFinanceProformaDecisionToSupplier — clerk email removed per workflow policy. */
export async function emailFinanceProformaDecisionToParties(args: FinanceDecisionEmailArgs) {
  return emailFinanceProformaDecisionToSupplier(args);
}

/**
 * Notify all parties (Clerk, Supervisor, Accountants) that the workflow is closed and the final invoice is on file.
 */
export async function emailFinalInvoiceToParties({ invoice, requisition, hospitalName }: FinalInvoiceEmailArgs) {
  const accountants = await User.find({
    companyId: invoice.companyId,
    role: 'accountant',
    isActive: true,
  })
    .select('email fullName')
    .lean();

  const clerk = await User.findById(requisition.clerkId).select('email fullName').lean();
  const supervisors = await User.find({
    companyId: invoice.companyId,
    role: 'supervisor',
    isActive: true,
  })
    .select('email fullName')
    .lean();

  const subject = `${mailSubjectPrefix()} Requisition closed — ${invoice.reference}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Requisition', escapeHtml(requisition.title)],
    ['Reference', escapeHtml(invoice.reference)],
    ['Amount', escapeHtml(`${invoice.currency} ${invoice.amount.toLocaleString()}`)],
    ['Status', 'Completed'],
  ]);

  const recipients = [...accountants, ...supervisors];
  if (clerk) recipients.push(clerk);

  for (const r of recipients) {
    if (!r.email) continue;
    const html = buildEmailDocument({
      preheader: subject,
      headline: 'Procurement cycle completed',
      accent: 'success',
      bodyHtml: `${emailParagraph(`Hello ${escapeHtml(r.fullName)},`)}
        ${emailParagraph(
          `The supplier has uploaded the final invoice for <strong>${escapeHtml(requisition.title)}</strong>. The procurement cycle for <strong>${escapeHtml(invoice.reference)}</strong> is now closed and stock has been updated.`
        )}${card}`,
      ctaLabel: 'View details',
      ctaPath: '/login',
      secondaryCtaLabel: 'Reset password',
      secondaryCtaPath: '/forgot-password',
      footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
    });

    await sendMail({
      to: r.email,
      subject,
      html,
      text: `Workflow closed for ${requisition.title}. Final invoice ${invoice.reference} is on file. ${base}/login`,
    });
  }
}

/**
 * Notify supplier, supervisor, and accountants that an installment/partial payment was recorded.
 * Per supplier email policy: suppliers get in-app notification only for partial payments.
 * Accountants and supervisors receive the email.
 */
export async function emailInstallmentPaymentToParties({
  invoice,
  requisition,
  hospitalName,
  amountPaid,
  balanceRemaining,
}: InstallmentPaymentEmailArgs) {
  const accountants = await User.find({
    companyId: invoice.companyId,
    role: 'accountant',
    isActive: true,
  })
    .select('email fullName')
    .lean();

  const supervisors = await User.find({
    companyId: invoice.companyId,
    role: 'supervisor',
    isActive: true,
  })
    .select('email fullName')
    .lean();

  // Supplier gets in-app notification only — no email per policy
  const subject = `${mailSubjectPrefix()} Installment payment recorded — ${invoice.reference}`;
  const base = clientBaseUrl();

  const card = emailDetailCard([
    ['Requisition', escapeHtml(requisition?.title || '—')],
    ['Reference', escapeHtml(invoice.reference)],
    ['Amount Paid', escapeHtml(`${invoice.currency || 'RWF'} ${amountPaid.toLocaleString()}`)],
    ['Total Amount', escapeHtml(`${invoice.currency || 'RWF'} ${Number(invoice.amount || 0).toLocaleString()}`)],
    ['Total Cumulative Paid', escapeHtml(`${invoice.currency || 'RWF'} ${Number(invoice.amountPaid || 0).toLocaleString()}`)],
    ['Remaining Balance', escapeHtml(`${invoice.currency || 'RWF'} ${balanceRemaining.toLocaleString()}`)],
  ]);

  // Only email accountants and supervisors
  const recipients = [...accountants, ...supervisors];

  for (const r of recipients) {
    if (!r.email) continue;
    const html = buildEmailDocument({
      preheader: subject,
      headline: 'Installment Payment Recorded',
      accent: 'brand', // was 'info', which is not an accent and rendered as brand
      bodyHtml: `${emailParagraph(`Hello ${escapeHtml(r.fullName)},`)}
        ${emailParagraph(
          `An installment payment of <strong>${invoice.currency || 'RWF'} ${amountPaid.toLocaleString()}</strong> has been recorded for proforma <strong>${escapeHtml(invoice.reference)}</strong>. The remaining balance is <strong>${invoice.currency || 'RWF'} ${balanceRemaining.toLocaleString()}</strong>.`
        )}${card}`,
      ctaLabel: 'View details',
      ctaPath: '/login',
      secondaryCtaLabel: 'Reset password',
      secondaryCtaPath: '/forgot-password',
      footerLine: `${escapeHtml(hospitalName)} · ${MAIL_PRODUCT_NAME}`,
    });

    await sendMail({
      to: r.email,
      subject,
      html,
      text: `Installment payment of ${amountPaid} recorded for proforma ${invoice.reference}. Remaining balance: ${balanceRemaining}. ${base}/login`,
    });
  }
}
