/**
 * Shapes returned by GET /api/portal/state. They mirror the mappers in
 * server/src/services/portalState.service.ts; keep the two in sync.
 * Dates arrive as ISO strings ('' when unset).
 */

import type { Role } from '../constants/rbac.ts';

export type CompanyPlan = 'essential' | 'professional' | 'enterprise' | 'custom';

export type RequisitionStatus =
  | 'draft'
  | 'submitted'
  | 'approvedExternal'
  | 'sentToSupplier'
  | 'proformaAwaitingClerk'
  | 'proformaReceived'
  | 'proformaApproved'
  | 'finalInvoiceReceived'
  | 'rejected'
  | 'cancelled'
  | 'paid'
  | 'partiallyPaid'
  | 'creditPurchase'
  | 'creditAndPaid'
  | 'deliveryNoteAttached'
  | 'closed';

export type RequisitionPriority = 'low' | 'normal' | 'high' | 'critical';

export type InvoiceStatus =
  | 'draft'
  | 'sent'
  | 'proformaReceived'
  | 'proformaApproved'
  | 'finalInvoiceReceived'
  | 'rejected'
  | 'paid'
  | 'partiallyPaid'
  | 'creditPurchase'
  | 'creditAndPaid'
  | 'deliveryNoteAttached'
  | 'closed';

export type NotificationSeverity = 'ok' | 'warn' | 'bad' | 'neutral';

export interface PortalCompany {
  id: string;
  name: string;
  type: string;
  industry: string;
  language: string;
  currency: string;
  usersLimit: number;
  skuLimit: number;
  plan: CompanyPlan;
  isPlatformTenant: boolean;
  legalName: string;
  taxId: string;
  address: string;
  lowStockThreshold: number;
  anomalyDetection: boolean;
  auditRetention: string;
  sessionTimeout: string;
  logoUrl: string;
  linkedSupplierCompanyIds: string[];
  permissions: string[];
}

export interface PortalUser {
  id: string;
  incrementalId: number | null;
  companyId: string;
  companyName: string;
  fullName: string;
  email: string;
  role: Role;
  isActive: boolean;
  team: string;
  location: string;
  department: string;
  jobTitle: string;
  phone: string;
  permissions: string[];
  createdAt: string;
}

export interface StockItem {
  id: string;
  companyId: string;
  name: string;
  sku: string;
  category: string;
  subcategory: string;
  unit: string;
  quantity: number;
  minThreshold: number;
  maxThreshold: number;
  expiryDate: string;
  batchNumber: string;
  location: string;
  department: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Consumption {
  id: string;
  companyId: string;
  itemId: string;
  itemName: string;
  quantity: number;
  unit: string;
  clerkId: string;
  purpose: string;
  consumptionKind: 'usage' | 'bill' | 'general';
  relatedRequisitionId: string;
  location: string;
  department: string;
  createdAt: string;
}

export interface RequisitionLine {
  description: string;
  quantity: number;
  unit: string;
  estimatedCost: number;
  dateValue: string;
}

export interface Requisition {
  id: string;
  companyId: string;
  title: string;
  clerkId: string;
  clerkName: string;
  location: string;
  status: RequisitionStatus;
  priority: RequisitionPriority;
  requestedAt: string;
  updatedAt: string;
  clerkJustification: string;
  requestingDepartment: string;
  deliveryNote: string;
  supervisorNote: string;
  supplierId: string;
  supplierName: string;
  reviewedById: string;
  reviewedByName: string;
  reviewedByRole: string;
  reviewedAt: string;
  lines: RequisitionLine[];
  buyerCompanyName: string;
  buyerLogoUrl: string;
}

export interface InvoiceInstallment {
  /** Server id of this part payment; empty on very old records. */
  id?: string;
  amount: number;
  paid: boolean;
  paidAt: string;
  paymentProofUrl: string;
  dueDate: string;
}

export interface Invoice {
  id: string;
  companyId: string;
  requisitionId: string;
  reference: string;
  invoiceNumber: string;
  type: 'proforma' | 'final';
  status: InvoiceStatus;
  amount: number;
  amountPaid: number;
  balanceDue: number;
  currency: string;
  supplierId: string;
  supplierName: string;
  attachmentUrl: string;
  deliveryNoteUrl: string;
  finalInvoiceUrl: string;
  paymentProofUrl: string;
  receiptUrl: string;
  receiptSentAt: string;
  paymentChannel: string;
  dueDate: string;
  paymentDeadline: string;
  createdAt: string;
  updatedAt: string;
  paidAt: string;
  notes: string;
  installments: InvoiceInstallment[];
}

export interface SupplierCatalogItem {
  id: string;
  companyId: string;
  supplierId: string;
  name: string;
  sku: string;
  category: string;
  price: number;
  quantity: number;
  minThreshold: number;
  maxThreshold: number;
  unit: string;
  description: string;
  storageLocation: string;
  batchNumber?: string;
  expiryDate?: string;
  listed: boolean;
}

export interface PortalMessage {
  id: string;
  role: string;
  title: string;
  body: string;
  from: string;
  isRead: boolean;
  createdAt: string;
  companyId: string;
  userId: string;
  scopeDepartment: string;
  scopeLocation: string;
}

export interface PortalNotification {
  id: string;
  role: string;
  severity: NotificationSeverity;
  title: string;
  body: string;
  createdAt: string;
  companyId: string;
  userId: string;
  isRead: boolean;
  scopeDepartment: string;
  scopeLocation: string;
}

export interface StockEditRequest {
  id: string;
  companyId: string;
  stockItemId: string;
  stockItemName: string;
  requestedBy: string;
  requestedByName: string;
  changedFields: Record<string, unknown>;
  previousValues: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected';
  reviewedById: string;
  reviewerNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityEntry {
  id: string;
  action: string;
  actorId: string;
  actorName: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

/** Master catalogue row (GET /master-stock, /master-stock/trending): a raw document, keyed by `_id`. */
export interface MasterStockItem {
  _id: string;
  name: string;
  category: string;
  unit: string;
  sector: string;
  description: string;
  suggestedMin: number;
  suggestedMax: number;
}

export interface BuyerSupervisor {
  id: string;
  fullName: string;
  email: string;
  team: string;
  location: string;
  phone: string;
  jobTitle: string;
}

export interface BuyerSupervisorGroup {
  buyerCompanyId: string;
  buyerCompanyName: string;
  buyerLogoUrl: string;
  buyerIndustry: string;
  supervisors: BuyerSupervisor[];
}

/** The whole workspace snapshot held by PortalStateContext. */
export interface PortalState {
  version: number;
  companies: PortalCompany[];
  selectedCompanyId: string;
  /** Placeholder `{ name, usersLimit }` until the first load completes. */
  company: PortalCompany | Pick<PortalCompany, 'name' | 'usersLimit'>;
  buyerConnectionsCount: number;
  buyerSupervisorDirectory: BuyerSupervisorGroup[];
  marketplaceAvailableCount: number;
  users: PortalUser[];
  stockItems: StockItem[];
  supplierCatalog: SupplierCatalogItem[];
  consumptions: Consumption[];
  requisitions: Requisition[];
  invoices: Invoice[];
  messages: PortalMessage[];
  notifications: PortalNotification[];
  stockEditRequests?: StockEditRequest[];
  activity: ActivityEntry[];
  masterStock: MasterStockItem[];
  /** The company's departments (staff roles only). People, stock and requests refer to them by name. */
  departments?: Department[];
}

export interface Department {
  id: string;
  name: string;
  description: string;
  location: string;
  headUserId: string;
  createdAt: string;
}
