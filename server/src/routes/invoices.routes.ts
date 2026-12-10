import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import * as invoicesController from '../controllers/invoices.controller.js';

/** /api/invoices — proformas, final invoices, payments and delivery notes. */
const router = Router();

router.use(requireAuth);

router.get('/', invoicesController.listInvoices);
router.post('/', requireRoles('accountant', 'admin'), invoicesController.createInvoice);
router.patch('/:id', invoicesController.updateInvoice);
router.post('/:id/accountant-review', requireRoles('accountant', 'admin'), invoicesController.reviewInvoiceAsAccountant);
router.post('/:id/mark-paid', requireRoles('accountant', 'admin'), invoicesController.markInvoicePaid);
router.post('/:id/partial-payment', requireRoles('accountant', 'admin'), invoicesController.recordPartialPayment);
router.post('/:id/mark-credit-purchase', requireRoles('accountant', 'admin'), invoicesController.markCreditPurchase);
router.post('/:id/delivery-note', requireRoles('clerk', 'admin', 'supplier'), invoicesController.submitDeliveryNote);
router.post('/:id/receipt', requireRoles('supplier', 'admin'), invoicesController.sendSupplierReceipt);
router.post('/:id/final-invoice', requireRoles('supplier', 'admin', 'clerk'), invoicesController.submitFinalInvoice);
router.patch('/:id/attach-payment-proof', requireRoles('accountant', 'admin'), invoicesController.attachPaymentProof);

export default router;
