import { useMemo } from 'react';
import { useAuth } from '../../../context/AuthContext.tsx';
import { usePortalData } from '../../../context/PortalStateContext.tsx';
import { buildPurchases, isStaff } from './supervisorModel.ts';

export const BASE = '/app/supervisor';

/** Everything the supervisor pages derive from the portal state, memoised once per page. */
export function useSupervisorWorkspace() {
  const portal = usePortalData();
  const { user } = useAuth();
  const { state } = portal;
  const currency = String(state.company?.currency || 'RWF');

  const purchases = useMemo(
    () => buildPurchases(state.requisitions || [], state.invoices || [], currency),
    [state.requisitions, state.invoices, currency]
  );
  const editRequests = useMemo(
    () => (state.stockEditRequests || []).filter((r) => r.status === 'pending'),
    [state.stockEditRequests]
  );
  /** Supplier accounts linked to this company: the ones a request can be sent to. */
  const suppliers = useMemo(
    () =>
      (state.users || [])
        .filter((u) => u.role === 'supplier' && u.isActive)
        .sort((a, b) => String(a.companyName || a.fullName).localeCompare(String(b.companyName || b.fullName))),
    [state.users]
  );

  const departments = useMemo(
    () => [...(state.departments || [])].sort((a, b) => a.name.localeCompare(b.name)),
    [state.departments]
  );
  /** Clerks, accountants and supervisors of this company. */
  const staff = useMemo(() => (state.users || []).filter(isStaff), [state.users]);

  return {
    ...portal,
    departments,
    staff,
    user,
    uid: String(user?.id || user?._id || ''),
    companyName: String(state.company?.name || user?.companyName || ''),
    currency,
    purchases,
    editRequests,
    suppliers,
    stock: state.stockItems || [],
    people: state.users || [],
  };
}
