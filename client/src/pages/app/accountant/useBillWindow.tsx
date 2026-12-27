/* Open a bill in a window from any accountant page, without leaving it. The bill id lives in `?bill=`. */
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import BillDetail from './BillDetail.tsx';
import type { Bill } from './accountantModel.ts';
import { useAccountantWorkspace } from './useAccountantWorkspace.ts';

export function useBillWindow() {
  const { bills } = useAccountantWorkspace();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const openId = params.get('bill') || '';
  const bill = openId ? bills.find((b) => b.id === openId) : undefined;

  function openBill(b: Bill | string) {
    const p = new URLSearchParams(params);
    p.set('bill', typeof b === 'string' ? b : b.id);
    setParams(p);
  }

  function closeBill() {
    /* Back returns to the list exactly as it was; a shared link has no history to go back to. */
    if (location.key !== 'default') {
      navigate(-1);
      return;
    }
    const p = new URLSearchParams(params);
    p.delete('bill');
    setParams(p, { replace: true });
  }

  return {
    openBill,
    billWindow: bill ? <BillDetail key={bill.id} bill={bill} onBack={closeBill} /> : null,
  };
}
