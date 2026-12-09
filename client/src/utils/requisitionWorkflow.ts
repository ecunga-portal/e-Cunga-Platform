import type { RequisitionStatus } from '../types/portal.ts';

/** Requisitions still waiting on the supervisor (clerk submitted, not yet routed). */
export const REQUISITION_PENDING_SUPERVISOR = 'submitted';

/** Includes legacy `approved`, which predates the current status set. */
type WorkflowStatus = RequisitionStatus | 'approved';

/**
 * Statuses after supervisor approval — assigned to supplier and through fulfillment.
 * Excludes `submitted` (pre-approval) and `rejected`.
 */
export const REQUISITION_AFTER_SUPERVISOR_APPROVAL: readonly WorkflowStatus[] = [
  'approved',
  'approvedExternal',
  'sentToSupplier',
  'proformaAwaitingClerk',
  'proformaReceived',
  'proformaApproved',
  'finalInvoiceReceived',
  'paid',
  'partiallyPaid',
  'creditPurchase',
  'creditAndPaid',
  'deliveryNoteAttached',
  'closed',
];

export function isAwaitingSupervisorApproval(status: unknown): boolean {
  return status === REQUISITION_PENDING_SUPERVISOR;
}

export function isSentToSupplierWorkflow(status: unknown): boolean {
  return REQUISITION_AFTER_SUPERVISOR_APPROVAL.some((s) => s === status);
}

export function isRejectedRequisition(status: unknown): boolean {
  return status === 'rejected';
}
