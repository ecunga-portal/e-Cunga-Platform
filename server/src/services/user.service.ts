/** User serializers for workspace/team APIs. */

import type { UserRecord } from '../models/User.js';

export function safeMember(u: UserRecord, opts: { companyName?: string | null } = {}) {
  return {
    id: u._id,
    incrementalId: u.incrementalId ?? null,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    team: u.team,
    jobTitle: u.jobTitle,
    location: u.location,
    department: u.department || '',
    phone: u.phone,
    companyId: u.companyId,
    companyName: opts.companyName ?? u.companyName ?? '',
    permissions: Array.isArray(u.permissions) ? u.permissions : [],
  };
}
