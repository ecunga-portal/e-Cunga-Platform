import type { Role } from '../constants/rbac.ts';

/**
 * The signed-in user as returned by /auth/me, /auth/login and /auth/register.
 * Mirrors `publicUserProfile` in server/src/services/auth.service.ts.
 */
export interface SessionUser {
  id: string;
  _id: string;
  fullName: string;
  email: string;
  role: Role;
  companyId: string;
  companyName: string;
  industry: string;
  team: string;
  department: string;
  location: string;
  phone: string;
  jobTitle: string;
  timeZone: string;
  notifyEmailDigest: boolean;
  notifySecurityAlerts: boolean;
  notifyProductUpdates: boolean;
  notifyWorkflowEmails: boolean;
  isActive: boolean;
  logoUrl: string;
  createdAt: string;
  updatedAt: string;
  permissions: string[];
  canApproveRegistrations: boolean;
}
