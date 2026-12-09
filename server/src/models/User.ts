import mongoose, { type InferSchemaType } from 'mongoose';

export const USER_ROLES = ['admin', 'clerk', 'supervisor', 'accountant', 'supplier'] as const;
export type UserRole = (typeof USER_ROLES)[number];

const userSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    /** Monotonic display / business key (global sequence). Distinct from `_id`. */
    incrementalId: { type: Number, index: true, unique: true, sparse: true },
    companyId: { type: String, required: true, index: true },
    companyName: { type: String, required: true },
    fullName: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      required: true,
      enum: USER_ROLES,
    },
    industry: { type: String, default: '' },
    team: { type: String, default: '' },
    location: { type: String, default: '' },
    department: { type: String, default: '' },
    phone: { type: String, default: '' },
    jobTitle: { type: String, default: '' },
    timeZone: { type: String, default: 'Africa/Kigali' },
    notifyEmailDigest: { type: Boolean, default: true },
    notifySecurityAlerts: { type: Boolean, default: true },
    notifyProductUpdates: { type: Boolean, default: false },
    /** Order / proforma / payment emails (essential for suppliers). */
    notifyWorkflowEmails: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
    logoUrl: { type: String, default: '' },
    /** Clerk/accountant/supplier must complete OTP activation before signing in (when invited without a manual password). */
    invitePending: { type: Boolean, default: false },
    /** Granular access permissions restricted by role and company subscription plan. */
    permissions: { type: [String], default: [] },
  },
  { timestamps: true }
);

export type UserRecord = InferSchemaType<typeof userSchema>;

export default mongoose.model('User', userSchema);
