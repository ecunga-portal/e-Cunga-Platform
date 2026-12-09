import mongoose, { type InferSchemaType } from 'mongoose';

export const COMPANY_PLANS = ['essential', 'professional', 'enterprise', 'custom'] as const;
export type CompanyPlan = (typeof COMPANY_PLANS)[number];

const companySchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, default: '' },
    industry: { type: String, default: '' },
    language: { type: String, default: 'EN' },
    currency: { type: String, default: 'RWF' },
    usersLimit: { type: Number, default: 3 },
    skuLimit: { type: Number, default: 200 },
    plan: { type: String, enum: COMPANY_PLANS, default: 'essential' },
    /** New self-serve signups stay pending until a platform-tenant supervisor approves. */
    registrationStatus: {
      type: String,
      enum: ['pending', 'active', 'rejected'],
      default: 'active',
    },
    /** Supervisors in this company can approve pending company registrations (e-Cunga Portal operations workspace). */
    isPlatformTenant: { type: Boolean, default: false },
    /** Indicates if this is a supplier company (independent registration) */
    isSupplierCompany: { type: Boolean, default: false },
    /** Physical location of the company */
    location: { type: String, default: '' },
    legalName: { type: String, default: '' },
    taxId: { type: String, default: '' },
    address: { type: String, default: '' },
    lowStockThreshold: { type: Number, default: 15 },
    anomalyDetection: { type: Boolean, default: true },
    auditRetention: { type: String, default: '1 Year' },
    sessionTimeout: { type: String, default: '30 Minutes' },
    /** URL to company branding logo */
    logoUrl: { type: String, default: '' },
    /** Buyer org: supplier company _ids connected via Marketplace (supervisor “Connect”). */
    linkedSupplierCompanyIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

export type CompanyRecord = InferSchemaType<typeof companySchema>;

export default mongoose.model('Company', companySchema);
