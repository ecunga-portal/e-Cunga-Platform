import { useMemo } from 'react';
import { useAuth } from '../../../context/AuthContext.tsx';
import { usePortalData } from '../../../context/PortalStateContext.tsx';
import { buildBills, buildLedgers, buildPayments } from './accountantModel.ts';

export const BASE = '/app/accountant';

/** Everything the accountant pages derive from the portal state, memoised once per page. */
export function useAccountantWorkspace() {
  const portal = usePortalData();
  const { user } = useAuth();
  const { state } = portal;
  const currency = String(state.company?.currency || 'RWF');

  const bills = useMemo(() => buildBills(state.invoices || [], state.requisitions || [], currency), [state.invoices, state.requisitions, currency]);
  const payments = useMemo(() => buildPayments(bills), [bills]);
  const ledgers = useMemo(() => buildLedgers(bills), [bills]);

  return {
    ...portal,
    user,
    companyName: String(state.company?.name || user?.companyName || ''),
    currency,
    bills,
    payments,
    ledgers,
  };
}
