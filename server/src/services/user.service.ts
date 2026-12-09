/** User serializers for workspace/team APIs. */

export function safeMember(u, opts = {}) {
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
