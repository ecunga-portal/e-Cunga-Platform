import { useMemo } from 'react';
import { useAuth } from '../../../context/AuthContext.tsx';
import { usePortalData } from '../../../context/PortalStateContext.tsx';
import { categoryFilterOptionLabel } from '../../../lib/formatters.ts';
import { getClerkVisibleRecords } from '../../../utils/orgScope.ts';
import { buildClerkRequests } from './clerkModel.ts';

export const BASE = '/app/clerk';

/**
 * Everything the clerk pages read: only the stock, requests and usage of the clerk's own store
 * (their department at their location), as the server scopes it.
 */
export function useClerkWorkspace() {
  const portal = usePortalData();
  const { user } = useAuth();
  const { state } = portal;
  const currency = String(state.company?.currency || 'RWF');

  const actor = useMemo(
    () => state.users.find((u) => u.email === user?.email) || state.users.find((u) => u.role === 'clerk'),
    [state.users, user?.email]
  );

  const stock = useMemo(
    () => getClerkVisibleRecords(state.stockItems, actor).sort((a, b) => a.name.localeCompare(b.name)),
    [state.stockItems, actor]
  );
  const requisitions = useMemo(() => getClerkVisibleRecords(state.requisitions, actor), [state.requisitions, actor]);
  const consumptions = useMemo(() => getClerkVisibleRecords(state.consumptions, actor), [state.consumptions, actor]);
  const requests = useMemo(() => buildClerkRequests(requisitions, state.invoices || [], currency), [requisitions, state.invoices, currency]);

  const department = String(actor?.department || actor?.team || user?.department || '').trim();
  const location = String(actor?.location || '').trim();

  return {
    ...portal,
    user,
    actor,
    actorId: String(actor?.id || ''),
    department,
    location,
    /** "Pharmacy · Kigali main campus", or whichever of the two is set. */
    storeName: [department, location].filter(Boolean).join(' · '),
    companyName: String(state.company?.name || user?.companyName || ''),
    currency,
    stock,
    requisitions,
    consumptions,
    requests,
    categoryLabel: (c: string) => categoryFilterOptionLabel(c, state.company) || 'Uncategorised',
    nameOf: (id: string) => state.users.find((u) => u.id === id)?.fullName || '',
  };
}
