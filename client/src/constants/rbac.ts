import type { SessionUser } from '../types/user.ts';

/** URL segment per role — must match server `User.role` values. */
export const ROLES = ['clerk', 'supervisor', 'accountant', 'admin', 'supplier'] as const;

export type Role = (typeof ROLES)[number];

export interface NavItem {
  segment: string;
  label: string;
  /** A group: the item only opens and closes; its children are the pages. */
  children?: NavItem[];
}

/** Every page in a nav list, with groups replaced by their children. */
export function flattenNav(items: NavItem[]): NavItem[] {
  return items.flatMap((item) => (item.children?.length ? item.children : [item]));
}

export const ROLE_LABELS: Record<Role, string> = {
  clerk: 'Inventory clerk',
  supervisor: 'Supervisor',
  accountant: 'Accountant',
  admin: 'Admin',
  supplier: 'Supplier',
};

/** Sidebar navigation aligned with design board (per role). */
export const NAV_BY_ROLE: Record<Role, NavItem[]> = {
  clerk: [
    { segment: 'dashboard', label: 'Dashboard' },
    { segment: 'inventory', label: 'Inventory list' },
    { segment: 'expiry', label: 'Expiry tracking' },
    { segment: 'materials', label: 'Request materials' },
    { segment: 'reports', label: 'Reports' },
    { segment: 'usage', label: 'Record usage' },
    { segment: 'documents', label: 'Full Inventory Movement' },
    { segment: 'settings', label: 'Settings' },
  ],
  supervisor: [
    { segment: 'dashboard', label: 'Dashboard' },
    { segment: 'approvals', label: 'Approvals' },
    { segment: 'purchases', label: 'Purchases' },
    { segment: 'inventory', label: 'Inventory' },
    { segment: 'suppliers', label: 'Suppliers' },
    {
      segment: 'team',
      label: 'Team',
      children: [
        { segment: 'departments', label: 'Departments' },
        { segment: 'staff', label: 'Staff' },
      ],
    },
    { segment: 'reports', label: 'Reports' },
    { segment: 'settings', label: 'Settings' },
  ],
  accountant: [
    { segment: 'dashboard', label: 'Dashboard' },
    { segment: 'approvals', label: 'Approvals' },
    { segment: 'payments', label: 'Payments' },
    { segment: 'suppliers', label: 'Suppliers' },
    { segment: 'reports', label: 'Reports' },
    { segment: 'settings', label: 'Settings' },
  ],
  admin: [
    { segment: 'dashboard', label: 'Dashboard' },
    { segment: 'users', label: 'User management' },
    { segment: 'permissions', label: 'Permissions' },
    { segment: 'contact-inquiries', label: 'Contact Inquiries' },
    { segment: 'newsletter-subscriptions', label: 'Newsletter Subscribers' },
    { segment: 'news-campaigns', label: 'News Campaigns' },
    { segment: 'trusted-partners', label: 'Trusted Partners' },
    { segment: 'rbac', label: 'Roles & access' },
    { segment: 'profile', label: 'My profile' },
    { segment: 'settings', label: 'Company settings' },
    { segment: 'reports', label: 'Reports' },
    { segment: 'activity', label: 'Notifications center' },
    { segment: 'help', label: 'Help center' },
  ],
  supplier: [
    { segment: 'dashboard', label: 'Dashboard' },
    { segment: 'orders', label: 'Orders' },
    { segment: 'inventory', label: 'Products & stock' },
    { segment: 'reports', label: 'Reports' },
    { segment: 'settings', label: 'Settings' },
  ],
};

const EXTRA_SEGMENTS_BY_ROLE: Record<Role, string[]> = {
  /**
   * Not shown in the left nav (messages/notifications use the top bar); routes stay valid.
   */
  clerk: ['messages', 'profile', 'account-settings', 'notifications'],
  /** Messages and notifications live in the top bar; profile and password are tabs of Settings. */
  supervisor: ['messages', 'notifications'],
  /** Messages and notifications live in the top bar; profile and password are tabs of Settings. */
  accountant: ['messages', 'notifications'],
  admin: ['messages', 'profile', 'account-settings', 'notifications'],
  /** Top-bar bell only; everything else lives in the five main supplier pages. */
  supplier: ['notifications'],
};

/**
 * Retired URLs that should land on their replacement page (bookmarks, older emails).
 * Checked before segment validation so old links never bounce to the dashboard.
 */
const LEGACY_SEGMENT_REDIRECTS: Partial<Record<Role, Record<string, string>>> = {
  supervisor: {
    team: 'staff',
    clerks: 'staff',
    accountants: 'staff',
    accountant: 'staff',
    supplier: 'suppliers',
    'supplier-directory': 'suppliers?tab=find',
    visibility: 'inventory',
    invoices: 'purchases',
    preferences: 'settings?tab=account',
    profile: 'settings?tab=account',
    'account-settings': 'settings?tab=security',
  },
  accountant: {
    invoices: 'payments?tab=all',
    'supplier-directory': 'suppliers',
    profile: 'settings',
    preferences: 'settings',
    'account-settings': 'settings?tab=security',
  },
  supplier: {
    inbox: 'orders',
    'approved-proforma': 'orders',
    'rejected-proforma': 'orders',
    documents: 'orders',
    delivery: 'orders',
    payments: 'reports',
    products: 'inventory',
    'product-edit': 'inventory',
    history: 'inventory',
    supervisors: 'dashboard',
    messages: 'dashboard',
    profile: 'settings',
    'account-settings': 'settings',
  },
};

export function legacySegmentRedirect(role: string, segment: string): string | null {
  if (!isValidRole(role)) return null;
  return LEGACY_SEGMENT_REDIRECTS[role]?.[segment] ?? null;
}

export function isValidRole(role: unknown): role is Role {
  return (ROLES as readonly unknown[]).includes(role);
}

export function allowedSegmentForRole(
  role: string,
  segment: string,
  user: Pick<SessionUser, 'canApproveRegistrations' | 'permissions'> | null | undefined
) {
  if (role === 'admin' && segment === 'company-registrations' && user?.canApproveRegistrations) {
    return true;
  }

  const nav = isValidRole(role) ? NAV_BY_ROLE[role] : undefined;
  const extra = isValidRole(role) ? EXTRA_SEGMENTS_BY_ROLE[role] : [];
  if (!nav) return extra.includes(segment);
  const inNav = flattenNav(nav).some((item) => item.segment === segment) || extra.includes(segment);
  if (!inNav) return false;

  // Clerks and accountants: nav routes are core job workflows — always reachable (API enforces writes).
  if (role === 'clerk' || role === 'accountant') {
    return true;
  }

  // Supervisor/admin: gate premium marketplace route when permissions are explicitly set.
  if ((role === 'supervisor' || role === 'admin') && segment === 'supplier-directory') {
    const perms = user?.permissions;
    if (Array.isArray(perms) && perms.length > 0 && !perms.includes('suppliers:all')) {
      return false;
    }
  }

  return true;
}

