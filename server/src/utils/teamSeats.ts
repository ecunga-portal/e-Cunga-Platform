/** Roles that consume a buyer workspace seat (suppliers are excluded). */
export const TEAM_SEAT_ROLES: readonly string[] = ['clerk', 'accountant', 'supervisor'];

export function isTeamSeatRole(role: string | null | undefined) {
  return TEAM_SEAT_ROLES.includes(String(role || '').toLowerCase());
}
