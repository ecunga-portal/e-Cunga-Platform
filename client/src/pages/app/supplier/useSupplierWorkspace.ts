import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext.tsx';
import { usePortalData } from '../../../context/PortalStateContext.tsx';
import { buildMovements, buildOrders, markSeen, readSeen } from './supplierModel.ts';

/** Everything the supplier pages derive from the portal state, memoised once per page. */
export function useSupplierWorkspace() {
  const portal = usePortalData();
  const { user } = useAuth();
  const { state } = portal;
  const uid = String(user?.id || user?._id || '');

  const orders = useMemo(() => buildOrders(state.requisitions || [], state.invoices || []), [state.requisitions, state.invoices]);
  const movements = useMemo(() => buildMovements(state.activity || []), [state.activity]);
  const catalog = state.supplierCatalog || [];
  const currency = String(state.company?.currency || 'RWF');

  const [seen, setSeen] = useState<Set<string>>(() => readSeen(uid));
  useEffect(() => {
    setSeen(readSeen(uid));
    const sync = () => setSeen(readSeen(uid));
    window.addEventListener('ec-supplier-seen', sync);
    return () => window.removeEventListener('ec-supplier-seen', sync);
  }, [uid]);

  const markOrderSeen = useCallback((orderId: string) => setSeen(new Set(markSeen(uid, orderId))), [uid]);
  const isUnread = useCallback((orderId: string, stage: string) => stage === 'new' && !seen.has(orderId), [seen]);

  return {
    ...portal,
    user,
    uid,
    orders,
    movements,
    catalog,
    currency,
    isUnread,
    markOrderSeen,
  };
}
