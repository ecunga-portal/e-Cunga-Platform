import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import Requisition from '../models/Requisition.js';
import { allocateRequisitionId } from '../services/requisitionIds.service.js';
import Invoice from '../models/Invoice.js';
import User from '../models/User.js';
import { logActivity } from '../services/activityLog.service.js';
import { messageRole, messageUser, notifyRole, notifyUser } from '../services/notify.service.js';
import { compactNotifyScope, requisitionNotifyScope, requisitionScopeQuery } from '../services/orgScope.service.js';
import {
  emailNewRequisitionToSupervisors,
  emailRequisitionAssignedToSupplier,
  emailRequisitionApprovedToClerk,
  emailRequisitionRejectedToClerk,
  emailProformaDeclinedByClerk,
  emailExternalProformaUploadedToAccountants,
  emailExternalFinalInvoiceUploadedToAccountants,
  emailExternalProformaUploadedToClerk,
  emailExternalFinalInvoiceUploadedToClerk,
} from '../services/email/workflow.emails.js';
import { assignedSupplierMatches } from '../services/requisition.service.js';
import { sessionCompanyId } from '../utils/request.js';
import { hospitalDisplayName } from '../services/company.service.js';
import { errorMessage } from '../utils/errors.js';

/** A line item as sent in a request body (untyped input; only these fields are read). */
type LineInput = Record<string, unknown>;

function invoiceTypeLabel(type: unknown) {
  return String(type || 'proforma').trim();
}

export async function listRequisitions(req: Request, res: Response) {
  const filter = requisitionScopeQuery(req.user);
  const requisitions = await Requisition.find(filter).sort({ updatedAt: -1 }).limit(500).lean();
  res.json({ requisitions });
}

export async function createRequisition(req: Request, res: Response) {
  try {
    const b = req.body || {};
    const lines = Array.isArray(b.lines) ? b.lines : [];
    if (!lines.length) {
      return res.status(400).json({ error: 'At least one line item is required.' });
    }

    const actor = await User.findById(req.user.id).lean();
    const id = await allocateRequisitionId(sessionCompanyId(req), 'manu');
    const doc = await Requisition.create({
      _id: id,
      companyId: sessionCompanyId(req),
      title: String(b.title || '').trim() || 'Requisition',
      clerkId: req.user.id,
      clerkName: actor?.fullName || req.user.fullName || 'Clerk',
      location: String(b.location || req.user.location || actor?.location || 'Warehouse'),
      status: 'submitted',
      priority: ['low', 'normal', 'high', 'critical'].includes(b.priority) ? b.priority : 'normal',
      supervisorNote: '',
      requestingDepartment: String(
        b.requestingDepartment ||
          (req.user.sessionDepartmentId ? req.user.department : '') ||
          actor?.department ||
          req.user?.department ||
          actor?.team ||
          req.user?.team ||
          'Operation'
      ).trim(),
      deliveryNote: String(b.deliveryNote || '').trim(),
      clerkJustification: String(b.clerkJustification || '').trim(),
      lines: lines.map((line: LineInput) => ({
        description: String(line.description || '').trim() || 'Item',
        quantity: Math.max(0, Number(line.quantity) || 0),
        unit: String(line.unit || 'units'),
        estimatedCost: Math.max(0, Number(line.estimatedCost) || 0),
        dateValue: String(line.dateValue || '').trim(),
      })),
    });

    await logActivity(sessionCompanyId(req), req.user.id, 'stock.request.created', {
      meta: { requisitionId: doc._id, location: doc.location },
    });
    const reqScope = compactNotifyScope(requisitionNotifyScope(doc, req.user.sessionDepartmentId ? req.user : actor));
    await notifyRole(
      sessionCompanyId(req),
      'supervisor',
      'New requisition submitted',
      `${doc.clerkName} submitted ${doc.title}.`,
      'neutral',
      reqScope
    );
    await messageRole(
      sessionCompanyId(req),
      'supervisor',
      'Approval needed',
      `${doc.title} is waiting in the approval queue.`,
      doc.clerkName,
      reqScope
    );

    const orgName = await hospitalDisplayName(sessionCompanyId(req));
    emailNewRequisitionToSupervisors(doc, orgName).catch((err) => console.error('[requisition] email notify failed:', err));

    res.status(201).json({ requisition: doc });
  } catch (error) {
    console.error('[requisitions] Create error:', {
      message: errorMessage(error),
      stack: error instanceof Error ? error.stack : undefined,
      userId: req.user?.id,
      companyId: req.user?.companyId,
      body: req.body,
    });
    res.status(400).json({ 
      error: 'Unable to create requisition.',
      details: errorMessage(error)
    });
  }
}

export async function reviewRequisition(req: Request, res: Response) {
  try {
    const doc = await Requisition.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Requisition not found.' });
    if (doc.companyId !== sessionCompanyId(req)) return res.status(403).json({ error: 'Forbidden.' });
    if (doc.status !== 'submitted') {
      return res.status(400).json({ error: 'Only submitted requisitions can be reviewed.' });
    }

    const reviewer = await User.findById(req.user.id).lean();
    const reviewerName = String(reviewer?.fullName || req.user.fullName || '').trim();
    const reviewerRole = String(reviewer?.role || req.user.role || '').trim();

    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    const note = String(req.body?.note || '');

    /* The supervisor may change quantities or drop items before approving. Lines sent with
       quantity 0 are removed; leaving the field out keeps the clerk's lines as they are. */
    let linesEdited = false;
    if (decision === 'approved' && Array.isArray(req.body?.lines)) {
      const edited = (req.body.lines as LineInput[])
        .map((line) => ({
          description: String(line.description || '').trim(),
          quantity: Math.max(0, Number(line.quantity) || 0),
          unit: String(line.unit || 'units'),
          estimatedCost: Math.max(0, Number(line.estimatedCost) || 0),
          dateValue: String(line.dateValue || '').trim(),
        }))
        .filter((line) => line.description && line.quantity > 0);
      if (!edited.length) {
        return res.status(400).json({ error: 'Keep at least one item with a quantity above 0.' });
      }
      const before = JSON.stringify(doc.lines.map((l) => [l.description, l.quantity, l.unit, l.estimatedCost]));
      const after = JSON.stringify(edited.map((l) => [l.description, l.quantity, l.unit, l.estimatedCost]));
      if (before !== after) {
        doc.set('lines', edited);
        linesEdited = true;
      }
    }

    if (decision === 'approved') {
      const supplierId = String(req.body?.supplierId || '').trim();
      if (supplierId) {
        const supplier = await User.findById(supplierId).lean();
        if (!supplier) return res.status(404).json({ error: 'Selected supplier not found.' });

        doc.status = 'sentToSupplier';
        doc.supplierId = supplierId;
        doc.supplierName = supplier.companyName || supplier.fullName || '';
        doc.supervisorNote = note;
        doc.reviewedById = String(req.user.id);
        doc.reviewedByName = reviewerName;
        doc.reviewedByRole = reviewerRole;
        doc.reviewedAt = new Date();
        await doc.save();

        const orgName = await hospitalDisplayName(sessionCompanyId(req));
        const supplierLabel = doc.supplierName || supplier.fullName || 'Supplier';

        await logActivity(sessionCompanyId(req), req.user.id, 'stock.request.approved', { meta: { requisitionId: doc._id, linesEdited } });
        await notifyUser(
          doc.supplierId,
          'Proforma requested',
          `${doc.title} is ready for your proforma.`,
          'neutral',
          { skipEmail: true }
        );
        await messageRole(
          sessionCompanyId(req),
          'clerk',
          'Requisition approved',
          `${doc.title} moved to supplier processing (${supplierLabel}).`,
          'Supervisor',
          { ...compactNotifyScope(requisitionNotifyScope(doc, null)), skipEmail: true }
        );

        emailRequisitionAssignedToSupplier(doc, orgName).catch((err) => console.error('[requisition] supplier email failed:', err));
        emailRequisitionApprovedToClerk(doc, orgName, supplierLabel).catch((err) =>
          console.error('[requisition] clerk email failed:', err)
        );
      } else {
        doc.status = 'approvedExternal';
        doc.supplierId = '';
        doc.supplierName = '';
        doc.supervisorNote = note;
        doc.reviewedById = String(req.user.id);
        doc.reviewedByName = reviewerName;
        doc.reviewedByRole = reviewerRole;
        doc.reviewedAt = new Date();
        await doc.save();

        await logActivity(sessionCompanyId(req), req.user.id, 'stock.request.approved_external', { meta: { requisitionId: doc._id, linesEdited } });
        await notifyUser(
          doc.clerkId,
          'Requisition approved (External Supplier)',
          `Your requisition "${doc.title}" was approved without a portal supplier. Please upload the proforma manually.`,
          'neutral'
        );
        await messageRole(
          sessionCompanyId(req),
          'clerk',
          'Requisition approved (External Supplier)',
          `${doc.title} was approved. Please upload the proforma and supporting documents manually.`,
          'Supervisor',
          { ...compactNotifyScope(requisitionNotifyScope(doc, null)), skipEmail: true }
        );
      }
    } else {
      doc.status = 'rejected';
      doc.supervisorNote = note;
      doc.reviewedById = String(req.user.id);
      doc.reviewedByName = reviewerName;
      doc.reviewedByRole = reviewerRole;
      doc.reviewedAt = new Date();
      await doc.save();
      const orgName = await hospitalDisplayName(sessionCompanyId(req));
      const reasonText = note?.trim()
        ? `${doc.title} was rejected. Supervisor note: ${note.trim()}`
        : `${doc.title} was rejected by the supervisor.`;

      await logActivity(sessionCompanyId(req), req.user.id, 'stock.request.rejected', { meta: { requisitionId: doc._id } });
      await notifyUser(doc.clerkId, 'Requisition rejected', reasonText, 'bad', { skipEmail: true });
      await messageUser(
        doc.clerkId,
        'Requisition rejected',
        note?.trim() || 'No reason was provided. You can view the request and PDF in Request materials.',
        'Supervisor',
        { skipEmail: true }
      );
      emailRequisitionRejectedToClerk(doc, orgName, note).catch((err) =>
        console.error('[requisition] clerk rejection email failed:', err)
      );
    }

    res.json({ requisition: doc });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to review requisition.' });
  }
}

export async function submitSupplierProforma(req: Request, res: Response) {
  try {
    const doc = await Requisition.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Requisition not found.' });
    
    // Cross-company check for supplier
    const isOwner = doc.companyId === sessionCompanyId(req);
    const isAssignedSupplier = assignedSupplierMatches(doc, req.user);

    if (!isOwner && !isAssignedSupplier) {
      return res.status(403).json({ error: 'Access denied.' });
    }
    if (req.user.role === 'supplier' && doc.supplierId && !assignedSupplierMatches(doc, req.user)) {
      return res.status(403).json({ error: 'This requisition is not assigned to you.' });
    }
    if (doc.status !== 'sentToSupplier') {
      return res.status(400).json({ error: 'Requisition must be approved and sent to supplier first.' });
    }

    const b = req.body || {};
    const reference = String(b.reference || `PRO-${Date.now()}`);
    const amount = Math.max(0, Number(b.amount) || 0);
    const attachmentUrl = String(b.attachmentUrl || 'proforma-upload.pdf');
    const notes = String(b.notes || '');

    // Update supplied quantities
    if (Array.isArray(b.lines) && b.lines.length > 0) {
      b.lines.forEach((suppliedLine: LineInput, index: number) => {
        if (doc.lines[index]) {
          doc.lines[index].suppliedQuantity = Math.max(0, Number(suppliedLine.suppliedQuantity) || 0);
        }
      });
    }

    doc.status = 'proformaAwaitingClerk';
    await doc.save();

    /** Payee is the supervisor-assigned supplier; keep aligned for accountant payments and reporting. */
    const payeeId = String(doc.supplierId || req.user.id || '').trim() || String(req.user.id);
    const payee = await User.findById(payeeId).lean();
    const actor = await User.findById(req.user.id).lean();
    const supplierNameForInvoice =
      (doc.supplierName && String(doc.supplierName).trim()) ||
      payee?.companyName ||
      payee?.fullName ||
      actor?.companyName ||
      actor?.fullName ||
      '';

    let invoice = await Invoice.findOne({
      requisitionId: doc._id,
      type: 'proforma',
    });

    if (invoice) {
      invoice.reference = reference;
      invoice.amount = amount;
      invoice.attachmentUrl = attachmentUrl;
      invoice.status = 'proformaReceived';
      invoice.notes = notes;
      invoice.supplierId = payeeId;
      invoice.supplierName = supplierNameForInvoice;
      if (!invoice.paymentChannel) invoice.paymentChannel = 'other';
      await invoice.save();
    } else {
      const invId = `inv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      invoice = await Invoice.create({
        _id: invId,
        companyId: doc.companyId, // The hospital's companyId
        requisitionId: doc._id,
        stockRequestId: doc._id,
        supplierId: payeeId,
        supplierName: supplierNameForInvoice,
        createdBy: req.user.id,
        type: 'proforma',
        status: 'proformaReceived',
        reference,
        amount,
        currency: String(b.currency || 'RWF'),
        notes,
        attachmentUrl,
        paymentChannel: 'other',
      });
    }

    await logActivity(sessionCompanyId(req), req.user.id, 'invoice.proforma.received', {
      meta: { requisitionId: doc._id, reference, invoiceId: invoice._id },
    });
    const orgName = await hospitalDisplayName(doc.companyId);
    const supplierLabel = supplierNameForInvoice || 'Supplier';

    await notifyUser(
      doc.clerkId,
      'Proforma submitted',
      `${doc.title}: ${supplierLabel} uploaded proforma ${reference}. Please review and accept or decline before finance is notified.`,
      'neutral',
      { skipEmail: true }
    );
    await notifyUser(
      req.user.id,
      'Proforma submitted',
      `${reference} for ${doc.title} was received at ${orgName}. The clerk will confirm before finance reviews.`,
      'ok',
      { skipEmail: true }
    );
    await notifyRole(
      doc.companyId,
      'supervisor',
      'Supplier uploaded proforma',
      `${doc.title} — awaiting clerk confirmation for ${reference} before finance review.`,
      'neutral',
      compactNotifyScope(requisitionNotifyScope(doc, null))
    );
    
    // In-app notifications only — supplier/clerk/accountant emails removed per workflow policy.

    res.status(201).json({ requisition: doc, invoice });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to submit proforma.' });
  }
}

export async function reviewProformaAsClerk(req: Request, res: Response) {
  try {
    const doc = await Requisition.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Requisition not found.' });
    if (doc.companyId !== sessionCompanyId(req)) return res.status(403).json({ error: 'Forbidden.' });
    if (req.user.role === 'clerk' && doc.clerkId !== req.user.id) {
      return res.status(403).json({ error: 'This requisition is not assigned to you.' });
    }
    if (doc.status !== 'proformaAwaitingClerk') {
      return res.status(400).json({ error: 'No supplier proforma is awaiting clerk review.' });
    }

    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'accepted';
    const note = String(req.body?.note || '');

    const invoice = await Invoice.findOne({ requisitionId: doc._id, type: 'proforma' });

    if (decision === 'rejected') {
      doc.status = 'rejected';
      doc.supervisorNote = note || 'Clerk declined the supplier proforma.';
      await doc.save();
      if (invoice) {
        invoice.status = 'rejected';
        if (note) invoice.notes = note;
        await invoice.save();
      }
      await logActivity(sessionCompanyId(req), req.user.id, 'requisition.clerk_proforma.rejected', {
        meta: { requisitionId: doc._id, invoiceId: invoice?._id },
      });
      const orgName = await hospitalDisplayName(doc.companyId);
      if (doc.supplierId) {
        await notifyUser(
          doc.supplierId,
          'Proforma declined by hospital',
          `${doc.title}: the clerk declined the proforma.${note ? ` Note: ${note}` : ''}`,
          'bad',
          { skipEmail: true }
        );
        emailProformaDeclinedByClerk(doc, invoice || {}, orgName, note).catch((err) =>
          console.error('[requisition] supplier decline email failed:', err)
        );
      }
      return res.json({ requisition: doc, invoice });
    }

    doc.status = 'proformaReceived';
    await doc.save();

    await logActivity(sessionCompanyId(req), req.user.id, 'requisition.clerk_proforma.accepted', {
      meta: { requisitionId: doc._id, invoiceId: invoice?._id },
    });

    const acceptScope = compactNotifyScope(requisitionNotifyScope(doc, null));
    await notifyRole(
      doc.companyId,
      'accountant',
      'Proforma ready for finance',
      `${doc.title} was accepted by the clerk — you can review ${invoice?.reference || 'the proforma'}.`,
      'warn',
      acceptScope
    );
    await messageRole(
      doc.companyId,
      'accountant',
      'Clerk accepted supplier proforma',
      `${doc.title} is ready for finance approval.`,
      doc.clerkName || 'Clerk',
      acceptScope
    );
    await notifyRole(
      doc.companyId,
      'supervisor',
      'Clerk accepted proforma',
      `${doc.title} — finance can review ${invoice?.reference || 'the supplier proforma'}.`,
      'neutral',
      acceptScope
    );
    res.json({ requisition: doc, invoice });
  } catch (error) {
    console.error(error);
    res.status(400).json({ error: 'Unable to record clerk decision.' });
  }
}

/** Clerk submits an auto-draft or re-submits an edited requisition to the supervisor queue */
export async function submitDraft(req: Request, res: Response) {
  try {
    const doc = await Requisition.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Requisition not found.' });
    if (doc.companyId !== sessionCompanyId(req)) return res.status(403).json({ error: 'Forbidden.' });
    if (!['draft', 'submitted', 'rejected'].includes(doc.status)) {
      return res.status(400).json({ error: 'Only unapproved requisitions can be submitted.' });
    }

    doc.status = 'submitted';
    await doc.save();

    const actor = await User.findById(req.user.id).lean();
    const reqScope = compactNotifyScope(requisitionNotifyScope(doc, req.user.sessionDepartmentId ? req.user : actor));
    await notifyRole(sessionCompanyId(req), 'supervisor', 'New requisition submitted', `${doc.clerkName} submitted ${doc.title}.`, 'neutral', reqScope);
    await messageRole(sessionCompanyId(req), 'supervisor', 'Approval needed', `${doc.title} is waiting in the approval queue.`, doc.clerkName, reqScope);

    const orgName = await hospitalDisplayName(sessionCompanyId(req));
    emailNewRequisitionToSupervisors(doc, orgName).catch((err) => console.error('[requisition] email notify failed:', err));

    res.json({ requisition: doc });
  } catch (error) {
    console.error('[requisitions] Submit draft error:', error);
    res.status(400).json({ error: 'Unable to submit draft.' });
  }
}

/** Clerk updates lines/priority of an unapproved requisition before supervisor approval */
export async function updateDraft(req: Request, res: Response) {
  try {
    const doc = await Requisition.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Requisition not found.' });
    if (doc.companyId !== sessionCompanyId(req)) return res.status(403).json({ error: 'Forbidden.' });
    if (!['draft', 'submitted', 'rejected'].includes(doc.status)) {
      return res.status(400).json({ error: 'Only unapproved requisitions can be edited.' });
    }

    const b = req.body || {};
    if (Array.isArray(b.lines) && b.lines.length > 0) {
      doc.lines = b.lines.map((line: LineInput) => ({
        description: String(line.description || '').trim() || 'Item',
        quantity: Math.max(0, Number(line.quantity) || 0),
        unit: String(line.unit || 'units'),
        estimatedCost: Math.max(0, Number(line.estimatedCost) || 0),
        dateValue: String(line.dateValue || '').trim(),
      }));
    }
    if (b.priority && ['low', 'normal', 'high', 'critical'].includes(b.priority)) {
      doc.priority = b.priority;
    }
    if (b.status && ['draft', 'submitted'].includes(b.status)) {
      doc.status = b.status;
    } else if (doc.status === 'rejected') {
      doc.status = 'submitted';
    }
    if (typeof b.supervisorNote === 'string') doc.supervisorNote = b.supervisorNote.trim();
    if (typeof b.clerkJustification === 'string') doc.clerkJustification = b.clerkJustification.trim();
    if (typeof b.requestingDepartment === 'string') doc.requestingDepartment = b.requestingDepartment.trim();
    await doc.save();

    res.json({ requisition: doc });
  } catch (error) {
    console.error('[requisitions] Edit draft error:', error);
    res.status(400).json({ error: 'Unable to update draft.' });
  }
}

/** Clerk cancels/deletes an unapproved requisition */
export async function deleteDraft(req: Request, res: Response) {
  try {
    const doc = await Requisition.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Requisition not found.' });
    if (doc.companyId !== sessionCompanyId(req)) return res.status(403).json({ error: 'Forbidden.' });
    if (!['draft', 'submitted', 'rejected'].includes(doc.status)) {
      return res.status(400).json({ error: 'Only unapproved requisitions can be deleted.' });
    }

    await Requisition.deleteOne({ _id: doc._id });

    res.json({ ok: true });
  } catch (error) {
    console.error('[requisitions] Delete draft error:', error);
    res.status(400).json({ error: 'Unable to delete draft.' });
  }
}

/** Clerk uploads external proforma/supporting document */
export async function uploadExternalDocument(req: Request, res: Response) {
  try {
    const doc = await Requisition.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Requisition not found.' });
    if (doc.companyId !== sessionCompanyId(req)) return res.status(403).json({ error: 'Forbidden.' });
    const isExternalSupplier = !doc.supplierId || String(doc.supplierId).trim() === '';
    const b = req.body || {};
    const invoiceType = String(b.type || 'proforma').trim();

    const externalProformaStatuses = ['approvedExternal', 'approved'];
    const externalFinalInvoiceStatuses = [
      'proformaReceived',
      'proformaApproved',
      'paid',
      'partiallyPaid',
      'creditPurchase',
      'creditAndPaid',
    ];
    const allowedStatuses =
      invoiceType === 'final'
        ? externalFinalInvoiceStatuses
        : [...externalProformaStatuses, ...externalFinalInvoiceStatuses];

    console.log('[clerk-upload-external] Requisition:', doc._id, 'Status:', doc.status, 'SupplierId:', doc.supplierId, 'type:', invoiceType, 'isExternalSupplier:', isExternalSupplier);

    if (!isExternalSupplier || !allowedStatuses.includes(doc.status)) {
      return res.status(400).json({
        error: `Only external-supplier requisitions can use this upload. Current status: ${doc.status}, type: ${invoiceType}.`,
      });
    }
    const reference = String(b.reference || `EXT-${Date.now()}`).trim();
    const amount = Math.max(0, Number(b.amount) || 0);
    const attachmentUrl = String(b.attachmentUrl || '').trim();
    console.log('[clerk-upload-external] attachmentUrl:', attachmentUrl);
    if (!attachmentUrl) {
      return res.status(400).json({ error: 'Attachment URL is required.' });
    }
    const notes = String(b.notes || '').trim();
    const currency = String(b.currency || 'RWF').trim();
    const supplierName = String(b.supplierName || '').trim().slice(0, 160) || 'External Supplier';

    /* A quotation the clerk typed in (like a supplier does in the portal) says how much of each line is supplied. */
    if (invoiceType !== 'final' && Array.isArray(b.lines) && b.lines.length > 0) {
      b.lines.forEach((suppliedLine: LineInput, index: number) => {
        if (doc.lines[index]) {
          doc.lines[index].suppliedQuantity = Math.max(0, Number(suppliedLine.suppliedQuantity) || 0);
        }
      });
    }

    // External supplier invoices have no portal supplierId; match by requisition only.
    const existingInvoice = await Invoice.findOne({
      requisitionId: doc._id,
      supplierId: '',
    }).sort({ updatedAt: -1 });

    let invoice;

    if (invoiceType === 'final' && existingInvoice && existingInvoice.type === 'proforma') {
      // Update existing proforma invoice to final invoice
      existingInvoice.type = 'final';
      existingInvoice.status = 'finalInvoiceReceived';
      existingInvoice.finalInvoiceUrl = attachmentUrl;
      existingInvoice.reference = reference;
      existingInvoice.amount = amount;
      existingInvoice.currency = currency;
      existingInvoice.notes = notes;
      if (b.supplierName) existingInvoice.supplierName = supplierName;
      await existingInvoice.save();
      invoice = existingInvoice;

      // Update requisition status
      doc.status = 'finalInvoiceReceived';
      await doc.save();
    } else {
      // Create new invoice (for proforma or if no existing invoice)
      const invId = `inv_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      invoice = await Invoice.create({
        _id: invId,
        companyId: doc.companyId,
        requisitionId: doc._id,
        stockRequestId: doc._id,
        supplierId: '',
        supplierName,
        createdBy: req.user.id,
        type: invoiceType,
        status: invoiceType === 'final' ? 'finalInvoiceReceived' : 'proformaReceived',
        reference,
        amount,
        currency,
        notes,
        attachmentUrl,
        finalInvoiceUrl: invoiceType === 'final' ? attachmentUrl : '',
        paymentChannel: 'other',
      });

      // Update requisition status
      if (invoiceType === 'final') {
        doc.status = 'finalInvoiceReceived';
        await doc.save();
      } else {
        doc.status = 'proformaReceived';
        await doc.save();
      }
    }

    await logActivity(sessionCompanyId(req), req.user.id, invoiceType === 'final' ? 'invoice.final.received_external' : 'invoice.proforma.received_external', {
      meta: { requisitionId: doc._id, reference, invoiceId: invoice._id },
    });

    const acceptScope = compactNotifyScope(requisitionNotifyScope(doc, null));
    const orgName = await hospitalDisplayName(sessionCompanyId(req));

    if (invoiceType === 'final') {
      // Send email notifications for final invoice upload
      emailExternalFinalInvoiceUploadedToAccountants(doc, invoice, orgName).catch((err) =>
        console.error('[requisitions] external final invoice accountant email failed:', err)
      );
      emailExternalFinalInvoiceUploadedToClerk(doc, invoice, orgName).catch((err) =>
        console.error('[requisitions] external final invoice clerk email failed:', err)
      );

      await notifyRole(
        doc.companyId,
        'accountant',
        'Final invoice received (External)',
        `${doc.title} — clerk uploaded final invoice ${reference} for external supplier. Waiting for delivery note.`,
        'ok',
        acceptScope
      );
    } else {
      // Send email notifications for proforma upload
      emailExternalProformaUploadedToAccountants(doc, invoice, orgName).catch((err) =>
        console.error('[requisitions] external proforma accountant email failed:', err)
      );
      emailExternalProformaUploadedToClerk(doc, invoice, orgName).catch((err) =>
        console.error('[requisitions] external proforma clerk email failed:', err)
      );

      await notifyRole(
        doc.companyId,
        'accountant',
        'Proforma ready for finance (External)',
        `${doc.title} — clerk uploaded proforma ${reference} for external supplier.`,
        'warn',
        acceptScope
      );
      await messageRole(
        doc.companyId,
        'accountant',
        'Clerk uploaded external proforma',
        `${doc.title} is ready for finance approval.`,
        doc.clerkName || 'Clerk',
        acceptScope
      );
    }
    await notifyRole(
      doc.companyId,
      'supervisor',
      `Clerk uploaded external ${invoiceType}`,
      `${doc.title} — ${invoiceType === 'final' ? 'final invoice' : 'proforma'} ${reference} uploaded.`,
      'neutral',
      acceptScope
    );

    res.json({ requisition: doc, invoice });
  } catch (error) {
    console.error('[requisitions] Clerk upload external document error:', {
      message: errorMessage(error),
      stack: error instanceof Error ? error.stack : undefined,
      requisitionId: req.params.id,
      body: req.body,
    });
    res.status(400).json({
      error: invoiceTypeLabel(req.body?.type) === 'final'
        ? 'Unable to upload external final invoice.'
        : 'Unable to upload external proforma.',
      details: errorMessage(error),
    });
  }
}
