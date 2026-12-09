/**
 * inventoryMovement.js
 * Builds a per-product inventory movement history from client-side portal state.
 *
 * Movement classification rules (must stay in sync with supervisorPages.tsx helpers):
 *   IN  – Initial Stock (con_initial_ prefix or purpose includes 'initial inventory registration')
 *   IN  – Stock Adjustment (+) when adjustment qty >= 0
 *   OUT – Stock Adjustment (−) when adjustment qty < 0
 *   IN  – Requisition delivery (paid/closed/deliveryNoteAttached/creditAndPaid/creditPurchase)
 *   OUT – Billed  (consumptionKind === 'bill' or purpose starts with 'Bill:')
 *   OUT – Usage   (consumptionKind === 'usage')
 *   OUT – Consumption (consumptionKind === 'general' with negative or zero qty)
 *   IN  – Stock Addition (consumptionKind === 'general' with positive qty, not bill/usage/initial/adjustment)
 *
 * Quantities are always stored as ABSOLUTE values in MovementEvent.quantity.
 * The `type` field ('IN'|'OUT') carries the direction; formatMovementQty() adds the sign.
 */

import { isoInRange } from './reportFilters.ts';

export type MovementType = 'IN' | 'OUT';

/** Consumption fields read by the classifiers; legacy rows may carry `_id` and any kind string. */
export interface ConsumptionLike {
  id?: string;
  _id?: string;
  purpose?: string;
  quantity?: number | string;
  consumptionKind?: string;
  clerkId?: string;
  itemName?: string;
  unit?: string;
  location?: string;
  relatedRequisitionId?: string;
}

interface ConsumptionRecord extends ConsumptionLike {
  itemId: string;
  createdAt: string;
}

interface StockItemLike {
  id?: string;
  _id?: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  location: string;
}

interface RequisitionLike {
  id: string;
  status: string;
  updatedAt?: string;
  createdAt?: string;
  location?: string;
  title?: string;
  clerkId?: string;
  lines?: { description?: string; unit?: string; quantity?: number; suppliedQuantity?: number }[];
}

export interface MovementEvent {
  id: string;
  type: MovementType;
  subtype: string;
  productName: string;
  productSku: string;
  category: string;
  quantity: number;
  unit: string;
  location: string;
  date: string;
  dateMs: number;
  purpose: string;
  reference: string;
  clerkId: string;
}

export interface MovementSummary {
  productName: string;
  productSku: string;
  category: string;
  unit: string;
  totalIn: number;
  totalOut: number;
  netMovement: number;
  eventCount: number;
  lastMovement: string;
}

type MaybeConsumption = ConsumptionLike | null | undefined;

// ── Shared classification helpers (pure functions, no React) ─────────────────

/** Returns true if this consumption record is an initial stock registration. */
export function isInitialConsumption(c: MaybeConsumption): boolean {
  if (!c) return false;
  return (
    String(c.id || c._id).startsWith('con_initial_') ||
    String(c.purpose || '').toLowerCase().includes('initial inventory registration')
  );
}

/** Returns true if this consumption record is a stock adjustment. */
export function isAdjustmentConsumption(c: MaybeConsumption): boolean {
  if (!c) return false;
  return (
    String(c.id || c._id).startsWith('con_adjust_') ||
    String(c.purpose || '').toLowerCase().includes('stock adjustment')
  );
}

/** Returns true if this consumption is a billing charge (OUT). */
export function isBillConsumptionEntry(c: MaybeConsumption): boolean {
  if (!c) return false;
  return c.consumptionKind === 'bill' || String(c.purpose || '').startsWith('Bill:');
}

/** Returns true if this consumption is a clinical usage record (OUT). */
export function isUsageConsumptionEntry(c: MaybeConsumption): boolean {
  if (!c) return false;
  return c.consumptionKind === 'usage';
}

/**
 * Returns true if the consumption should count toward "real usage / consumption"
 * (i.e., something that left the stock for a patient, procedure, or billed use).
 * Excludes: initial registrations, stock adjustments, restocks/additions.
 */
export function isRealUsageConsumption(c: MaybeConsumption): boolean {
  if (!c) return false;
  if (isInitialConsumption(c)) return false;
  if (isAdjustmentConsumption(c)) return false;
  // Explicit bill or clinical usage → always counts
  if (isBillConsumptionEntry(c) || isUsageConsumptionEntry(c)) return true;
  // General consumption: only count if qty is negative/zero (actual removal), not a positive addition
  const qty = Number(c.quantity || 0);
  if (c.consumptionKind === 'general' && qty > 0) return false; // positive = restock/addition
  // Additional purpose-based exclusions for legacy records
  const p = String(c.purpose || '').toLowerCase();
  if (p.includes('registration') || p.includes('restock') || p.includes('addition')) return false;
  return true;
}

/**
 * Classify a consumption into { type: 'IN'|'OUT', subtype: string }.
 * rawQty is the raw stored quantity (may be negative for adjustments).
 */
export function classifyConsumption(c: MaybeConsumption): { type: MovementType; subtype: string } {
  const rawQty = Number(c?.quantity || 0);
  if (isInitialConsumption(c)) {
    return { type: 'IN', subtype: 'Initial Stock' };
  }
  if (isAdjustmentConsumption(c)) {
    return rawQty >= 0
      ? { type: 'IN', subtype: 'Stock Adjustment (+)' }
      : { type: 'OUT', subtype: 'Stock Adjustment (−)' };
  }
  if (isBillConsumptionEntry(c)) return { type: 'OUT', subtype: 'Billed' };
  if (isUsageConsumptionEntry(c)) return { type: 'OUT', subtype: 'Usage' };
  if (rawQty > 0) return { type: 'IN', subtype: 'Stock Addition' };
  return { type: 'OUT', subtype: 'Consumption' };
}

/**
 * Build a flat list of inventory movement events for all products or a specific one.
 * `productSearch` filters on product name / SKU ('' = all); `clerkId` optionally restricts
 * consumptions to a single clerk.
 */
export function buildInventoryMovement<S extends StockItemLike>({
  consumptions,
  requisitions,
  stockItems,
  productSearch,
  startMs,
  endMs,
  clerkId,
}: {
  consumptions: readonly ConsumptionRecord[];
  requisitions: readonly RequisitionLike[];
  stockItems: readonly S[];
  productSearch?: string;
  startMs: number;
  endMs: number;
  clerkId?: string;
}): { events: MovementEvent[]; summary: MovementSummary[]; matchedItems: S[] } {
  const q = String(productSearch || '').trim().toLowerCase();
  const events: MovementEvent[] = [];

  // ── Map stock items for quick lookup ──────────────────────────────────────
  const itemById = new Map(stockItems.map((i) => [String(i.id || i._id), i]));
  const itemByName = new Map(stockItems.map((i) => [String(i.name || '').toLowerCase(), i]));

  function matchesSearch(name: unknown, sku: unknown): boolean {
    if (!q) return true;
    return (
      String(name || '').toLowerCase().includes(q) ||
      String(sku || '').toLowerCase().includes(q)
    );
  }

  // ── Movements from consumptions ───────────────────────────────────────────
  for (const c of consumptions) {
    if (!isoInRange(c.createdAt, startMs, endMs)) continue;
    if (clerkId && c.clerkId !== clerkId) continue;

    const item = itemById.get(String(c.itemId)) || itemByName.get(String(c.itemName || '').toLowerCase());
    const name = c.itemName || item?.name || c.itemId;
    const sku = item?.sku || '';
    const category = item?.category || '';
    const unit = c.unit || item?.unit || 'units';
    const location = c.location || item?.location || '';

    if (!matchesSearch(name, sku)) continue;

    const { type, subtype } = classifyConsumption(c);

    events.push({
      id: `cons_${c.id || c._id}`,
      type,
      subtype,
      productName: name,
      productSku: sku,
      category,
      // Always store absolute qty; type carries the direction
      quantity: Math.abs(Number(c.quantity || 0)),
      unit,
      location,
      date: c.createdAt,
      dateMs: new Date(c.createdAt).getTime(),
      purpose: c.purpose || '',
      reference: c.relatedRequisitionId || '',
      clerkId: c.clerkId || '',
    });
  }

  // ── IN events from completed requisition deliveries ────────────────────────
  // Only requisitions where goods have actually arrived count as IN movement.
  // 'partiallyPaid' uses suppliedQuantity if available; falls back to requested qty
  // but marks as partial so the display can note it.
  const IN_STATUSES = new Set<string>([
    'paid', 'closed', 'deliveryNoteAttached',
    'creditAndPaid', 'partiallyPaid', 'creditPurchase',
  ]);
  for (const req of requisitions) {
    if (!IN_STATUSES.has(req.status)) continue;
    const dateIso = req.updatedAt || req.createdAt || '';
    if (!isoInRange(dateIso, startMs, endMs)) continue;

    const isPartial = req.status === 'partiallyPaid';

    for (const line of req.lines || []) {
      const name = line.description || '';
      const item = itemByName.get(name.toLowerCase());
      const sku = item?.sku || '';
      const category = item?.category || '';
      const unit = line.unit || item?.unit || 'units';
      const location = req.location || item?.location || '';

      if (!matchesSearch(name, sku)) continue;

      // Use actually supplied quantity when available; fall back to requested
      const qty = Number(line.suppliedQuantity ?? line.quantity ?? 0);
      if (qty <= 0) continue; // skip zero-qty lines

      events.push({
        id: `req_${req.id}_${name}`,
        type: 'IN',
        subtype: isPartial ? 'Requisition (partial)' : 'Requisition',
        productName: name,
        productSku: sku,
        category,
        quantity: qty,
        unit,
        location,
        date: dateIso,
        dateMs: new Date(dateIso).getTime(),
        purpose: req.title || '',
        reference: req.id || '',
        clerkId: req.clerkId || '',
      });
    }
  }

  // ── Sort: newest first ─────────────────────────────────────────────────────
  events.sort((a, b) => b.dateMs - a.dateMs);

  // ── Per-product summary ────────────────────────────────────────────────────
  // totalIn  = sum of all quantities classified as IN in this period
  // totalOut = sum of all quantities classified as OUT in this period
  // netMovement = totalIn − totalOut (how much net stock changed in the period)
  // NB: netMovement is NOT the current on-hand balance; that comes from stockItem.quantity
  const summaryMap = new Map<string, Omit<MovementSummary, 'netMovement'>>();
  for (const ev of events) {
    let s = summaryMap.get(ev.productName);
    if (!s) {
      s = {
        productName: ev.productName,
        productSku: ev.productSku,
        category: ev.category,
        unit: ev.unit,
        totalIn: 0,
        totalOut: 0,
        eventCount: 0,
        lastMovement: ev.date,
      };
      summaryMap.set(ev.productName, s);
    }
    s.eventCount += 1;
    if (ev.type === 'IN') s.totalIn += ev.quantity;
    else s.totalOut += ev.quantity;
    if (new Date(ev.date) > new Date(s.lastMovement)) s.lastMovement = ev.date;
  }

  const summary = [...summaryMap.values()].map((s): MovementSummary => ({
    ...s,
    // Round to avoid floating-point display noise
    totalIn: Math.round(s.totalIn * 100) / 100,
    totalOut: Math.round(s.totalOut * 100) / 100,
    netMovement: Math.round((s.totalIn - s.totalOut) * 100) / 100,
  })).sort((a, b) => b.eventCount - a.eventCount);

  // ── Matched stock items (for current quantity display) ───────────────────
  const matchedItems = stockItems.filter((i) => matchesSearch(i.name, i.sku));

  return { events, summary, matchedItems };
}

/**
 * Format a movement quantity with direction sign for display.
 * `qty` must already be absolute (non-negative).
 */
export function formatMovementQty(type: MovementType, qty: number, unit: string): string {
  const sign = type === 'IN' ? '+' : '−';
  return `${sign}${Math.abs(Number(qty || 0))} ${unit}`;
}
