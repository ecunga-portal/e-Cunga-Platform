/* Open a purchase request in a window from any supervisor page, without leaving it. */
import { useState } from 'react';
import PurchaseDetail from './PurchaseDetail.tsx';
import type { Purchase } from './supervisorModel.ts';
import { useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

export function usePurchaseWindow() {
  const { purchases } = useSupervisorWorkspace();
  const [openId, setOpenId] = useState<string | null>(null);
  const purchase = openId ? purchases.find((p) => p.id === openId) : undefined;
  return {
    openPurchase: (p: Purchase | string) => setOpenId(typeof p === 'string' ? p : p.id),
    purchaseWindow: purchase ? <PurchaseDetail key={purchase.id} purchase={purchase} onBack={() => setOpenId(null)} /> : null,
  };
}
