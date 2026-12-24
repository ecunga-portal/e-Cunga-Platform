/**
 * Illustrative stock movement for the demo hospital: opening stock about two months ago,
 * then ward use, patient bills and restocks from the main store, day by day.
 * Opening quantities are worked out so that, after every movement, each item ends at the
 * quantity it has in stock today.
 */
export type DemoStockRow = [name: string, category: string, unit: string, quantity: number, ...rest: unknown[]];

const PURPOSES = ['Ward 3 rounds', 'Outpatient dispensing', 'Maternity ward', 'Emergency unit'];
/** Roughly how much of each item a busy day uses, in the stock list's order. */
const DAILY = [9, 4, 3, 4, 2, 3, 2, 5];

export function demoStockMovement({
  stock,
  companyId,
  clerkId,
  location,
  department,
  daysAgo,
}: {
  stock: DemoStockRow[];
  companyId: string;
  clerkId: string;
  location: string;
  department: string;
  daysAgo: (days: number, hours?: number) => Date;
}) {
  const docs: Record<string, unknown>[] = [];
  stock.forEach(([name, , unit, quantity], i) => {
    const itemId = `demo_stk_${i + 1}`;
    const base = { companyId, itemId, itemName: name, unit, clerkId, location, department, relatedRequisitionId: '' };
    const events: Record<string, unknown>[] = [];
    let net = 0;
    for (let d = 58; d >= 1; d--) {
      if ((d + i) % 15 === 0) {
        const qty = 20 + ((d * 11 + i * 7) % 5) * 10;
        net += qty;
        events.push({ ...base, _id: `demo_con_${i + 1}_add_${d}`, quantity: qty, purpose: 'Restock from main store', consumptionKind: 'general', createdAt: daysAgo(d, 9) });
      }
      if ((d + i) % 2 === 0) {
        const qty = 1 + ((d * 7 + i * 5) % (DAILY[i % DAILY.length] || 3));
        const bill = (d + i) % 12 === 0;
        net -= qty;
        events.push({
          ...base,
          _id: `demo_con_${i + 1}_use_${d}`,
          quantity: qty,
          purpose: bill ? 'Bill: patient dispensing' : PURPOSES[(d + i) % PURPOSES.length],
          consumptionKind: bill ? 'bill' : 'usage',
          createdAt: daysAgo(d, 11 + (d % 5)),
        });
      }
    }
    docs.push({
      ...base,
      _id: `demo_con_${i + 1}_open`,
      quantity: Math.max(0, quantity - net),
      purpose: 'Initial inventory registration',
      consumptionKind: 'general',
      createdAt: daysAgo(62 - i, 8),
    });
    docs.push(...events);
  });
  return docs;
}
