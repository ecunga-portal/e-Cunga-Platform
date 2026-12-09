/** Subscription permission keys — keep in sync with admin UI and workspace routes. */

import { COMPANY_PLANS, type CompanyPlan } from '../models/Company.js';

export const PERMISSIONS = [
  'inventory:read',
  'inventory:write',
  'requisitions:manual',
  'requisitions:auto',
  'reports:weekly',
  'suppliers:all',
  'support:dedicated',
  'features:custom',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** Plan and role values come from the DB and requests as plain strings. */
type PlanInput = string | null | undefined;

function isPlan(value: string): value is CompanyPlan {
  return (COMPANY_PLANS as readonly string[]).includes(value);
}

function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && (PERMISSIONS as readonly string[]).includes(value);
}

/** Maximum staff seats per subscription plan. null = unlimited. */
export const PLAN_SEAT_LIMITS: Record<CompanyPlan, number | null> = {
  essential:    10,
  professional: 15,
  enterprise:   null,
  custom:       null,
};

/**
 * Returns the numeric seat limit for a plan, or null for unlimited.
 * Mirrors client/src/utils/teamSeats.js — keep in sync.
 */
export function planSeatLimit(plan: PlanInput) {
  const key = String(plan || 'essential').toLowerCase();
  return isPlan(key) ? PLAN_SEAT_LIMITS[key] : 10;
}

export function getPlanAllowedPermissions(plan: PlanInput): Permission[] {
  const normPlan = String(plan || 'essential').toLowerCase();
  if (normPlan === 'essential') {
    return [
      'inventory:read',
      'inventory:write',
      'requisitions:manual',
      'requisitions:auto',
      'suppliers:all',
    ];
  }
  if (normPlan === 'professional') {
    return [
      'inventory:read',
      'inventory:write',
      'requisitions:manual',
      'requisitions:auto',
      'reports:weekly',
      'suppliers:all',
    ];
  }
  // enterprise / custom — full access
  return [...PERMISSIONS];
}

export function getDefaultPermissions(role: string | null | undefined, plan: PlanInput): Permission[] {
  const allowed = getPlanAllowedPermissions(plan);
  const normRole = String(role || 'clerk').toLowerCase();

  let desired: Permission[];
  if (normRole === 'admin' || normRole === 'supervisor') {
    desired = allowed;
  } else if (normRole === 'clerk') {
    desired = ['inventory:read', 'inventory:write', 'requisitions:manual', 'requisitions:auto', 'features:custom'];
  } else if (normRole === 'accountant') {
    desired = ['inventory:read', 'requisitions:manual', 'reports:weekly', 'features:custom', 'suppliers:all'];
  } else {
    desired = ['inventory:read', 'requisitions:manual'];
  }

  return desired.filter((p) => allowed.includes(p));
}

/**
 * Effective permissions for auth/API checks.
 * Uses stored user.permissions when present; otherwise plan defaults for the role.
 */
export function resolveEffectivePermissions(
  user: { role?: string | null; permissions?: readonly unknown[] | null } | null | undefined,
  companyPlan: PlanInput = 'essential'
): Permission[] {
  const role = String(user?.role || '').toLowerCase();
  const stored = Array.isArray(user?.permissions) ? user.permissions.filter(Boolean) : [];
  const plan = String(companyPlan || 'essential').toLowerCase();
  const allowed = getPlanAllowedPermissions(plan);
  const defaults = getDefaultPermissions(role, plan);
  const storedAllowed = stored.filter((p): p is Permission => isPermission(p) && allowed.includes(p));

  if (['supervisor', 'admin'].includes(role)) {
    return [...new Set([...defaults, ...storedAllowed])];
  }

  if (stored.length > 0) {
    return storedAllowed;
  }

  return defaults;
}
