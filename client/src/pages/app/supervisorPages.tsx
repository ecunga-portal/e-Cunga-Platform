import { ConfirmModal } from '../../components/ConfirmModal.tsx';
import React, { Fragment, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { notificationsForRole, usePortalData } from '../../context/PortalStateContext.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import ListPageControls from '../../components/ListPageControls.tsx';
import { usePagedList } from '../../hooks/usePagedList.ts';
import { useShellSearchQuery } from '../../hooks/useShellSearchQuery.ts';
import { getPeriodBounds, isoInRange } from '../../utils/reportFilters.ts';
import { buildInventoryMovement, formatMovementQty, isInitialConsumption, isAdjustmentConsumption, isBillConsumptionEntry, isUsageConsumptionEntry, isRealUsageConsumption } from '../../utils/inventoryMovement.ts';
import { REQUISITION_AFTER_SUPERVISOR_APPROVAL } from '../../utils/requisitionWorkflow.ts';
import { filterMasterRecommendations } from '../../utils/filterMasterRecommendations.ts';
import { downloadAoAAsXlsx, buildExcelHeader } from '../../utils/downloadXlsx.ts';
import { createPdf } from '../../utils/buildPdf.ts';
import { conicGradientFromSlices, REPORT_SLICE_COLORS } from '../../utils/reportCharts.ts';
import { RequisitionPdfModal, downloadRequisitionPdf } from '../../components/RequisitionPdfModal.tsx';
import PortalMessagingHub from './messaging/PortalMessagingHub.tsx';
import { AddItemModal, type MasterStockPrefill } from '../../components/StockManagementModals.tsx';
import { useFlash } from '../../context/FlashContext.tsx';
import { AdminUserEditModal, AdminDeleteConfirmModal } from './adminPages.tsx';
import { SupervisorUserViewModal } from './supervisorWorkspacePages.tsx';
import ui from './DashboardUi.module.css';
import { InventoryFilterSelect } from '../../components/InventoryFilterSelect.tsx';
import { ClearFiltersIconButton, StatusBadge, formatDate, formatMoney, stockStatus, workflowLabel } from './roleUi.tsx';
import { resolveWorkspaceCompanyName } from '../../utils/workspaceCompanyName.ts';
import { countTeamSeats, planSeatLimit } from '../../utils/teamSeats.ts';
import { categoryFilterOptionLabel } from '../../lib/formatters.ts';
import {
  HEALTHCARE_STOCK_CATEGORIES,
  isHealthcareCompany,
  normalizeToHealthcareCategory,
} from '../../constants/ecosystemCatalog.ts';
import { isAwaitingSupervisorApproval, isRejectedRequisition, isSentToSupplierWorkflow } from '../../utils/requisitionWorkflow.ts';
import { describeActivityEntry } from '../../utils/activityLabels.ts';
import { LoadingButton } from '../../components/LoadingButton.tsx';
import { resolvePortalDocumentUrl } from '../../components/InvoiceDocumentActions.tsx';
import type { PortalWorkspaceState } from '../../context/PortalStateContext.tsx';
import type { XlsxCell } from '../../utils/downloadXlsx.ts';
import type {
  ActivityEntry,
  Consumption,
  Invoice,
  MasterStockItem,
  PortalUser,
  Requisition,
  RequisitionLine,
  StockItem,
  SupplierCatalogItem,
} from '../../types/portal.ts';

/** Legacy rows may still carry an `updatedAt`; the API sends `createdAt` only. */
type TrendConsumption = Consumption & { updatedAt?: string };

/** Activity rows from older data can reference stock requests by their legacy ids. */
type ActivityRelated =
  | { kind: 'requisition'; data: Requisition }
  | { kind: 'invoice'; data: Invoice }
  | { kind: 'stock'; data: StockItem };

/** Older invoices link to requisitions through `stockRequestId` and may carry a Mongo `_id`. */
type LegacyInvoice = Invoice & { stockRequestId?: string; _id?: string };

/** Older requisitions may carry Mongo ids, attachment URLs and an approval timestamp. */
type LegacyRequisition = Requisition & {
  _id?: string;
  attachmentUrl?: string;
  supportingDocumentUrl?: string;
  approvedAt?: string;
};

/** Master-catalogue templates and listed supplier products share the recommendations strip. */
type RecommendationItem = Partial<MasterStockItem> &
  Partial<SupplierCatalogItem> &
  Pick<MasterStockItem, 'name' | 'category'>;

/** One calendar day of the stock trend chart. */
interface TrendBucket {
  key: number;
  label: string;
  added: number;
  billed: number;
  usage: number;
  total: number;
  balance: number;
}

/** Plotted point of the trend chart: merged days + calendar span. */
interface TrendSlot {
  label: string;
  added: number;
  billed: number;
  usage: number;
  balance: number;
  total: number;
  startMs: number;
  endMs: number;
}

/** Per-clerk requisition tallies for the reports page. */
interface ClerkPerformanceTally {
  clerkId: string;
  clerkName: string;
  totalRequisitions: number;
  approvedRequisitions: number;
  rejectedRequisitions: number;
  pendingRequisitions: number;
  totalAmount: number;
}

/** Per-supplier requisition tallies for the reports page. */
interface SupplierRelationshipTally {
  supplierId: string;
  supplierName: string;
  totalRequisitions: number;
  totalAmount: number;
  approvedRequisitions: number;
  rejectedRequisitions: number;
}

/** Activity entry decorated for the monitor log / roster detail views. */
type MonitorActivity = ActivityEntry & { title: string; actionLabel: string; metaLine: string };

function monitorActivityEventTitle(action: string): string {
  switch (action) {
    case 'stock.request.approved':
      return 'Batch approval';
    case 'stock.request.rejected':
      return 'Request rejected';
    case 'stock.request.created':
      return 'Request created';
    case 'stock.item.consumed':
      return 'Stock consumption';
    case 'stock.item.added':
      return 'Stock item added';
    case 'stock.auto_requisition':
      return 'Auto requisition';
    case 'masterStock.item.added':
      return 'Catalog item published';
    case 'invoice.proforma.received':
      return 'Proforma received';
    case 'invoice.paid':
      return 'Payment posted';
    case 'workflow.closed':
      return 'Workflow closed';
    case 'invoice.approved':
      return 'Proforma approved';
    case 'invoice.rejected':
      return 'Proforma rejected';
    case 'delivery.note.attached':
      return 'Delivery note';
    case 'requisition.clerk_proforma.accepted':
      return 'Clerk accepted proforma';
    case 'requisition.clerk_proforma.rejected':
      return 'Clerk declined proforma';
    default:
      return 'Activity';
  }
}

function monitorActivityActionLabel(action: string): string {
  switch (action) {
    case 'stock.request.approved':
      return 'Approved request';
    case 'stock.request.rejected':
      return 'Rejected request';
    case 'stock.item.consumed':
      return 'Recorded consumption';
    case 'stock.item.added':
      return 'Added stock line';
    case 'stock.auto_requisition':
      return 'Auto restock triggered';
    case 'masterStock.item.added':
      return 'Published catalog template';
    case 'invoice.proforma.received':
      return 'Updated workflow';
    case 'invoice.paid':
      return 'Recorded payment';
    case 'workflow.closed':
      return 'Closed workflow';
    case 'invoice.approved':
      return 'Approved proforma';
    case 'invoice.rejected':
      return 'Rejected proforma';
    case 'delivery.note.attached':
      return 'Attached delivery note';
    default:
      return String(action || '').replace(/\./g, ' ');
  }
}

function monitorActivityMetaLine(meta: Record<string, unknown> | null | undefined): string {
  if (!meta || typeof meta !== 'object') return '';
  const parts: unknown[] = [];
  if (meta.name) parts.push(meta.name);
  if (meta.itemName) parts.push(meta.itemName);
  if (meta.quantity != null && meta.quantity !== '') parts.push(`×${meta.quantity}`);
  if (meta.requisitionId) parts.push(meta.requisitionId);
  if (meta.invoiceId) parts.push(meta.invoiceId);
  if (meta.itemId) parts.push(meta.itemId);
  return parts.length ? parts.join(' · ') : '';
}

function resolveActivityRelated(entry: ActivityEntry, state: PortalWorkspaceState): ActivityRelated | null {
  const meta: Record<string, unknown> = entry?.meta && typeof entry.meta === 'object' ? entry.meta : {};
  const findReq = (rid: unknown) =>
    rid != null && rid !== ''
      ? state.requisitions?.find((x) => String(x.id) === String(rid))
      : null;
  const findInv = (iid: unknown) =>
    iid != null && iid !== ''
      ? state.invoices?.find((x) => String(x.id) === String(iid))
      : null;
  const findStock = (sid: unknown) =>
    sid != null && sid !== ''
      ? state.stockItems?.find((x) => String(x.id) === String(sid))
      : null;

  const req = findReq(meta.requisitionId) || findReq(meta.stockRequestId);
  if (req) return { kind: 'requisition', data: req };

  const inv = findInv(meta.invoiceId);
  if (inv) return { kind: 'invoice', data: inv };

  const st = findStock(meta.itemId) || findStock(meta.stockId);
  if (st) return { kind: 'stock', data: st };

  return null;
}

function activityMetaHasRefs(meta: Record<string, unknown> | null | undefined): boolean {
  if (!meta || typeof meta !== 'object') return false;
  return ['requisitionId', 'stockRequestId', 'invoiceId', 'itemId', 'stockId'].some(
    (k) => meta[k] != null && meta[k] !== ''
  );
}

function matchesStockReportStatus(item: StockItem, repStockStatus: string): boolean {
  if (repStockStatus === 'all') return true;
  const label = stockStatus(item);
  if (repStockStatus === 'in_stock') return label === 'In Stock';
  if (repStockStatus === 'low') return label === 'Low stock';
  if (repStockStatus === 'out') return label === 'Out of stock';
  return true;
}

function compactApprovalSearchKey(s: unknown): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[\s_\-]/g, '');
}

function requisitionApprovalSearchHaystack(entry: Requisition): string {
  const lineBits = (entry.lines || []).flatMap((l: RequisitionLine) => [l.description, l.unit].filter(Boolean));
  return [
    entry.id,
    entry.title,
    entry.clerkName,
    entry.location,
    entry.clerkJustification,
    entry.requestingDepartment,
    entry.deliveryNote,
    entry.supervisorNote,
    ...lineBits,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function requisitionMatchesApprovalSearch(entry: Requisition, tokens: readonly string[]): boolean {
  if (!tokens.length) return true;
  const hay = requisitionApprovalSearchHaystack(entry);
  const hayCompact = compactApprovalSearchKey(hay);
  return tokens.every((tok) => {
    const t = String(tok || '').toLowerCase().trim();
    if (!t) return true;
    if (hay.includes(t)) return true;
    const tc = compactApprovalSearchKey(t);
    return tc.length > 0 && hayCompact.includes(tc);
  });
}

function approvalSearchTokensFromInputs(reqSearch: string, shellReqSearch: string): string[] {
  const combined = [reqSearch, shellReqSearch]
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (!combined) return [];
  return combined.split(/\s+/).filter(Boolean);
}

function SupervisorIcon({ kind }: { kind: string }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true } as const;
  if (kind === 'overview') {
    return (
      <svg {...common}>
        <path d="M4 13h7V4H4zm9 7h7V4h-7zm-9 0h7v-5H4z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'approval') {
    return (
      <svg {...common}>
        <path d="M6 4h9l3 3v13H6z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="m9 12 2 2 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M5 19V9M12 19V5M19 19v-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ClerkRowIcon({ kind }: { kind: string }) {
  const c = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true } as const;
  if (kind === 'sku') {
    return (
      <svg {...c}>
        <path d="M8 5h8v14H8z" stroke="currentColor" strokeWidth="1.65" />
        <path d="M11 10h2M11 14h2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'units') {
    return (
      <svg {...c}>
        <path d="M7 6h10v12H7z" stroke="currentColor" strokeWidth="1.65" />
        <path d="M7 12h10" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (kind === 'low') {
    return (
      <svg {...c}>
        <path d="M12 4v14M8 14l4-4 4 4" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'pending') {
    return (
      <svg {...c}>
        <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.6" />
        <path d="M12 8v4l2.5 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'download') {
    return (
      <svg {...c}>
        <path d="M12 4v11m0 0l-3-3m3 3l3-3M6 18h12" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'inventory') {
    return (
      <svg {...c}>
        <path d="M5 9l7-4 7 4-7 4-7-4z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M5 13l7 4 7-4M5 17l7 4 7-4" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'view') {
    return (
      <svg {...c}>
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" />
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.55" />
      </svg>
    );
  }
  if (kind === 'edit') {
    return (
      <svg {...c}>
        <path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'delete') {
    return (
      <svg {...c}>
        <path d="M3 6h18M8 6V4h8v2m2 0v14a2 2 0 01-2 2H8a2 2 0 01-2-2V6h12zM10 11v6M14 11v6" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return null;
}

function usageTotalsWithUnit(consumptions: readonly Consumption[]) {
  const grouped = consumptions.reduce((map, entry) => {
    const name = String(entry.itemName || '').trim();
    if (!name) return map;
    const current = map.get(name) || { quantity: 0, unit: entry.unit || 'units' };
    // Always absolute — direction is captured by the fact that only real-usage consumptions are passed in
    current.quantity += Math.abs(Number(entry.quantity || 0));
    map.set(name, current);
    return map;
  }, new Map<string, { quantity: number; unit: string }>());
  return [...grouped.entries()]
    .map(([name, meta]) => ({ name, quantity: Math.round(meta.quantity * 100) / 100, unit: meta.unit }))
    .sort((a, b) => b.quantity - a.quantity);
}

function usageByClerk(consumptions: readonly Consumption[], users: readonly PortalUser[]) {
  return [...consumptions]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((entry) => ({
      ...entry,
      clerk: users.find((user) => user.id === entry.clerkId),
    }));
}

/** Resolve label for a consumption row when `itemName` is missing in legacy data. */
function consumptionItemLabel(entry: Consumption, itemById: Record<string, StockItem | undefined>): string {
  const fromRow = String(entry.itemName || '').trim();
  if (fromRow) return fromRow;
  const stock = entry.itemId ? itemById[entry.itemId] : null;
  const fromStock = String(stock?.name || '').trim();
  if (fromStock) return fromStock;
  const id = String(entry.itemId || '').trim();
  return id || '—';
}

function startOfLocalDaySup(d: Date | number | string): number {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}

// Use shared classification helpers from inventoryMovement.js to keep logic in sync.
function isBillConsumption(c: Consumption) { return isBillConsumptionEntry(c); }

function isUsedConsumption(c: Consumption) { return isRealUsageConsumption(c); }

function consumptionKindLabel(entry: Consumption): string {
  if (isInitialConsumption(entry)) return 'Initial Stock';
  if (isAdjustmentConsumption(entry)) return 'Stock adjustment';
  if (isBillConsumptionEntry(entry)) return 'Billed';
  if (isUsageConsumptionEntry(entry)) return 'Usage';
  return 'Recorded';
}

/** One row per calendar day in the window, oldest → newest. Buckets by trend type. */
function systemTrendSeries(
  consumptions: readonly TrendConsumption[],
  dayCountInput: number | 'all',
  stockItems: readonly StockItem[] = []
): TrendBucket[] {
  const now = new Date();
  let dayCount = Number(dayCountInput);

  if (dayCountInput === 'all') {
    const allEvents: { createdAt?: string; updatedAt?: string }[] = [...consumptions, ...stockItems];
    if (allEvents.length === 0) {
      dayCount = 30; // fallback
    } else {
      const earliest = allEvents.reduce((acc, c) => {
        const t = new Date(c.createdAt || c.updatedAt || Date.now()).getTime();
        return t < acc ? t : acc;
      }, now.getTime());
      dayCount = Math.max(7, Math.ceil((now.getTime() - earliest) / 86400000) + 1);
    }
  }

  const buckets: TrendBucket[] = [];
  for (let i = dayCount - 1; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = startOfLocalDaySup(d);
    buckets.push({
      key,
      label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      added: 0,
      billed: 0,
      usage: 0,
      total: 0, // legacy/sum
      balance: 0, // filled in below, newest → oldest
    });
  }
  const byKey = new Map(buckets.map((b) => [b.key, b]));

  consumptions.forEach((c) => {
    const key = startOfLocalDaySup(new Date(c.createdAt || c.updatedAt || Date.now()));
    const b = byKey.get(key);
    if (b) {
      const qty = Number(c.quantity || 0);
      // Initial registrations and stock adjustments are bookkeeping entries, not operational flow.
      // Skip them so the trend chart shows only actual usage outflows and purchase/restock inflows.
      if (isInitialConsumption(c) || isAdjustmentConsumption(c)) return;

      const isOutflow = isBillConsumptionEntry(c) || c.consumptionKind === 'usage' || qty < 0;

      if (isOutflow) {
        const absQty = Math.abs(qty);
        if (isBillConsumptionEntry(c)) {
          b.billed += absQty;
        } else {
          b.usage += absQty;
        }
        b.total += absQty;
      } else if (qty > 0) {
        // Positive general consumption = restock / stock addition
        b.added += qty;
        b.total += qty;
      }
    }
  });

  // Backward-compute the estimated stock balance from today's known total.
  // Formula: balance(day N-1) = balance(day N) - net change on day N
  // net change on day N = added(N) - (billed(N) + usage(N))
  const currentStockTotal = stockItems.reduce((s, i) => s + Number(i.quantity || 0), 0);
  let rollingBalance = currentStockTotal;
  const reversed = [...buckets].reverse(); // newest → oldest
  reversed.forEach((b) => {
    b.balance = Math.max(0, rollingBalance); // balance cannot go below zero
    // Going backward in time: undo today's net movement to find yesterday's balance
    rollingBalance -= (b.added - (b.billed + b.usage));
  });

  return buckets;
}

const MS_PER_DAY = 86400000;

/** One plotted point: totals + calendar span for time-accurate x placement. */
function usageTrendSlotFromChunk(chunk: readonly TrendBucket[]): TrendSlot {
  const first = chunk[0];
  const last = chunk[chunk.length - 1];
  const label =
    chunk.length === 1 ? first.label : `${first.label}–${last.label}`;
  return {
    label,
    added: chunk.reduce((s, x) => s + (x.added || 0), 0),
    billed: chunk.reduce((s, x) => s + (x.billed || 0), 0),
    usage: chunk.reduce((s, x) => s + (x.usage || 0), 0),
    balance: last.balance,
    total: chunk.reduce((s, x) => s + x.total, 0),
    startMs: first.key,
    endMs: last.key + MS_PER_DAY,
  };
}

/** Cap SVG point count by merging adjacent days. */
function usageTrendSlots(dailyBuckets: readonly TrendBucket[], maxSlots = 10): TrendSlot[] {
  if (dailyBuckets.length <= maxSlots) {
    return dailyBuckets.map((b) => usageTrendSlotFromChunk([b]));
  }
  const per = Math.ceil(dailyBuckets.length / maxSlots);
  const out: TrendSlot[] = [];
  for (let i = 0; i < dailyBuckets.length; i += per) {
    const chunk = dailyBuckets.slice(i, i + per);
    out.push(usageTrendSlotFromChunk(chunk));
  }
  return out;
}

/** Map slot calendar midpoints to SVG x (0–100), padded like the plot area. */
  const usageTrendXPositions = (slots: readonly unknown[]) => {
    const n = slots.length;
    if (n === 0) return [];
    const denom = n > 1 ? n - 1 : 1;
    const innerW = SUP_USAGE_TREND_VB_W - SUP_USAGE_TREND_PAD_X * 2;
    return slots.map((_, i) => {
      const plotX = SUP_USAGE_TREND_PAD_X + (n > 1 ? (i / denom) * innerW : innerW / 2);
      const pctX = (plotX / SUP_USAGE_TREND_VB_W) * 100;
      return { plotX, pctX };
    });
  };

/** Integer tick step for counts / whole RWF amounts. */
function niceTickStepCounts(axisMax: number, maxTicks = 5): number {
  if (axisMax <= 0) return 1;
  // Use fixed 500 interval for inventory dashboard as requested
  if (axisMax <= 20000) return 500;
  const rough = Math.ceil(axisMax / maxTicks);
  const pow10 = 10 ** Math.floor(Math.log10(rough));
  const r = rough / pow10;
  const nice = r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10;
  return nice * pow10;
}

/** Ticks from 0 → axisMax with aligned SVG y (value 0 at yBottom). */
function buildCountAxisTicks(axisMax: number, yBottom: number, valueSpan: number) {
  const max = Math.max(1, Number(axisMax) || 1);
  const step = niceTickStepCounts(max, 5);
  const values: number[] = [];
  for (let v = 0; v < max; v += step) values.push(v);
  if (values.length === 0 || values[values.length - 1] !== max) values.push(max);
  return values.map((value) => ({
    value,
    y: yBottom - (value / max) * valueSpan,
  }));
}

function sanitizeFilePart(name: unknown): string {
  return String(name || 'clerk').replace(/[^\w\-]+/g, '_').slice(0, 48);
}

/** Rolling 7d, multi-month calendar windows, or a single calendar month (YYYY-MM). */
function top10PeriodBounds(periodKey: string, now = new Date()): { start: number; end: number } {
  const end = now.getTime();
  if (periodKey === 'week') {
    return { start: end - 7 * 86400000, end };
  }
  if (periodKey === 'm3' || periodKey === 'm6' || periodKey === 'm12') {
    const n = periodKey === 'm3' ? 3 : periodKey === 'm6' ? 6 : 12;
    const start = new Date(now.getFullYear(), now.getMonth() - (n - 1), 1).getTime();
    return { start, end };
  }
  const parts = String(periodKey).split('-');
  if (parts.length !== 2) return { start: end - 7 * 86400000, end };
  const y = Number(parts[0]);
  const mo = Number(parts[1]);
  if (!y || !mo || mo < 1 || mo > 12) return { start: end - 7 * 86400000, end };
  const start = new Date(y, mo - 1, 1).getTime();
  const monthEnd = new Date(y, mo, 0, 23, 59, 59, 999).getTime();
  return { start, end: Math.min(monthEnd, end) };
}

function formatYyyyMmMonthLabel(yyyyMm: string, localeTag: string): string {
  const [y, mo] = yyyyMm.split('-').map(Number);
  return new Date(y, mo - 1, 15).toLocaleDateString(localeTag, { month: 'short', year: 'numeric' });
}

function buildClerkMonthlyCsvRows(clerk: PortalUser, state: PortalWorkspaceState): XlsxCell[][] {
  const monthKey = new Date().toISOString().slice(0, 7);
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const stock = state.stockItems.filter((i) => i.ownerId === clerk.id);
  const monthlyConsumptions = state.consumptions.filter(
    (c) => c.clerkId === clerk.id && new Date(c.createdAt) >= monthStart
  );
  const monthlyReqs = state.requisitions.filter(
    (r) => r.clerkId === clerk.id && new Date(r.requestedAt || r.updatedAt || 0) >= monthStart
  );
  const company = state.company?.name || '';
  return [
    ['Monthly clerk report', monthKey],
    ['Company', company],
    ['Clerk', clerk.fullName],
    ['Role', clerk.jobTitle || clerk.team || ''],
    ['Phone', clerk.phone || ''],
    ['Location', clerk.location || ''],
    ['Tracked line items', String(stock.length)],
    ['Total on-hand qty', String(stock.reduce((s, i) => s + Number(i.quantity || 0), 0))],
    [],
    ['SKU', 'Name', 'Qty', 'Unit', 'Min', 'Max', 'Location', 'Category'],
    ...stock.map((i) => [i.sku, i.name, i.quantity, i.unit, i.minThreshold, i.maxThreshold, i.location, i.category]),
    [],
    ['Month consumptions', 'item', 'qty', 'unit', 'date', 'purpose'],
    ...monthlyConsumptions.map((c) => ['', c.itemName, c.quantity, c.unit, c.createdAt, c.purpose || '']),
    [],
    ['Month requisitions', 'id', 'title', 'status'],
    ...monthlyReqs.map((r) => ['', r.id, r.title, r.status]),
  ];
}


const SUP_USAGE_TREND_PAD_X = 40;
const SUP_USAGE_TREND_Y_TOP = 20;
const SUP_USAGE_TREND_VB_W = 400;
const SUP_USAGE_TREND_VB_H = 220;

export const SupervisorDashboard = React.memo(function SupervisorDashboard() {
  const { language, t } = useI18n();
  const { user } = useAuth();
  const { state } = usePortalData();
  const navigate = useNavigate();
  const [usageRangeDays, setUsageRangeDays] = useState<number | 'all'>(7);
  const [usageCategory, setUsageCategory] = useState('all');
  const [usageLocation, setUsageLocation] = useState('all');
  const [usageClerk, setUsageClerk] = useState('all');
  const [usageSearch, setUsageSearch] = useState('');
  const [top10Period, setTop10Period] = useState('week');
  const [top10Location, setTop10Location] = useState('all');
  const [top10Clerk, setTop10Clerk] = useState('all');
  const [top10Kind, setTop10Kind] = useState('all');
  const usageTrendSvgRef = useRef<SVGSVGElement>(null);
  const usageTrendGradId = useId();
  const [hoveredPoint, setHoveredPoint] = useState<{
    x: number;
    y: number;
    pctX: number;
    label: string | undefined;
    balance: number;
    billed: number;
    added: number;
    tooltipTopPx: number | null;
  } | null>(null);
  const requests = state.requisitions;
  const allItems = state.stockItems;
  const allConsumptions: readonly TrendConsumption[] = state.consumptions;
  const allConsumptionsUsage = useMemo(
    () => allConsumptions,
    [allConsumptions]
  );
  const weeklyConsumptions = useMemo(() => {
    const cutoff = Date.now() - 7 * 86400000;
    return allConsumptionsUsage.filter((c) => new Date(c.createdAt).getTime() >= cutoff);
  }, [allConsumptionsUsage]);
  const itemById = useMemo(() => Object.fromEntries(allItems.map((i) => [i.id, i])), [allItems]);
  const usageCategories = useMemo(
    () => [...new Set(allItems.map((i) => i.category).filter(Boolean))].sort(),
    [allItems]
  );
  const usageLocations = useMemo(
    () => [...new Set(allItems.map((i) => i.location).filter(Boolean))].sort(),
    [allItems]
  );
  const clerkFilterOptions = useMemo(
    () =>
      [...state.users]
        .filter((u) => u.role === 'clerk')
        .sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || ''))),
    [state.users]
  );
  const filteredUsageConsumptions = useMemo(() => {
    const isAll = usageRangeDays === 'all';
    const cutoff = isAll ? 0 : Date.now() - usageRangeDays * 86400000;
    return allConsumptionsUsage.filter((c) => {
      if (!isAll && new Date(c.createdAt || c.updatedAt || Date.now()).getTime() < cutoff) return false;
      if (usageClerk !== 'all' && c.clerkId !== usageClerk) return false;
      const item = itemById[c.itemId];
      if (usageCategory !== 'all' && item?.category !== usageCategory) return false;
      if (usageLocation !== 'all' && item?.location !== usageLocation) return false;
      const q = usageSearch.trim().toLowerCase();
      if (q && !String(c.itemName || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allConsumptionsUsage, usageRangeDays, usageClerk, itemById, usageCategory, usageLocation, usageSearch]);
  const top10CalendarMonthKeys = useMemo(() => {
    const now = new Date();
    const keys = [];
    for (let i = 0; i < 12; i += 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    return keys;
  }, []);
  const localeTag = language === 'kiny' ? 'rw-RW' : 'en-US';
  const top10Bounds = top10PeriodBounds(top10Period);
  const top10FilteredConsumptions = useMemo(() => {
    const { start, end } = top10Bounds;
    return allConsumptionsUsage.filter((c) => {
      const t0 = new Date(c.createdAt || c.updatedAt || Date.now()).getTime();
      if (t0 < start || t0 > end) return false;
      if (top10Clerk !== 'all' && c.clerkId !== top10Clerk) return false;
      const item = itemById[c.itemId];
      if (top10Location !== 'all' && item?.location !== top10Location) return false;

      // Filter by kind: 'bill' (most billed), 'usage' (clinical usage only), or 'all' (all actual usage & bills)
      if (top10Kind === 'bill') {
        return isBillConsumption(c);
      }
      if (top10Kind === 'usage') {
        return c.consumptionKind === 'usage' && !isBillConsumption(c);
      }
      return isUsedConsumption(c);
    });
  }, [allConsumptionsUsage, top10Bounds, top10Clerk, top10Location, top10Kind, itemById]);
  const top10Used = useMemo(
    () => usageTotalsWithUnit(top10FilteredConsumptions).slice(0, 10),
    [top10FilteredConsumptions]
  );
  const dailyForTrend = useMemo(
    () => systemTrendSeries(filteredUsageConsumptions, usageRangeDays, allItems),
    [filteredUsageConsumptions, usageRangeDays, allItems]
  );
  const trendSlots = useMemo(() => usageTrendSlots(dailyForTrend, 10), [dailyForTrend]);
  
  const { trendAdded, trendBilled, trendBalance } = useMemo(() => {
    return {
      trendAdded: trendSlots.map((s) => s.added),
      trendBilled: trendSlots.map((s) => s.billed + s.usage), // Combined "Recorded Usage"
      trendBalance: trendSlots.map((s) => s.balance),
    };
  }, [trendSlots]);

  const usageTrendDataMax = Math.max(0, ...trendAdded, ...trendBilled, ...trendBalance);
  const usageTrendAxisMax = useMemo(
    () => (Math.ceil(usageTrendDataMax / 500) || 1) * 500 + 500,
    [usageTrendDataMax]
  );

  const SUP_USAGE_TREND_Y_BOTTOM = 200;
  const SUP_USAGE_TREND_Y_SPAN = SUP_USAGE_TREND_Y_BOTTOM - SUP_USAGE_TREND_Y_TOP;

  const nTrend = trendSlots.length;
  const trendPositions = useMemo(() => usageTrendXPositions(trendSlots), [trendSlots]);
  const txTrend = trendPositions.map((p) => p.plotX);
  const baseYTrend = SUP_USAGE_TREND_Y_BOTTOM;
  const usageTrendValueSpan = SUP_USAGE_TREND_Y_SPAN;

  const getTyTrend = (series: readonly number[]) => series.map((v) => baseYTrend - (v / usageTrendAxisMax) * usageTrendValueSpan);
  
  const tyTrendAdded = getTyTrend(trendAdded);
  const tyTrendBilled = getTyTrend(trendBilled);
  const tyTrendBalance = getTyTrend(trendBalance);

  const getTrendLineD = (ty: readonly number[]) => txTrend.map((x, i) => `${i === 0 ? 'M' : 'L'} ${x} ${ty[i]}`).join(' ');
  
  const trendLineDAdded = getTrendLineD(tyTrendAdded);
  const trendLineDBilled = getTrendLineD(tyTrendBilled);
  const trendLineDBalance = getTrendLineD(tyTrendBalance);

  const getTrendAreaD = (lineD: string) => 
    nTrend > 0 ? `${lineD} L ${txTrend[nTrend - 1]} ${baseYTrend} L ${txTrend[0]} ${baseYTrend} Z` : '';

  const trendAreaDAdded = getTrendAreaD(trendLineDAdded);
  const trendAreaDBilled = getTrendAreaD(trendLineDBilled);
  const trendAreaDBalance = getTrendAreaD(trendLineDBalance);
  const usageTrendXMin = nTrend > 0 ? Math.min(...txTrend) : 4;
  const usageTrendXMax = nTrend > 0 ? Math.max(...txTrend) : 96;
  const usageTrendYTicks = useMemo(
    () => buildCountAxisTicks(usageTrendAxisMax, SUP_USAGE_TREND_Y_BOTTOM, SUP_USAGE_TREND_Y_SPAN),
    [usageTrendAxisMax, SUP_USAGE_TREND_Y_BOTTOM, SUP_USAGE_TREND_Y_SPAN]
  );

  const top10BarMaxQty = top10Used[0]?.quantity || 1;
  const totalStockUnits = allItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const submitted = requests.filter((entry) => entry.status === 'submitted').length;
  const lowStock = allItems.filter((item) => Number(item.quantity || 0) <= Number(item.minThreshold || 0)).length;
  const outOfStock = allItems.filter((item) => Number(item.quantity || 0) <= 0).length;
  const userGroups = {
    clerks: state.users.filter((u) => u.role === 'clerk' && u.isActive).length,
    accountants: state.users.filter((u) => u.role === 'accountant' && u.isActive).length,
    supervisors: state.users.filter((u) => u.role === 'supervisor' && u.isActive).length,
  };
  const latestUsed = useMemo(() => {
    const usedOnly = weeklyConsumptions.filter(isUsedConsumption);
    return usageByClerk(usedOnly, state.users).slice(0, 10);
  }, [weeklyConsumptions, state.users]);
  const criticalAlerts = [
    ...allItems
      .filter((item) => Number(item.quantity || 0) <= Number(item.minThreshold || 0))
      .slice(0, 2)
      .map((item) => ({
        id: `stk_${item.id}`,
        title: 'Stock depletion',
        body: `${item.name}: ${item.quantity} ${item.unit || ''} remaining in ${item.location}`,
      })),
    ...notificationsForRole(state, 'supervisor', user?.id)
      .slice(0, 2)
      .map((entry) => ({ id: entry.id, title: entry.title, body: entry.body })),
  ].slice(0, 4);

  const institutionName = useMemo(() => {
    const resolved = resolveWorkspaceCompanyName(state.company?.name, user?.companyName);
    return resolved || t('app.supervisor.dashInstitutionFallback');
  }, [state.company?.name, user?.companyName, t]);

  return (
    <div className={ui.supervisorDash}>
      <div className={ui.supervisorDashTop}>
        <div>
          <div className={ui.supervisorDashHead}>
            <h1 className={ui.supervisorDashInstitution}>
              <strong>{institutionName}</strong>
            </h1>
          </div>
          <p className={ui.visuallyHidden}>{t('app.supervisor.dashLeadSr')}</p>
        </div>
      </div>

      <div className={ui.supervisorSummaryGrid}>
        <article className={ui.supervisorSummaryCard}>
          <div className={ui.supervisorSummaryHead}>
            <p className={ui.supervisorSummaryLabel}>Inventory items</p>
            <button
              type="button"
              className={ui.summaryCardPlus}
              onClick={() => navigate('/app/supervisor/visibility')}
              title="View inventory"
            >
              <svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className={ui.clerkStatMain}>
            <p className={ui.clerkStatValue}>{allItems.length.toLocaleString()}</p>
            <span className={ui.supervisorSummaryNeutral}>{totalStockUnits.toLocaleString()} units</span>
          </div>
        </article>

        <article className={ui.supervisorSummaryCard}>
          <div className={ui.supervisorSummaryHead}>
            <p className={ui.supervisorSummaryLabel}>Low and stockouts</p>
            <button
              type="button"
              className={ui.summaryCardPlus}
              onClick={() => navigate('/app/supervisor/visibility?alerts=1')}
              title="View low stock and stockouts across all clerks"
            >
              <span className={ui.clerkStatIcon} style={{ color: '#ea6b5d' }}>
                <ClerkRowIcon kind="low" />
              </span>
            </button>
          </div>
          <div className={ui.clerkStatMain}>
            <p className={ui.clerkStatValue}>{lowStock + outOfStock}</p>
            <span className={lowStock + outOfStock > 0 ? ui.clerkDeltaWarn : ui.clerkDeltaOk}>
              {outOfStock > 0 ? `${outOfStock} fully stocked out` : 'No stockout'}
            </span>
          </div>
        </article>

        <article
          className={ui.supervisorSummaryCard}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/app/supervisor/approvals')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              navigate('/app/supervisor/approvals');
            }
          }}
          aria-label={t('app.supervisor.dashPendingApprovalsCardAria')}
        >
          <div className={ui.supervisorSummaryHead}>
            <p className={ui.supervisorSummaryLabel}>Pending approvals</p>
            <span className={ui.clerkStatIcon} style={{ color: 'var(--ec-primary-light)' }}>
              <ClerkRowIcon kind="pending" />
            </span>
          </div>
          <div className={ui.clerkStatMain}>
            <p className={ui.clerkStatValue}>{submitted}</p>
            <span className={submitted > 0 ? ui.clerkDeltaInfo : ui.clerkDeltaOk}>
              {submitted > 0 ? 'Includes requisition status' : 'All clear'}
            </span>
          </div>
        </article>

        <article className={ui.supervisorSummaryCard}>
          <div className={ui.supervisorSummaryHead}>
            <p className={ui.supervisorSummaryLabel}>Users</p>
            <button
              type="button"
              className={ui.summaryCardPlus}
              onClick={() => navigate('/app/supervisor/clerks', { state: { openInvite: true } })}
              title="Add User"
            >
              <svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className={ui.clerkStatMain}>
            <p className={ui.clerkStatValue}>{userGroups.clerks + userGroups.accountants + userGroups.supervisors}</p>
            <span className={ui.clerkDeltaInfo}>
              <button type="button" className={ui.supervisorTextLink} onClick={() => navigate('/app/supervisor/clerks')}>{userGroups.clerks} clerks</button> ·{' '}
              <button type="button" className={ui.supervisorTextLink} onClick={() => navigate('/app/supervisor/accountants')}>{userGroups.accountants} accountants</button> ·{' '}
              <button type="button" className={ui.supervisorTextLink} onClick={() => navigate('/app/supervisor/team')}>{userGroups.supervisors} supervisors</button>
            </span>
          </div>
        </article>
      </div>

      <div className={ui.supervisorClerkPromo}>
        <div>
          <h2 className={ui.supervisorClerkPromoTitle}>{t('app.supervisor.clerksTitle')}</h2>
          <p className={ui.visuallyHidden}>{t('app.supervisor.clerksTeaser')}</p>
        </div>
        <button type="button" className={ui.supervisorReportBtn} onClick={() => navigate('/app/supervisor/clerks')}>
          {t('app.supervisor.clerksOpen')}
        </button>
      </div>

      <div className={ui.supervisorMainGrid}>
        <section className={ui.supervisorUsageCard}>
          <div className={ui.supervisorSectionHead}>
            <div>
              <h2 className={ui.supervisorSectionTitle}>Inventory Trends</h2>
              <p className={ui.visuallyHidden}>{t('app.supervisor.usageLead')}</p>
              <p style={{ fontSize: '0.85rem', color: 'var(--ec-muted)', marginTop: '0.35rem' }}>
                Monitoring cumulative stock levels vs daily inflow (Added) and outflow (Billed).
              </p>
            </div>
            <button
              type="button"
              className={ui.supervisorTextBtn}
              onClick={() => navigate('/app/supervisor/reports')}
              aria-label={t('app.supervisor.usageReportsLink')}
              title={t('app.supervisor.usageReportsLink')}
            >
              <svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <path d="M5 12h14M12 5l7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>

          <div className={ui.supervisorUsageToolbar} role="search">
            <div className={ui.supervisorUsageRange} role="group" aria-label={t('app.supervisor.usageRangeAria')}>
              {([7, 14, 30, 'all'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  className={usageRangeDays === d ? `${ui.supervisorUsageRangeBtn} ${ui.supervisorUsageRangeBtnActive}` : ui.supervisorUsageRangeBtn}
                  onClick={() => setUsageRangeDays(d)}
                  title={d === 'all' ? 'All Time' : d === 7 ? t('app.supervisor.usageDays7') : d === 14 ? t('app.supervisor.usageDays14') : t('app.supervisor.usageDays30')}
                >
                  {d === 'all' ? 'All' : d === 7 ? t('app.supervisor.usageDays7Short') : d === 14 ? t('app.supervisor.usageDays14Short') : t('app.supervisor.usageDays30Short')}
                </button>
              ))}
            </div>

            <InventoryFilterSelect
              value={usageCategory}
              onChange={setUsageCategory}
              options={[
                { value: 'all', label: t('app.supervisor.usageAllCategories') },
                ...usageCategories.map((c) => ({
                  value: c,
                  label: categoryFilterOptionLabel(c, state.company),
                })),
              ]}
            />

            <InventoryFilterSelect
              value={usageLocation}
              onChange={setUsageLocation}
              options={[
                { value: 'all', label: t('app.supervisor.usageAllLocations') },
                ...usageLocations.map((loc) => ({ value: loc, label: loc })),
              ]}
            />

            <InventoryFilterSelect
              value={usageClerk}
              onChange={setUsageClerk}
              options={[
                { value: 'all', label: t('app.supervisor.usageAllClerks') },
                ...clerkFilterOptions.map((cl) => ({
                  value: cl.id,
                  label: cl.fullName || cl.email,
                })),
              ]}
            />
            <input
              className={ui.portalFilterSearch}
              placeholder={t('app.supervisor.usageSearchPh')}
              value={usageSearch}
              onChange={(e) => setUsageSearch(e.target.value)}
              aria-label={t('app.supervisor.usageSearchAria')}
            />
            <ClearFiltersIconButton
              title={t('app.supervisor.usageClear')}
              onClick={() => {
                setUsageRangeDays(7);
                setUsageCategory('all');
                setUsageLocation('all');
                setUsageClerk('all');
                setUsageSearch('');
              }}
            />
          </div>

          <div className={ui.supervisorUsageCharts}>
            <div className={ui.supervisorUsageTrendBlock}>
              <div className={ui.supervisorTrendLegend} style={{ padding: '0.2rem 0.5rem 1.2rem', flexWrap: 'wrap', gap: '1.5rem' }}>
                <div className={ui.supervisorTrendLegendItem} title="Total items currently in stock at this point in time">
                  <span className={ui.supervisorTrendLegendColor} style={{ backgroundColor: 'var(--ec-primary)' }} />
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--ec-text)' }}>Total Stock</span>
                    <span style={{ fontSize: '0.65rem', color: 'var(--ec-muted)', marginTop: '-2px' }}>Cumulative units on hand</span>
                  </div>
                </div>
                <div className={ui.supervisorTrendLegendItem} title="Items that have been officially billed/invoiced">
                  <span className={ui.supervisorTrendLegendColor} style={{ backgroundColor: '#10b981' }} />
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--ec-text)' }}>Billed/Usage</span>
                    <span style={{ fontSize: '0.65rem', color: 'var(--ec-muted)', marginTop: '-2px' }}>Total recorded outflow</span>
                  </div>
                </div>
                <div className={ui.supervisorTrendLegendItem} title="New items added to stock via requisitions or intake">
                  <span className={ui.supervisorTrendLegendColor} style={{ backgroundColor: '#f59e0b' }} />
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--ec-text)' }}>Added</span>
                    <span style={{ fontSize: '0.65rem', color: 'var(--ec-muted)', marginTop: '-2px' }}>Inventory replenishment</span>
                  </div>
                </div>
              </div>
              <p className={ui.visuallyHidden}>{t('app.supervisor.usageTrendTitle')}</p>
              <div className={`${ui.analyticsChartGrid} ${ui.analyticsChartGridTall} ${ui.supervisorUsageChartGridClean}`}>
                {nTrend > 0 && (trendAreaDBalance || trendAreaDBilled || trendAreaDAdded) ? (
                  <div className={ui.lineChartPlot}>
                    <div className={ui.lineChartMain}>
                      <svg
                        ref={usageTrendSvgRef}
                        viewBox={`0 0 ${SUP_USAGE_TREND_VB_W} ${SUP_USAGE_TREND_VB_H}`}
                        className={ui.analyticsChartSvgTall}
                        preserveAspectRatio="none"
                        style={{ fontFamily: 'inherit' }}
                        onMouseMove={(e) => {
                          if (!nTrend || !tyTrendBalance.length) return;
                          const el = usageTrendSvgRef.current;
                          if (!el) return;
                          const r = el.getBoundingClientRect();
                          const px = e.clientX - r.left;
                          const w = r.width || 1;
                          const x = (px / w) * SUP_USAGE_TREND_VB_W;
                          let bestI = 0;
                          let bestD = Number.POSITIVE_INFINITY;
                          for (let i = 0; i < txTrend.length; i += 1) {
                            const d = Math.abs((txTrend[i] ?? 0) - x);
                            if (d < bestD) {
                              bestD = d;
                              bestI = i;
                            }
                          }
                          const h = el.clientHeight ?? 0;
                          const yBalance = tyTrendBalance[bestI] ?? 0;
                          const tooltipTopPx = h > 0 ? (yBalance / SUP_USAGE_TREND_VB_H) * h : null;
                          setHoveredPoint({
                            x: txTrend[bestI] ?? 0,
                            y: yBalance,
                            pctX: ((txTrend[bestI] ?? 0) / SUP_USAGE_TREND_VB_W) * 100,
                            label: trendSlots[bestI]?.label,
                            balance: trendBalance[bestI] ?? 0,
                            billed: trendBilled[bestI] ?? 0,
                            added: trendAdded[bestI] ?? 0,
                            tooltipTopPx,
                          });
                        }}
                        onMouseLeave={() => setHoveredPoint(null)}
                      >
                        <defs>
                          <linearGradient id={`${usageTrendGradId}-u`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--ec-chart-gradient-top)" />
                            <stop offset="100%" stopColor="var(--ec-chart-gradient-bottom)" />
                          </linearGradient>
                          <linearGradient id={`${usageTrendGradId}-b`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="rgba(16, 185, 129, 0.2)" />
                            <stop offset="100%" stopColor="rgba(16, 185, 129, 0)" />
                          </linearGradient>
                          <linearGradient id={`${usageTrendGradId}-a`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="rgba(245, 158, 11, 0.2)" />
                            <stop offset="100%" stopColor="rgba(245, 158, 11, 0)" />
                          </linearGradient>
                        </defs>
                        {trendSlots.map((_slot, i) => {
                          const tx = txTrend[i];
                          if (tx == null) return null;
                          return (
                            <g key={i}>
                              <line
                                x1={tx}
                                x2={tx}
                                y1={SUP_USAGE_TREND_Y_TOP}
                                y2={SUP_USAGE_TREND_Y_BOTTOM}
                                stroke="var(--ec-chart-grid)"
                                strokeWidth="0.5"
                                vectorEffect="non-scaling-stroke"
                              />
                            </g>
                          );
                        })}
                        {usageTrendYTicks.map((tk, i) => (
                          <g key={i}>
                            <line
                              key={tk.value}
                              x1={SUP_USAGE_TREND_PAD_X}
                              x2={SUP_USAGE_TREND_VB_W - SUP_USAGE_TREND_PAD_X}
                              y1={tk.y}
                              y2={tk.y}
                              stroke="var(--ec-chart-grid)"
                              strokeWidth="0.5"
                              vectorEffect="non-scaling-stroke"
                            />
                            <text
                              x={SUP_USAGE_TREND_PAD_X - 6}
                              y={tk.y}
                              textAnchor="end"
                              dominantBaseline="middle"
                              fontSize="10"
                              fill="var(--ec-text)"
                              style={{ 
                                fontWeight: 500, 
                                pointerEvents: 'none',
                                fontFamily: 'var(--ec-font-sans)',
                                letterSpacing: '-0.04em'
                              }}
                            >
                              {Math.round(tk.value).toLocaleString()}
                            </text>
                          </g>
                        ))}

                        <line
                          x1={usageTrendXMin}
                          y1={baseYTrend}
                          x2={usageTrendXMax}
                          y2={baseYTrend}
                          stroke="var(--ec-chart-axis)"
                          strokeWidth="0.55"
                          vectorEffect="non-scaling-stroke"
                        />

                        {/* Total Stock Series */}
                        <path d={trendAreaDBalance} fill={`url(#${usageTrendGradId}-u)`} />
                        <path
                          d={trendLineDBalance}
                          fill="none"
                          stroke="var(--ec-primary)"
                          strokeWidth="3"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />

                        {/* Billed Series */}
                        <path d={trendAreaDBilled} fill={`url(#${usageTrendGradId}-b)`} />
                        <path
                          d={trendLineDBilled}
                          fill="none"
                          stroke="#10b981"
                          strokeWidth="2.5"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />

                        {/* Added Series */}
                        <path d={trendAreaDAdded} fill={`url(#${usageTrendGradId}-a)`} />
                        <path
                          d={trendLineDAdded}
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="2.5"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                      {hoveredPoint && (
                        <div
                          className={ui.clerkChartTooltip}
                          style={{
                            left: `${hoveredPoint.pctX}%`,
                            ...(hoveredPoint.tooltipTopPx != null ? { top: `${hoveredPoint.tooltipTopPx}px` } : {}),
                            transform: 'translateX(-50%) translateY(-100%)',
                            marginTop: '-10px',
                            width: 'max-content',
                            padding: '0.6rem'
                          }}
                        >
                          <div className={ui.clerkChartTooltipLabel} style={{ marginBottom: '0.3rem', fontWeight: 800 }}>{hoveredPoint.label}</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.75rem' }}>
                            <div style={{ color: 'var(--ec-primary)', display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                              <span>Stock Balance:</span>
                              <strong>{Math.round(hoveredPoint.balance).toLocaleString()}</strong>
                            </div>
                            <div style={{ color: '#10b981', display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                              <span>Billed/Usage:</span>
                              <strong>{Math.round(hoveredPoint.billed).toLocaleString()}</strong>
                            </div>
                            <div style={{ color: '#f59e0b', display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                              <span>Added:</span>
                              <strong>{Math.round(hoveredPoint.added).toLocaleString()}</strong>
                            </div>
                          </div>
                        </div>
                      )}
                      <div className={ui.clerkChartXLabels} aria-hidden>
                        {trendSlots.map((slot, i) => (
                          <span
                            key={`xlab-${slot.startMs}-${i}`}
                            className={ui.clerkChartXLabel}
                            style={{ left: `${txTrend[i] ?? 0}%` }}
                          >
                            {slot.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className={ui.supervisorUsageEmptyChart}>{t('app.supervisor.usageNoTrend')}</p>
                )}
              </div>
            </div>
          </div>

          <div className={ui.supervisorUsageBarsSection}>
            <div className={ui.supervisorUsageTop10Block}>
              <div className={ui.supervisorUsageTop10Head}>
                <h3 className={ui.supervisorUsageTop10Title}>{t('app.supervisor.usageTop10Title')}</h3>
                <p className={ui.visuallyHidden}>{t('app.supervisor.usageTop10LeadSr')}</p>
              </div>
              <div className={`${ui.supervisorUsageToolbar} ${ui.supervisorUsageTop10Toolbar}`} role="search">
                <InventoryFilterSelect
                  value={top10Period}
                  onChange={setTop10Period}
                  options={[
                    { value: 'week', label: t('app.supervisor.usageTop10PeriodWeek') },
                    { value: 'm3', label: t('app.supervisor.usageTop10PeriodLast3m') },
                    { value: 'm6', label: t('app.supervisor.usageTop10PeriodLast6m') },
                    { value: 'm12', label: t('app.supervisor.usageTop10PeriodLast12m') },
                    ...top10CalendarMonthKeys.map((k) => ({
                      value: k,
                      label: formatYyyyMmMonthLabel(k, localeTag),
                    })),
                  ]}
                />
                <InventoryFilterSelect
                  value={top10Location}
                  onChange={setTop10Location}
                  options={[
                    { value: 'all', label: t('app.supervisor.usageAllLocations') },
                    ...usageLocations.map((loc) => ({ value: loc, label: loc })),
                  ]}
                />
                <InventoryFilterSelect
                  value={top10Clerk}
                  onChange={setTop10Clerk}
                  options={[
                    { value: 'all', label: t('app.supervisor.usageAllClerks') },
                    ...clerkFilterOptions.map((cl) => ({
                      value: cl.id,
                      label: cl.fullName || cl.email,
                    })),
                  ]}
                />
                <InventoryFilterSelect
                  value={top10Kind}
                  onChange={setTop10Kind}
                  options={[
                    { value: 'all', label: language === 'kiny' ? 'Byose byakoreshejwe' : 'All Used & Billed' },
                    { value: 'bill', label: language === 'kiny' ? 'Ibyishyuwe gusa' : 'Most Billed' },
                    { value: 'usage', label: language === 'kiny' ? 'Ibyakoreshejwe gusa' : 'Clinical Usage' },
                  ]}
                />
                <ClearFiltersIconButton
                  title={t('app.supervisor.usageTop10Clear')}
                  onClick={() => {
                    setTop10Period('week');
                    setTop10Location('all');
                    setTop10Clerk('all');
                    setTop10Kind('all');
                  }}
                />
              </div>
              <p className={ui.visuallyHidden}>{t('app.supervisor.usageBarsTitle')}</p>
              {top10Used.length ? (
                <div className={ui.supervisorUsageRankRow} role="img" aria-label={t('app.supervisor.usageTop10Title')}>
                  {top10Used.map((entry, index) => {
                    const hPct = Math.min(100, (entry.quantity / top10BarMaxQty) * 100);
                    return (
                      <div key={`${entry.name}-${index}`} className={ui.supervisorUsageRankCell}>
                        <div className={ui.supervisorUsageRankBarWrap} aria-hidden>
                          <div
                            className={`${ui.supervisorUsageRankBar} ${index % 2 === 0 ? ui.supervisorUsageRankBarA : ui.supervisorUsageRankBarB}`}
                            style={{ height: `${hPct}%` }}
                          />
                        </div>
                        <p className={ui.supervisorUsageRankName} title={entry.name}>
                          {entry.name}
                        </p>
                        <p className={ui.supervisorUsageRankQty}>
                          {entry.quantity.toLocaleString()} {entry.unit}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className={ui.supervisorSectionMeta}>{t('app.supervisor.usageNoData')}</p>
              )}
            </div>
          </div>
        </section>

        <div className={ui.supervisorSideStack}>
          <section className={ui.supervisorActivityCard}>
            <h2 className={ui.supervisorSectionTitle}>{t('app.supervisor.usageLatestTitle')}</h2>
            <p className={ui.visuallyHidden}>{t('app.supervisor.usageLatestLeadSr')}</p>
            <div className={ui.supervisorActivityList}>
              {latestUsed.length ? (
                latestUsed.map((entry) => {
                  const stock = entry.itemId ? itemById[entry.itemId] : null;
                  const itemLabel = consumptionItemLabel(entry, itemById);
                  const sku = String(stock?.sku || '').trim();
                  const purpose = String(entry.purpose || '').trim();
                  const where = String(entry.location || stock?.location || entry.clerk?.location || '').trim();
                  const metaBits = [
                    `${formatDate(entry.createdAt)} at ${new Date(entry.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
                    consumptionKindLabel(entry),
                    where || null,
                    sku ? `SKU ${sku}` : null,
                    purpose || null,
                  ].filter(Boolean);
                  return (
                <article key={entry.id} className={ui.supervisorActivityRow}>
                  <span className={ui.supervisorAvatar}>{entry.clerk?.fullName?.slice(0, 2).toUpperCase() || 'CL'}</span>
                  <div>
                    <p className={ui.supervisorActivityTitle}>
                      <strong>{itemLabel}</strong>
                      {' — '}
                      {entry.clerk?.fullName || 'Clerk'} · {Math.abs(Number(entry.quantity || 0))}{' '}
                      {entry.unit || 'units'}
                    </p>
                    <p className={ui.supervisorActivityMeta}>
                      {metaBits.join(' · ')}
                    </p>
                  </div>
                </article>
                  );
                })
              ) : (
                <p className={ui.supervisorSectionMeta}>{t('app.supervisor.usageLatestEmpty')}</p>
              )}
            </div>
          </section>

          <section className={ui.supervisorAlertCard}>
            <h2 className={ui.supervisorSectionTitle}>Critical Alerts</h2>
            <div className={ui.supervisorAlertList}>
              {criticalAlerts.map((alert) => (
                <article key={alert.id} className={ui.supervisorAlertRow}>
                  <p className={ui.supervisorAlertTitle}>{alert.title}</p>
                  <p className={ui.supervisorAlertMeta}>{alert.body}</p>
                </article>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
});

export function SupervisorClerksManagement() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { state, inviteWorkspaceUser, updateWorkspaceUser, deleteWorkspaceUser } = usePortalData();
  const { showFlash, FlashBanner } = useFlash();
  const navigate = useNavigate();
  const location = useLocation();
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [viewingClerk, setViewingClerk] = useState<PortalUser | null>(null);
  const [editingClerk, setEditingClerk] = useState<PortalUser | null>(null);
  const [deletingClerk, setDeletingClerk] = useState<PortalUser | null>(null);
  const [invitingClerk, setInvitingClerk] = useState(false); // Loading state
  const [updatingClerk, setUpdatingClerk] = useState(false); // Loading state for updates
  const [deletingClerkId, setDeletingClerkId] = useState<string | null>(null); // Loading state for deletes
  const [reportBusy, setReportBusy] = useState<string | null>(null);
  const [inviteForm, setInviteForm] = useState({
    email: '',
    fullName: '',
    role: 'clerk',
    jobTitle: '',
    phone: '',
    location: '',
    department: '',
  });
  const requests = state.requisitions;
  const seatLimit = planSeatLimit(state.company?.plan);
  const currentSeats = useMemo(
    () => countTeamSeats(state.users, state.company?.id),
    [state.users, state.company?.id]
  );
  const teamSeatsFull = seatLimit !== null && currentSeats >= seatLimit;

  useEffect(() => {
    if (!location.state?.openInvite) return;
    setShowInviteForm(true);
    requestAnimationFrame(() => {
      document.getElementById('supervisor-clerks-invite-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.state, location.pathname, navigate]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const clerkId = params.get('clerkId');
    if (clerkId) {
      const targetClerk = state.users.find((u) => u.id === clerkId && u.role === 'clerk');
      if (targetClerk) {
        setViewingClerk(targetClerk);
      }
      navigate(location.pathname, { replace: true });
    }
  }, [location.search, state.users, location.pathname, navigate]);

  useEffect(() => {
    function onOpenInvite() {
      setShowInviteForm(true);
      requestAnimationFrame(() => {
        document.getElementById('supervisor-clerks-invite-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    window.addEventListener('ecunga-supervisor-team-open-invite', onOpenInvite);
    return () => window.removeEventListener('ecunga-supervisor-team-open-invite', onOpenInvite);
  }, []);

  async function submitClerkInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setInvitingClerk(true); // Start loading
    try {
      const data = await inviteWorkspaceUser(inviteForm);
      if (data?.inviteEmailSent && data?.inviteEmailKind === 'otp') {
        showFlash(t('app.supervisor.teamInviteSuccessOtp'), 'ok');
      } else if (data?.inviteEmailSent && data?.inviteEmailKind === 'temporary_password') {
        showFlash(t('app.supervisor.teamInviteSuccessTempPasswordEmail'), 'ok');
      } else if (data?.temporaryPassword) {
        showFlash(t('app.supervisor.teamInviteSuccessTempPasswordManual', { password: data.temporaryPassword }), 'ok');
      }
      setInviteForm({ email: '', fullName: '', role: 'clerk', jobTitle: '', phone: '', location: '', department: '' });
      setShowInviteForm(false);
    } catch (err) {
      showFlash((err instanceof Error && err.message) || t('app.supervisor.teamInviteError'), 'error');
    } finally {
      setInvitingClerk(false); // End loading
    }
  }
  const clerkUsers = useMemo(() => state.users.filter((entry) => entry.role === 'clerk'), [state.users]);
  const allItems = state.stockItems;
  const allConsumptions = state.consumptions;

  const clerkSummaries = useMemo(() => {
    const usageIndex = usageByClerk(allConsumptions, state.users);
    return clerkUsers.map((clerk) => {
      const items = allItems.filter((item) => item.ownerId === clerk.id);
      const usage = usageIndex.filter((entry) => entry.clerkId === clerk.id);
      const requisitions = requests.filter((entry) => entry.clerkId === clerk.id);
      const totalUnits = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
      const measures = [...new Set(items.map((item) => item.unit).filter(Boolean))].slice(0, 3).join(', ');
      const lowStock = items.filter((item) => Number(item.quantity || 0) <= Number(item.minThreshold || 0)).length;
      const unitTags = [...new Set(items.map((item) => item.unit).filter(Boolean))].slice(0, 4);
      return {
        clerk,
        items: items.length,
        totalUnits,
        measures,
        unitTags,
        lowStock,
        pending: requisitions.filter((entry) => entry.status === 'submitted').length,
        latestUsage: usage[0],
        okSkus: Math.max(0, items.length - lowStock),
      };
    });
  }, [clerkUsers, allItems, allConsumptions, state.users, requests]);

  async function downloadMonthlyReport() {
    if (reportBusy) return;
    setReportBusy('monthly');
    try {
      const hdr = buildExcelHeader({ title: 'Monthly Clerk Report', companyName: state.company?.name });
      const headers = ['Clerk', 'Role', 'Phone', 'Location', 'Tracked items', 'Total units', 'Measures', 'Low stock', 'Pending approvals'];
      const rows = clerkSummaries.map((entry) => [
        entry.clerk.fullName,
        entry.clerk.jobTitle || entry.clerk.team || '',
        entry.clerk.phone || '',
        entry.clerk.location,
        entry.items,
        entry.totalUnits,
        entry.measures || 'units',
        entry.lowStock,
        entry.pending,
      ]);
      await Promise.resolve();
      downloadAoAAsXlsx('supervisor-monthly-clerk-report', [...hdr, headers, ...rows], 'Monthly summary');
    } finally {
      setReportBusy(null);
    }
  }

  async function downloadClerkMonthlyReport(clerk: PortalUser) {
    if (reportBusy) return;
    setReportBusy(clerk.id);
    try {
      const monthKey = new Date().toISOString().slice(0, 7);
      const rows = buildClerkMonthlyCsvRows(clerk, state);
      await Promise.resolve();
      downloadAoAAsXlsx(`clerk-monthly-${sanitizeFilePart(clerk.fullName)}-${monthKey}`, rows, 'Clerk monthly');
    } finally {
      setReportBusy(null);
    }
  }

  return (
    <div className={ui.supervisorDash}>
      <FlashBanner />
      <div className={ui.supervisorDashTop}>
        <div>
          <h1 className={ui.supervisorDashTitle}>{t('app.supervisor.clerksTitle')}</h1>
          <p className={ui.visuallyHidden}>{t('app.supervisor.clerksPageLead')}</p>
        </div>
        <div className={ui.supervisorClerksTopActions}>
          <LoadingButton
            type="button"
            className={ui.supervisorReportBtn}
            loadingText={t('app.supervisor.clerksDownloadMonthlyLoading')}
            disabled={Boolean(reportBusy)}
            onClick={downloadMonthlyReport}
          >
            {t('app.supervisor.clerksDownloadMonthly')}
          </LoadingButton>
          <button
            type="button"
            className={ui.adminUsersAddBtn}
            onClick={() => setShowInviteForm((c) => !c)}
            disabled={teamSeatsFull}
            aria-expanded={showInviteForm}
            title={teamSeatsFull ? `Seat limit reached (${currentSeats}/${seatLimit}). Upgrade your plan to add more staff.` : undefined}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v14M5 12h14M19 7h-4M7 19v-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            {teamSeatsFull ? `Limit Reached (${currentSeats}/${seatLimit})` : t('app.supervisor.teamAddClerk')}
          </button>
        </div>
      </div>

      {teamSeatsFull && (
        <div role="alert" style={{
          display: 'flex', alignItems: 'flex-start', gap: '0.75rem',
          background: '#fff7ed', border: '1px solid #fed7aa',
          borderRadius: '10px', padding: '0.9rem 1.1rem', marginBottom: '1.25rem',
        }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#ea580c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: '1px' }}>
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
          <div>
            <p style={{ fontWeight: '700', fontSize: '0.875rem', color: '#9a3412', margin: 0 }}>
              Staff seat limit reached — {currentSeats} / {seatLimit} seats used
            </p>
            <p style={{ fontSize: '0.8rem', color: '#c2410c', margin: '0.2rem 0 0' }}>
              Your <strong>{String(state.company?.plan || 'essential').charAt(0).toUpperCase() + String(state.company?.plan || 'essential').slice(1)}</strong> plan allows up to {seatLimit} staff members.
              {seatLimit === 10 ? ' Upgrade to Professional (15 seats) or Enterprise (unlimited) to add more.' : ' Upgrade to Enterprise (unlimited seats) to add more.'}
              {' '}Contact your platform admin to upgrade.
            </p>
          </div>
        </div>
      )}

      {showInviteForm ? (
        <section id="supervisor-clerks-invite-section" className={ui.adminUsersInviteCard}>
          <div className={ui.adminCardHead}>
            <div>
              <h2 className={ui.adminUsersSectionTitle}>{t('app.supervisor.teamInviteTitleClerk')}</h2>
              <p className={ui.adminUsersSectionMeta}>{t('app.supervisor.teamInviteMetaClerk')}</p>
            </div>
          </div>
          <form onSubmit={submitClerkInvite} className={ui.adminUsersInviteForm}>
            <input
              className={ui.input}
              placeholder={t('app.supervisor.teamFieldEmail')}
              type="email"
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              required
              disabled={invitingClerk}
            />
            <input
              className={ui.input}
              placeholder={t('app.supervisor.teamFieldName')}
              value={inviteForm.fullName}
              onChange={(e) => setInviteForm({ ...inviteForm, fullName: e.target.value })}
              required
              disabled={invitingClerk}
            />
            <span className={ui.adminUsersSectionMeta} style={{ alignSelf: 'center', padding: '0 0.25rem' }}>
              {t('roles.clerk')}
            </span>
            <input
              className={ui.input}
              placeholder={t('accountPages.jobTitleLabel')}
              value={inviteForm.jobTitle}
              onChange={(e) => setInviteForm({ ...inviteForm, jobTitle: e.target.value })}
              required
              disabled={invitingClerk}
            />
            <input
              className={ui.input}
              type="tel"
              autoComplete="tel"
              placeholder={t('app.supervisor.teamFieldPhone')}
              value={inviteForm.phone}
              onChange={(e) => setInviteForm({ ...inviteForm, phone: e.target.value })}
              required
              disabled={invitingClerk}
            />
            <input
              className={ui.input}
              placeholder={t('app.supervisor.teamFieldLocation')}
              value={inviteForm.location}
              onChange={(e) => setInviteForm({ ...inviteForm, location: e.target.value })}
              required
              disabled={invitingClerk}
            />
            <input
              className={ui.input}
              placeholder={t('app.supervisor.teamFieldDepartment')}
              value={inviteForm.department}
              onChange={(e) => setInviteForm({ ...inviteForm, department: e.target.value })}
              required
              disabled={invitingClerk}
            />
            <button 
              type="submit" 
              className={ui.adminPrimaryBtn} 
              disabled={teamSeatsFull || invitingClerk}
              style={{
                gridColumn: '1 / -1', // Span all columns
                opacity: invitingClerk ? 0.7 : 1,
                cursor: invitingClerk ? 'not-allowed' : 'pointer',
                position: 'relative'
              }}
            >
              {invitingClerk ? (
                <>
                  <span style={{ opacity: 0.6 }}>Sending invite...</span>
                  <span style={{ 
                    marginLeft: '8px',
                    display: 'inline-block',
                    width: '14px',
                    height: '14px',
                    border: '2px solid currentColor',
                    borderRightColor: 'transparent',
                    borderRadius: '50%',
                    animation: 'spin 0.6s linear infinite'
                  }} />
                </>
              ) : (
                t('app.supervisor.teamSaveClerk')
              )}
            </button>
          </form>
        </section>
      ) : null}

      <SupervisorUserViewModal isOpen={Boolean(viewingClerk)} user={viewingClerk} onClose={() => setViewingClerk(null)} />
      <AdminUserEditModal
        isOpen={Boolean(editingClerk)}
        user={editingClerk}
        onClose={() => setEditingClerk(null)}
        onSave={async (patch) => {
          if (!editingClerk) return;
          setUpdatingClerk(true);
          try {
            await updateWorkspaceUser(editingClerk.id, patch);
            setEditingClerk(null);
            showFlash(t('app.supervisor.clerksCrudUpdated'), 'ok');
          } catch (err) {
            showFlash((err instanceof Error && err.message) || 'Unable to update user.', 'error');
          } finally {
            setUpdatingClerk(false);
          }
        }}
        isPlatformTenant={false}
        supervisorOperationalRoster
        isSaving={updatingClerk}
      />
      <AdminDeleteConfirmModal
        isOpen={Boolean(deletingClerk)}
        user={deletingClerk}
        onClose={() => setDeletingClerk(null)}
        onConfirm={async () => {
          if (!deletingClerk) return;
          if (deletingClerk.id === user?.id) {
            showFlash(t('app.supervisor.teamCannotDeleteSelf'), 'error');
            throw new Error('Cannot delete self');
          }
          setDeletingClerkId(deletingClerk.id);
          try {
            await deleteWorkspaceUser(deletingClerk.id);
            const name = deletingClerk.fullName || deletingClerk.email || 'Member';
            showFlash(t('app.supervisor.clerksCrudDeleted', { name }), 'ok');
            setDeletingClerk(null);
          } catch (err) {
            showFlash((err instanceof Error && err.message) || 'Unable to delete user.', 'error');
            throw err;
          } finally {
            setDeletingClerkId(null);
          }
        }}
        isDeleting={Boolean(deletingClerkId)}
      />

      <section className={ui.supervisorClerkCard}>
        <div className={ui.supervisorSectionHead}>
          <div>
            <h2 className={ui.supervisorSectionTitle}>{t('app.supervisor.clerksSectionTitle')}</h2>
            <p className={ui.visuallyHidden}>{t('app.supervisor.clerksSectionMeta')}</p>
          </div>
          <button
            type="button"
            className={ui.supervisorTextBtn}
            onClick={() => navigate('/app/supervisor/team')}
            aria-label={t('app.supervisor.clerksInviteTeam')}
            title={t('app.supervisor.clerksInviteTeam')}
          >
            →
          </button>
        </div>
        {clerkSummaries.length ? (
          <div className={ui.supervisorClerkGrid}>
            <div className={ui.supervisorClerkHeaderRow}>
              <span>No</span>
              <span>Names</span>
              <span>{t('app.supervisor.clerksTableRole')}</span>
              <span>Location</span>
              <span>{t('app.supervisor.clerksTablePhone')}</span>
              <span>Total items</span>
              <span>Actions</span>
            </div>
            {clerkSummaries.map((entry) => {
              const rowNumber = clerkSummaries.findIndex((x) => x.clerk.id === entry.clerk.id) + 1;
              return (
                <article key={entry.clerk.id} className={ui.supervisorClerkSummary}>
                  <div className={ui.supervisorClerkTableRow}>
                    <span>{rowNumber}</span>
                    <span>
                      {entry.clerk.fullName}
                      {!entry.clerk.isActive ? (
                        <span className={ui.supervisorClerkInactiveBadge}> ({t('app.supervisor.teamStatusInactive')})</span>
                      ) : null}
                    </span>
                    <span>{(entry.clerk.jobTitle || entry.clerk.team || '').trim() || '—'}</span>
                    <span>{entry.clerk.location || '—'}</span>
                    <span>{entry.clerk.phone || '—'}</span>
                    <span>{entry.items}</span>
                    <div className={ui.supervisorClerkActions}>
                      <button
                        type="button"
                        className={ui.supervisorClerkIconBtn}
                        onClick={() => setViewingClerk(entry.clerk)}
                        aria-label={t('app.supervisor.clerksCrudViewAria')}
                        title={t('app.supervisor.clerksCrudViewAria')}
                      >
                        <ClerkRowIcon kind="view" />
                      </button>
                      <button
                        type="button"
                        className={ui.supervisorClerkIconBtn}
                        onClick={() => setEditingClerk(entry.clerk)}
                        aria-label={t('app.supervisor.clerksCrudEditAria')}
                        title={t('app.supervisor.clerksCrudEditAria')}
                      >
                        <ClerkRowIcon kind="edit" />
                      </button>
                      <button
                        type="button"
                        className={ui.supervisorClerkIconBtn}
                        onClick={() => {
                          if (entry.clerk.id === user?.id) {
                            showFlash(t('app.supervisor.teamCannotDeleteSelf'), 'error');
                            return;
                          }
                          setDeletingClerk(entry.clerk);
                        }}
                        disabled={entry.clerk.id === user?.id}
                        aria-label={t('app.supervisor.clerksCrudDeleteAria')}
                        title={t('app.supervisor.clerksCrudDeleteAria')}
                      >
                        <ClerkRowIcon kind="delete" />
                      </button>
                      <button
                        type="button"
                        className={ui.supervisorClerkIconBtn}
                        onClick={() => downloadClerkMonthlyReport(entry.clerk)}
                        disabled={Boolean(reportBusy)}
                        aria-busy={reportBusy === entry.clerk.id}
                        aria-label={t('app.supervisor.clerksCardExcelAria')}
                        title={t('app.supervisor.clerksCardExcelAria')}
                      >
                        <ClerkRowIcon kind="download" />
                      </button>
                      <button
                        type="button"
                        className={ui.supervisorClerkIconBtn}
                        onClick={() =>
                          navigate(`/app/supervisor/visibility?clerk=${encodeURIComponent(entry.clerk.id)}`)
                        }
                        aria-label={t('app.supervisor.clerksCardInvAria')}
                        title={t('app.supervisor.clerksCardInvAria')}
                      >
                        <ClerkRowIcon kind="inventory" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className={ui.supervisorSectionMeta}>{t('app.supervisor.clerksEmpty')}</p>
        )}
      </section>
    </div>
  );
}

export const SupervisorVisibility = React.memo(function SupervisorVisibility() {
  const { t } = useI18n();
  const { showFlash } = useFlash();
  const { state, deleteStockItem, portalLoading, approveStockEditRequest, rejectStockEditRequest } = usePortalData();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const alertsOnly = searchParams.get('alerts') === '1';
  const clerkParam = String(searchParams.get('clerk') || '').trim();
  const clerkFilterUser = useMemo(() => {
    if (!clerkParam) return null;
    const u = state.users.find((x) => x.id === clerkParam);
    if (!u || u.role !== 'clerk') return null;
    return u;
  }, [clerkParam, state.users]);

  useEffect(() => {
    if (portalLoading) return;
    if (!clerkParam) return;
    if (clerkFilterUser) return;
    const next = new URLSearchParams(searchParams);
    next.delete('clerk');
    setSearchParams(next, { replace: true });
  }, [portalLoading, clerkParam, clerkFilterUser, searchParams, setSearchParams]);

  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [warehouse, setWarehouse] = useState('all');
  const [invSearch, setInvSearch] = useState('');
  const [selectedDetailItem, setSelectedDetailItem] = useState<StockItem | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState<StockItem | null>(null);
  /** Master-catalog row from "Recommended for …" — opens add modal with fields pre-filled (not edit-by-id). */
  const [addModalMasterPrefill, setAddModalMasterPrefill] = useState<MasterStockPrefill | null>(null);
  const [deletingItem, setDeletingItem] = useState<StockItem | null>(null);
  const shellInvSearch = useShellSearchQuery();
  const activeTab = searchParams.get('tab') || 'inventory';


  useEffect(() => {
    setCategory('all');
    setStatus('all');
    setWarehouse('all');
    setInvSearch('');
  }, [clerkParam]);

  const allRows = state.stockItems.map((item) => ({
    ...item,
    status: stockStatus(item),
  }));
  const scopeRows = useMemo(() => {
    if (!clerkFilterUser) return allRows;
    return allRows.filter((item) => item.ownerId === clerkFilterUser.id);
  }, [allRows, clerkFilterUser]);
  const categories = useMemo(() => {
    if (isHealthcareCompany(state.company)) return HEALTHCARE_STOCK_CATEGORIES;
    return [...new Set(scopeRows.map((item) => item.category).filter(Boolean))].sort();
  }, [state.company, scopeRows]);
  const warehouses = [...new Set(scopeRows.map((item) => item.location).filter(Boolean))];
  const invSearchTokens = [invSearch, shellInvSearch]
    .map((s) => String(s || '').trim().toLowerCase())
    .filter(Boolean);
  const filteredRows = scopeRows.filter((item) => {
    if (category !== 'all') {
      if (isHealthcareCompany(state.company)) {
        if (normalizeToHealthcareCategory(item.category) !== category) return false;
      } else if (item.category !== category) return false;
    }
    if (alertsOnly) {
      if (item.status !== 'Low stock' && item.status !== 'Out of stock') return false;
      if (status !== 'all' && item.status !== status) return false;
    } else if (status !== 'all' && item.status !== status) return false;
    if (warehouse !== 'all' && item.location !== warehouse) return false;
    const hay = `${item.name} ${item.sku || ''} ${item.category || ''}`.toLowerCase();
    if (invSearchTokens.length && !invSearchTokens.every((tok) => hay.includes(tok))) return false;
    return true;
  });
  const invPager = usePagedList(filteredRows, {
    resetKey: `${clerkParam}|${category}|${status}|${warehouse}|${invSearch}|${shellInvSearch}|${alertsOnly ? '1' : '0'}`,
  });
  const totalAssetUnits = scopeRows.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const totalLocations = warehouses.length;
  const unitMixSummary = useMemo(() => {
    const map = scopeRows.reduce((m, item) => {
      const u = item.unit || 'units';
      m.set(u, (m.get(u) || 0) + 1);
      return m;
    }, new Map());
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([u, c]) => `${c} line${c === 1 ? '' : 's'} in ${u}`)
      .slice(0, 6)
      .join(' · ');
  }, [scopeRows]);
  const lowStockRows = scopeRows
    .filter((item) => Number(item.quantity || 0) <= Number(item.minThreshold || 0))
    .sort((a, b) => Number(a.quantity || 0) - Number(b.quantity || 0));
  const predictiveItem = lowStockRows[0] || scopeRows[0];
  const recentActivity = [...state.activity].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 4);
  const pendingEdits = useMemo(() => (state.stockEditRequests || []).filter(r => r.status === 'pending'), [state.stockEditRequests]);


  const RECOMMENDATIONS_PAGE = 9;
  const recommendationIdsKey = useMemo(
    () => (state.masterStock || []).map((m) => m._id).join(','),
    [state.masterStock]
  );
  const [recSearch, setRecSearch] = useState('');
  const [recVisibleCount, setRecVisibleCount] = useState(RECOMMENDATIONS_PAGE);
  useEffect(() => {
    setRecVisibleCount(RECOMMENDATIONS_PAGE);
  }, [recommendationIdsKey, recSearch]);
  const recRawList = useMemo((): RecommendationItem[] => {
    const master = state.masterStock || [];
    const suppliers = (state.supplierCatalog || []).filter(c => c.listed);
    return [...master, ...suppliers];
  }, [state.masterStock, state.supplierCatalog]);

  const recList = useMemo(
    () => filterMasterRecommendations(recRawList, recSearch),
    [recRawList, recSearch]
  );
  const recTotal = recList.length;
  const recVisible = Math.min(recVisibleCount, recTotal);
  const recSlice = recList.slice(0, recVisible);
  const recCanMore = recVisible < recTotal;
  const recCanLess = recVisible > RECOMMENDATIONS_PAGE;

  function exportInventoryCsv() {
    const hdr = buildExcelHeader({ title: 'Inventory Overview', companyName: state.company?.name });
    const headers = ['SKU', 'Item', 'Category', 'Quantity', 'Unit', 'Max threshold', 'Status', 'Warehouse'];
    const rows = filteredRows.map((item) => [item.sku, item.name, item.category, item.quantity, item.unit, item.maxThreshold, item.status, item.location]);
    downloadAoAAsXlsx('supervisor-inventory-overview', [...hdr, headers, ...rows], 'Inventory');
  }

  function clearFilters() {
    setCategory('all');
    setStatus('all');
    setWarehouse('all');
    setInvSearch('');
    const next = new URLSearchParams(searchParams);
    next.delete('clerk');
    if (alertsOnly) next.delete('alerts');
    setSearchParams(next, { replace: true });
  }

  function clearClerkScope() {
    const next = new URLSearchParams(searchParams);
    next.delete('clerk');
    setSearchParams(next, { replace: true });
  }

  return (
    <div className={ui.supervisorInventoryBoard}>
      <ConfirmModal
        isOpen={Boolean(deletingItem)}
        title="Delete Item"
        message={`Permanently delete ${deletingItem?.name}?`}
        confirmText="Delete"
        onConfirm={async () => {
          if (!deletingItem) return;
          try {
            await deleteStockItem(deletingItem.id);
            if (selectedDetailItem?.id === deletingItem.id) setSelectedDetailItem(null);
          } catch (e) {
            showFlash((e instanceof Error && e.message) || 'Unable to delete item.', 'error');
            throw e;
          }
        }}
        onClose={() => setDeletingItem(null)}
      />
      <div className={ui.supervisorInventoryHeader}>
        <div>
          <h1 className={ui.supervisorInventoryTitle}>
            {clerkFilterUser ? t('app.supervisor.inventoryClerkTitle') : t('app.supervisor.inventoryTitle')}
          </h1>
          {clerkFilterUser ? (
            <p className={ui.supervisorInventoryLead}>
              {t('app.supervisor.inventoryClerkScopeLead', { name: clerkFilterUser.fullName || clerkFilterUser.email })}
            </p>
          ) : null}
          <p className={ui.supervisorInventoryLead} aria-hidden={Boolean(clerkFilterUser)}>
            {totalAssetUnits.toLocaleString()} u · {totalLocations} WH
          </p>
          <p className={ui.visuallyHidden}>
            {totalAssetUnits.toLocaleString()} total units across {totalLocations} warehouse locations.
            {unitMixSummary ? ` Unit mix: ${unitMixSummary}.` : ''}
          </p>
          {clerkFilterUser ? (
            <button type="button" className={ui.supervisorTextLink} onClick={clearClerkScope}>
              {t('app.supervisor.inventoryViewAll')}
            </button>
          ) : null}
        </div>
        <div className={ui.supervisorInventoryActions}>
          <button type="button" className={ui.inventoryDownloadBtn} onClick={exportInventoryCsv}>
            Export Excel
          </button>
          <button
            type="button"
            className={ui.supervisorInventoryPrimaryBtn}
            onClick={() => {
              setEditingItem(null);
              setAddModalMasterPrefill(null);
              setShowAddModal(true);
            }}
          >
            + Add New SKU
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className={ui.supervisorInventoryTabs} style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--ec-border, #e2e8f0)', marginBottom: '1.5rem', paddingBottom: '0.5rem' }}>
        <button
          type="button"
          onClick={() => {
            const next = new URLSearchParams(searchParams);
            next.set('tab', 'inventory');
            setSearchParams(next, { replace: true });
          }}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'inventory' ? '2px solid var(--ec-primary, #692751)' : 'none',
            color: activeTab === 'inventory' ? 'var(--ec-primary, #692751)' : 'var(--ec-muted, #64748b)',
            fontWeight: activeTab === 'inventory' ? '700' : '500',
            padding: '0.5rem 1rem',
            cursor: 'pointer',
            fontSize: '0.95rem',
          }}
        >
          Inventory List
        </button>
        <button
          type="button"
          onClick={() => {
            const next = new URLSearchParams(searchParams);
            next.set('tab', 'pending-edits');
            setSearchParams(next, { replace: true });
          }}
          style={{
            background: 'none',
            border: 'none',
            borderBottom: activeTab === 'pending-edits' ? '2px solid var(--ec-primary, #692751)' : 'none',
            color: activeTab === 'pending-edits' ? 'var(--ec-primary, #692751)' : 'var(--ec-muted, #64748b)',
            fontWeight: activeTab === 'pending-edits' ? '700' : '500',
            padding: '0.5rem 1rem',
            cursor: 'pointer',
            fontSize: '0.95rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          Pending Edits
          {pendingEdits.length > 0 && (
            <span style={{
              background: 'var(--ec-danger, #ef4444)',
              color: 'white',
              borderRadius: '9999px',
              padding: '0.1rem 0.4rem',
              fontSize: '0.75rem',
              fontWeight: 'bold',
            }}>
              {pendingEdits.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'inventory' ? (
        <>
        <div className={ui.supervisorInventoryFilters}>
          <div className={ui.supervisorInventoryFilterGrid}>

          <label className={ui.supervisorInventoryFilter}>
            <span className={ui.supervisorInventoryFilterLabel}>Search</span>
            <input
              type="search"
              className={ui.portalFilterSearch}
              placeholder="Name, SKU, category…"
              value={invSearch}
              onChange={(event) => {
                setInvSearch(event.target.value);
              }}
            />
          </label>
          <label className={ui.supervisorInventoryFilter}>
            <span className={ui.supervisorInventoryFilterLabel}>Category</span>
            <InventoryFilterSelect
              value={category}
              onChange={setCategory}
              options={[
                { value: 'all', label: 'All Categories' },
                ...categories.map((entry) => ({
                  value: entry,
                  label: categoryFilterOptionLabel(entry, state.company),
                })),
              ]}
            />
          </label>
          <label className={ui.supervisorInventoryFilter}>
            <span className={ui.supervisorInventoryFilterLabel}>Status</span>
            <InventoryFilterSelect
              value={status}
              onChange={setStatus}
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'In stock', label: 'In Stock' },
                { value: 'Low stock', label: 'Low Stock' },
                { value: 'Out of stock', label: 'Out of Stock' },
              ]}
            />
          </label>
          <label className={ui.supervisorInventoryFilter}>
            <span className={ui.supervisorInventoryFilterLabel}>Warehouse</span>
            <InventoryFilterSelect
              value={warehouse}
              onChange={setWarehouse}
              options={[
                { value: 'all', label: 'Global View' },
                ...warehouses.map((entry) => ({ value: entry, label: entry })),
              ]}
            />
          </label>
        </div>
        <div className={ui.supervisorInventoryFiltersActions}>
          <ClearFiltersIconButton className={ui.supervisorInventoryClearIcon} title={t('common.clearFiltersAria')} onClick={clearFilters} />
        </div>
      </div>

      <div className={ui.supervisorInventoryTable}>
        <div className={ui.supervisorInventoryGrid}>
          {['SKU', 'Item Name', 'Category', 'Stock Level', 'Status', 'Warehouse', 'Actions'].map((label) => (
            <span key={label} className={ui.supervisorInventoryTh}>
              {label}
            </span>
          ))}
          {invPager.pageSlice.map((item) => {
            const levelPct = Math.max(0, Math.min(100, (Number(item.quantity || 0) / Math.max(1, Number(item.maxThreshold || 1))) * 100));
            const statusClass =
              item.status === 'Out of stock'
                ? `${ui.inventoryStatusPill} ${ui.inventoryStatusBad}`
                : item.status === 'Low stock'
                  ? `${ui.inventoryStatusPill} ${ui.inventoryStatusWarn}`
                  : `${ui.inventoryStatusPill} ${ui.inventoryStatusOk}`;
            return (
              <Fragment key={item.id}>
                <div className={`${ui.supervisorInventorySku} ${ui.supervisorInventoryTd}`}>{item.sku}</div>
                <div className={`${ui.supervisorInventoryNameCell} ${ui.supervisorInventoryTd}`}>
                  <span className={ui.supervisorInventoryItemName}>{item.name}</span>
                  <span className={ui.supervisorInventoryItemMeta}>Warehouse: {item.location}</span>
                </div>
                <div className={ui.supervisorInventoryTd}>
                  <span className={ui.inventoryCategoryPill}>{categoryFilterOptionLabel(item.category, state.company)}</span>
                </div>
                <div className={`${ui.inventoryLevelCell} ${ui.supervisorInventoryLevelCell} ${ui.supervisorInventoryTd}`}>
                  <div className={ui.inventoryLevelNumbers}>
                    <strong>
                      {item.quantity} {item.unit || ''}
                    </strong>
                    <span>
                      min {item.minThreshold} · max {item.maxThreshold} {item.unit || ''} · {Math.round(levelPct)}%
                    </span>
                  </div>
                </div>
                <div className={ui.supervisorInventoryTd}>
                  <span className={statusClass}>{item.status}</span>
                </div>
                <div className={`${ui.supervisorInventoryWarehouse} ${ui.supervisorInventoryTd}`}>{item.location}</div>
                <div className={`${ui.supervisorInventoryActionCell} ${ui.supervisorInventoryTd}`}>
                  <button type="button" className={ui.supervisorInventoryActionBtn} onClick={() => navigate('/app/supervisor/approvals')}>
                    Restock
                  </button>
                  <button type="button" className={ui.supervisorInventoryActionBtnGhost} onClick={() => setSelectedDetailItem(item)}>
                    View
                  </button>
                  <button
                    type="button"
                    className={ui.supervisorInventoryActionBtnIcon}
                    title="Edit Item"
                    onClick={() => {
                      setEditingItem(item);
                      setAddModalMasterPrefill(null);
                      setShowAddModal(true);
                    }}
                  >
                    ✎
                  </button>
                  <button type="button" className={ui.supervisorInventoryActionBtnIcon} title="Delete Item" onClick={() => setDeletingItem(item)} style={{ color: '#ef4444' }}>
                    ✕
                  </button>
                </div>
              </Fragment>
            );
          })}
        </div>

        <StockItemDetailModal
          isOpen={Boolean(selectedDetailItem)}
          item={selectedDetailItem}
          onClose={() => setSelectedDetailItem(null)}
        />

        <AddItemModal
          isOpen={showAddModal}
          onClose={() => {
            setShowAddModal(false);
            setAddModalMasterPrefill(null);
          }}
          item={editingItem}
          prefillMaster={addModalMasterPrefill}
        />

        <ListPageControls
          className={ui.supervisorInventoryPager}
          variant="table"
          rangeFrom={invPager.rangeFrom}
          rangeTo={invPager.rangeTo}
          total={invPager.total}
          page={invPager.page}
          pageCount={invPager.pageCount}
          pagerNums={invPager.pagerNums}
          onPrev={invPager.goPrev}
          onNext={invPager.goNext}
          onSelectPage={invPager.setPage}
          canPrev={invPager.canPrev}
          canNext={invPager.canNext}
        />
      </div>

      <div className={ui.supervisorInventoryBottom}>
        <section className={ui.supervisorInsightCard}>
          <p className={ui.supervisorInsightEyebrow}>{t('app.supervisor.inventoryPredictiveEyebrow')}</p>
          <p className={ui.supervisorInsightText}>
            {lowStockRows.length > 0
              ? t('app.supervisor.inventoryPredictiveBodyLow', {
                  name: predictiveItem?.name || '—',
                  location: predictiveItem?.location || t('app.supervisor.inventoryPredictiveLocationUnknown'),
                })
              : t('app.supervisor.inventoryPredictiveBodyNone')}
          </p>
          <button type="button" className={ui.supervisorInsightBtn} onClick={() => navigate('/app/supervisor/approvals')}>
            {t('app.supervisor.inventoryPredictiveRestockBtn')}
          </button>
        </section>

        <aside className={ui.supervisorActivityRail}>
          <div className={ui.sectorRecommendations}>
            <h3 className={ui.sectorRecommendationsTitle}>Recommended for {state.company?.type || 'Healthcare'}</h3>
            {recRawList.length ? (
              <>
                <div className={ui.sectorRecommendationsSearchRow}>
                  <input
                    type="search"
                    className={ui.sectorRecommendationsSearch}
                    value={recSearch}
                    onChange={(e) => setRecSearch(e.target.value)}
                    placeholder={t('listings.recommendationsSearchPlaceholder')}
                    aria-label={t('listings.recommendationsSearchAria')}
                  />
                </div>
                {recTotal ? (
                  <>
                    <div className={ui.sectorRecommendationsRow}>
                      {recSlice.map((m) => (
                        <div key={m._id || m.id} className={ui.sectorRecommendationsCard}>
                          <div className={ui.sectorRecommendationsCardName}>{m.name}</div>
                          <div className={ui.sectorRecommendationsCardCat}>
                            {categoryFilterOptionLabel(m.category, state.company)}
                            {m.supplierId && (
                              <span style={{ marginLeft: '4px', opacity: 0.7, fontSize: '0.9em' }}>
                                · Supplier
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className={ui.sectorRecommendationsCardBtn}
                            onClick={() => {
                              setEditingItem(null);
                              setAddModalMasterPrefill(m);
                              setShowAddModal(true);
                            }}
                          >
                            Add to My Stock
                          </button>
                        </div>
                      ))}
                    </div>
                    {(recCanMore || recCanLess) && (
                      <div className={ui.sectorRecommendationsToggleRow}>
                        {recCanLess ? (
                          <button
                            type="button"
                            className={ui.sectorRecommendationsToggleBtn}
                            onClick={() =>
                              setRecVisibleCount((c) => Math.max(RECOMMENDATIONS_PAGE, c - RECOMMENDATIONS_PAGE))
                            }
                          >
                            {t('listings.viewLess')}
                          </button>
                        ) : null}
                        {recCanMore ? (
                          <button
                            type="button"
                            className={ui.sectorRecommendationsToggleBtn}
                            onClick={() =>
                              setRecVisibleCount((c) => Math.min(recTotal, c + RECOMMENDATIONS_PAGE))
                            }
                          >
                            {t('listings.viewMore')}
                          </button>
                        ) : null}
                      </div>
                    )}
                  </>
                ) : (
                  <p className={ui.sectorRecommendationsEmpty}>{t('listings.recommendationsNoMatches')}</p>
                )}
              </>
            ) : (
              <p className={ui.sectorRecommendationsEmpty}>No recommendations found for your sector yet.</p>
            )}
          </div>

          <p className={ui.supervisorActivityRailLabel}>Recent System Activity</p>
          <div className={ui.supervisorActivityRailList}>
            {recentActivity.map((entry) => (
              <article key={entry.id} className={ui.supervisorActivityRailRow}>
                <span className={ui.supervisorActivityDot} />
                <div>
                  <p className={ui.supervisorActivityRailTitle}>{describeActivityEntry(entry, t)}</p>
                  <p className={ui.supervisorActivityRailMeta}>
                    {entry.actorName} - {formatDate(entry.createdAt)}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </aside>
      </div>
        </>
      ) : (
        <>
        <div className={ui.supervisorPendingEditsSection} style={{ padding: '0 1rem' }}>
          <h2 className={ui.supervisorSectionTitle} style={{ marginBottom: '1.5rem', fontSize: '1.25rem', fontWeight: 'bold' }}>Pending Stock Edits</h2>
          {pendingEdits.length === 0 ? (
            <div className={ui.panel} style={{ padding: '3rem 2rem', textAlign: 'center', background: 'var(--ec-bg-light, #f8fafc)', border: '1px solid var(--ec-border, #e2e8f0)', borderRadius: '12px' }}>
              <p className={ui.panelSub} style={{ margin: 0, color: 'var(--ec-muted, #64748b)', fontSize: '0.95rem' }}>No pending stock edit requests found.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: '1.5rem', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))' }}>
              {pendingEdits.map((req) => (
                <div key={req.id} className={ui.panel} style={{ padding: '1.5rem', border: '1px solid var(--ec-border, #e2e8f0)', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '1rem', background: 'white', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.05)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--ec-border-light, #f1f5f9)', paddingBottom: '0.75rem' }}>
                    <div>
                      <h3 style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--ec-text, #1e293b)', margin: '0 0 0.25rem' }}>{req.stockItemName}</h3>
                      <p style={{ fontSize: '0.85rem', color: 'var(--ec-muted, #64748b)', margin: 0 }}>Requested by {req.requestedByName}</p>
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--ec-muted, #64748b)', fontWeight: '500' }}>
                      {new Date(req.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  
                  <div style={{ background: 'var(--ec-bg-light, #f8fafc)', padding: '1rem', borderRadius: '8px', fontSize: '0.9rem', border: '1px solid var(--ec-border-light, #f1f5f9)' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ borderBottom: '1.5px solid var(--ec-border, #e2e8f0)', textAlign: 'left', fontSize: '0.8rem', color: 'var(--ec-muted, #64748b)', fontWeight: 'bold' }}>
                          <th style={{ paddingBottom: '0.5rem' }}>Field</th>
                          <th style={{ paddingBottom: '0.5rem' }}>Current</th>
                          <th style={{ paddingBottom: '0.5rem' }}>New</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.keys(req.changedFields).map((field) => (
                          <tr key={field} style={{ borderBottom: '1px solid var(--ec-border-light, #f1f5f9)' }}>
                            <td style={{ padding: '0.5rem 0', fontWeight: '600', color: 'var(--ec-text, #1e293b)' }}>
                              {field === 'quantity' ? 'Quantity' : field === 'minThreshold' ? 'Min Threshold' : 'Max Threshold'}
                            </td>
                            {/* Edit-request values are the numbers the clerk entered (API data). */}
                            <td style={{ padding: '0.5rem 0', color: 'var(--ec-muted, #64748b)' }}>{req.previousValues[field] as ReactNode}</td>
                            <td style={{ padding: '0.5rem 0', color: 'var(--ec-primary, #692751)', fontWeight: 'bold' }}>{req.changedFields[field] as ReactNode}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <input
                      type="text"
                      placeholder="Add reviewer note (optional)..."
                      id={`reviewer-note-${req.id}`}
                      className={ui.supervisorApprovalInput}
                      style={{ width: '100%', fontSize: '0.85rem', padding: '0.5rem 0.75rem', borderRadius: '6px', border: '1px solid var(--ec-border, #e2e8f0)' }}
                    />
                    <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className={ui.supervisorRejectBtn}
                        style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', borderRadius: '6px', fontWeight: '600' }}
                        onClick={async () => {
                          const noteInput = document.getElementById(`reviewer-note-${req.id}`);
                          const note = noteInput instanceof HTMLInputElement ? noteInput.value : '';
                          try {
                            await rejectStockEditRequest(req.id, note);
                            showFlash('Stock edit request rejected.', 'warn');
                          } catch (e) {
                            showFlash((e instanceof Error && e.message) || 'Error rejecting request', 'error');
                          }
                        }}
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        className={ui.supervisorApproveBtn}
                        style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', borderRadius: '6px', fontWeight: '600' }}
                        onClick={async () => {
                          const noteInput = document.getElementById(`reviewer-note-${req.id}`);
                          const note = noteInput instanceof HTMLInputElement ? noteInput.value : '';
                          try {
                            await approveStockEditRequest(req.id, note);
                            showFlash('Stock edit request approved.', 'ok');
                          } catch (e) {
                            showFlash((e instanceof Error && e.message) || 'Error approving request', 'error');
                          }
                        }}
                      >
                        Approve
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        </>
      )}
    </div>
  );
});

interface StockItemDetailModalProps {
  isOpen: boolean;
  item: StockItem | null;
  onClose: () => void;
}

function StockItemDetailModal({ isOpen, item, onClose }: StockItemDetailModalProps) {
  if (!isOpen || !item) return null;

  const levelPct = Math.max(5, Math.min(100, (Number(item.quantity || 0) / Math.max(1, Number(item.maxThreshold || 100))) * 100));
  const isLow = Number(item.quantity || 0) <= Number(item.minThreshold || 0);

  return (
    <div className={ui.modalOverlay} role="dialog" aria-modal="true" onClick={onClose} style={{ zIndex: 1000 }}>
      <div className={ui.modalCard} style={{ maxWidth: '600px' }} onClick={(e) => e.stopPropagation()}>
        <div className={ui.modalHead}>
          <div>
            <h2 className={ui.modalTitle}>{item.name}</h2>
            <p className={ui.modalSubtitle}>SKU: {item.sku || 'N/A'} · {item.category}</p>
          </div>
          <button type="button" className={ui.modalClose} onClick={onClose}>×</button>
        </div>

        <div className={ui.modalBody} style={{ padding: '1.5rem' }}>
          <div className={ui.detailGrid} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
            <section>
              <h3 style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--ec-muted)', marginBottom: '0.5rem', fontWeight: 800 }}>Stock Level</h3>
              <div style={{ fontSize: '2.4rem', fontWeight: '900', color: isLow ? '#ef4444' : 'var(--ec-text)', letterSpacing: '-0.02em' }}>
                {item.quantity} <span style={{ fontSize: '1rem', fontWeight: '600', color: 'var(--ec-muted)' }}>{item.unit || 'units'}</span>
              </div>
              <div style={{ height: '10px', background: '#f1f5f9', borderRadius: '5px', marginTop: '1.2rem', overflow: 'hidden' }}>
                <div style={{ width: `${levelPct}%`, height: '100%', background: isLow ? 'linear-gradient(90deg, #ef4444, #f87171)' : 'linear-gradient(90deg, #22c55e, #4ade80)', borderRadius: '5px' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.6rem', fontSize: '0.8rem', fontWeight: '700', color: 'var(--ec-muted)' }}>
                <span>Min: {item.minThreshold}</span>
                <span>Max: {item.maxThreshold}</span>
              </div>
            </section>

            <section style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div>
                <h4 style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'var(--ec-muted)', margin: 0, fontWeight: 800 }}>Warehouse Location</h4>
                <p style={{ margin: '0.35rem 0 0', fontWeight: '700', fontSize: '0.95rem' }}>{item.location || 'Main Store'}</p>
              </div>
              <div>
                <h4 style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'var(--ec-muted)', margin: 0, fontWeight: 800 }}>Batch & Traceability</h4>
                <p style={{ margin: '0.35rem 0 0', fontWeight: '700', fontSize: '0.95rem' }}>{item.batchNumber || 'BN-8829-X'}</p>
              </div>
              <div>
                <h4 style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'var(--ec-muted)', margin: 0, fontWeight: 800 }}>Expiry Status</h4>
                <p style={{ margin: '0.35rem 0 0', fontWeight: '700', fontSize: '0.95rem', color: item.expiryDate ? '#ef4444' : 'var(--ec-text)' }}>
                  {item.expiryDate ? new Date(item.expiryDate).toLocaleDateString(undefined, { dateStyle: 'long' }) : 'No expiry date set'}
                </p>
              </div>
            </section>
          </div>

          <div style={{ marginTop: '2.5rem', padding: '1.25rem', background: 'linear-gradient(145deg, #f8fafc, #f1f5f9)', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
            <h4 style={{ fontSize: '0.8rem', fontWeight: '900', marginBottom: '1rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Inventory Log Summary</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <li style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600 }}>Stock registered initially</span>
                <span style={{ color: 'var(--ec-muted)', fontSize: '0.75rem' }}>2 days ago</span>
              </li>
              <li style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600 }}>Threshold calibration</span>
                <span style={{ color: 'var(--ec-muted)', fontSize: '0.75rem' }}>1 week ago</span>
              </li>
              <li style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600 }}>System audit performed</span>
                <span style={{ color: 'var(--ec-muted)', fontSize: '0.75rem' }}>2 weeks ago</span>
              </li>
            </ul>
          </div>
        </div>

        <div className={ui.modalActions} style={{ background: '#f8fafc', borderTop: '1px solid #e2e8f0', padding: '1.25rem 1.5rem' }}>
          <button type="button" className={ui.modalSecondaryBtn} onClick={onClose}>Close Details</button>
          <button type="button" className={ui.materialsSubmitBtn} onClick={() => {
            onClose();
            window.dispatchEvent(new CustomEvent('ecunga-open-add-item-modal', { detail: { item } }));
          }}>
            Edit Details
          </button>
        </div>
      </div>
    </div>
  );
}

export function SupervisorApprovals() {
  const { t } = useI18n();
  const { showFlash } = useFlash();
  const { state, reviewRequisition } = usePortalData();
  const navigate = useNavigate();
  const [note, setNote] = useState<Record<string, string>>({});
  const [selectedSupplierId, setSelectedSupplierId] = useState<Record<string, string>>({});
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSubmittingId, setReviewSubmittingId] = useState<string | null>(null);
  const [supplierErrorId, setSupplierErrorId] = useState<string | null>(null);
  const [filter, setFilter] = useState('pending');
  const [locFilter, setLocFilter] = useState('all');
  const [reqSearch, setReqSearch] = useState('');
  const [pdfPreviewReq, setPdfPreviewReq] = useState<LegacyRequisition | null>(null);
  const approvalInvoices: readonly LegacyInvoice[] = state.invoices || [];
  const shellReqSearch = useShellSearchQuery();
  const approvalLocations = useMemo(
    () => [...new Set(state.requisitions.map((r) => r.location).filter(Boolean))].sort(),
    [state.requisitions]
  );
  const searchTokens = useMemo(
    () => approvalSearchTokensFromInputs(reqSearch, shellReqSearch),
    [reqSearch, shellReqSearch]
  );
  const requests = useMemo((): LegacyRequisition[] => {
    const base =
      filter === 'pending'
        ? state.requisitions.filter((entry) => isAwaitingSupervisorApproval(entry.status))
        : filter === 'submitted'
          ? state.requisitions.filter((entry) => isSentToSupplierWorkflow(entry.status))
          : filter === 'rejected'
            ? state.requisitions.filter((entry) => isRejectedRequisition(entry.status))
            : state.requisitions;
    return base.filter((entry) => {
      if (locFilter !== 'all' && entry.location !== locFilter) return false;
      return requisitionMatchesApprovalSearch(entry, searchTokens);
    });
  }, [state.requisitions, filter, locFilter, searchTokens]);
  const sortedRequests = useMemo(
    () => [...requests].sort((a, b) => new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime()),
    [requests]
  );
  const approvalReqPager = usePagedList(sortedRequests, { resetKey: `${filter}|${locFilter}|${reqSearch}|${shellReqSearch}` });
  const pendingCount = state.requisitions.filter((entry) => isAwaitingSupervisorApproval(entry.status)).length;
  const submittedPipelineCount = state.requisitions.filter((entry) => isSentToSupplierWorkflow(entry.status)).length;
  const rejectedCount = state.requisitions.filter((entry) => isRejectedRequisition(entry.status)).length;
  const approvalHistory = [...state.activity]
    .filter((entry) => ['stock.request.approved', 'stock.request.created', 'workflow.closed'].includes(entry.action))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 3);
  const healthPct = Math.max(
    80,
    Math.round(
      (state.stockItems.filter((item) => Number(item.quantity || 0) > Number(item.minThreshold || 0)).length / Math.max(1, state.stockItems.length)) * 100
    )
  );

  /** Only supplier user accounts linked to this workspace (Suppliers page), not the public marketplace directory. */
  const linkedWorkspaceSuppliers = useMemo(() => {
    return state.users
      .filter((u) => u.role === 'supplier' && u.isActive)
      .map((u) => ({
        id: u.id,
        companyName: u.companyName || u.fullName || u.email || 'Supplier',
      }))
      .sort((a, b) => a.companyName.localeCompare(b.companyName, undefined, { sensitivity: 'base' }));
  }, [state.users]);

  async function review(id: string, decision: 'approved' | 'rejected') {
    setReviewError(null);
    setSupplierErrorId(null);
    setReviewSubmittingId(id);

    showFlash(
      decision === 'approved' ? t('app.supervisor.approvalToastSubmittingApprove') : t('app.supervisor.approvalToastSubmittingReject'),
      'loading'
    );
    try {
      await reviewRequisition(id, decision, note[id] || '', selectedSupplierId[id]);
      if (decision === 'approved') {
        setFilter('submitted');
        showFlash(t('app.supervisor.approvalToastApproved'), 'ok');
      } else if (decision === 'rejected') {
        setFilter('rejected');
        showFlash(t('app.supervisor.approvalToastRejected'), 'warn');
      }
    } catch (e) {
      const msg = (e instanceof Error && e.message) || t('app.supervisor.approvalToastError');
      setReviewError(msg);
      showFlash(msg, 'error');
    } finally {
      setReviewSubmittingId(null);
    }
  }

  return (
    <div className={ui.supervisorApprovalBoard}>
      {reviewError ? (
        <div className={ui.panel} style={{ marginBottom: '1rem' }}>
          <p className={ui.panelSub}>{reviewError}</p>
          <button
            type="button"
            className={ui.supervisorTextBtn}
            onClick={() => {
              setReviewError(null);
              setSupplierErrorId(null);
            }}
          >
            {t('app.supervisor.approvalDismiss')}
          </button>
        </div>
      ) : null}
      <div className={ui.supervisorApprovalTop}>
        <div>
          <p className={ui.supervisorApprovalEyebrow}>{t('app.supervisor.approvalEyebrow')}</p>
          <h1 className={ui.supervisorApprovalTitle}>{t('app.supervisor.approvalTitle')}</h1>
          <p className={ui.supervisorApprovalLead}>{t('app.supervisor.approvalPageLead')}</p>
        </div>
        <div className={ui.supervisorApprovalStatRow}>
          <article className={ui.supervisorApprovalStat}>
            <span className={ui.supervisorApprovalStatLabel}>{t('app.supervisor.approvalStatPending')}</span>
            <strong className={ui.supervisorApprovalStatValue}>{String(pendingCount).padStart(2, '0')}</strong>
          </article>
          <article className={ui.supervisorApprovalStat}>
            <span className={ui.supervisorApprovalStatLabel}>{t('app.supervisor.approvalStatWithSupplier')}</span>
            <strong className={ui.supervisorApprovalStatValue}>{String(submittedPipelineCount).padStart(2, '0')}</strong>
          </article>
          <article className={ui.supervisorApprovalStat}>
            <span className={ui.supervisorApprovalStatLabel}>{t('app.supervisor.approvalStatRejected')}</span>
            <strong className={ui.supervisorApprovalStatValue}>{String(rejectedCount).padStart(2, '0')}</strong>
          </article>
        </div>
      </div>

      <div className={ui.toolbar}>
        <div className={ui.segmented}>
          {(
            [
              ['pending', t('app.supervisor.approvalFilterPending')],
              ['submitted', t('app.supervisor.approvalFilterSubmitted')],
              ['rejected', t('app.supervisor.approvalFilterRejected')],
              ['all', t('app.supervisor.approvalFilterAll')],
            ]
          ).map(([value, label]) => (
            <button key={value} type="button" className={filter === value ? ui.segBtnActive : ui.segBtn} onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={ui.portalFilterBar} role="search">
        <label className={ui.portalFilterField}>
          <span className={ui.portalFilterLabel}>{t('app.supervisor.approvalLocationLabel')}</span>
          <InventoryFilterSelect
            value={locFilter}
            onChange={setLocFilter}
            options={[
              { value: 'all', label: t('app.supervisor.approvalLocationAll') },
              ...approvalLocations.map((loc) => ({ value: loc, label: loc })),
            ]}
          />
        </label>
        <label className={ui.portalFilterField} style={{ flex: '1 1 14rem', maxWidth: '24rem' }}>
          <span className={ui.portalFilterLabel}>{t('app.supervisor.approvalSearchLabel')}</span>
          <input
            className={ui.portalFilterSearch}
            placeholder={t('app.supervisor.approvalSearchPh')}
            value={reqSearch}
            onChange={(e) => setReqSearch(e.target.value)}
          />
        </label>
        <ClearFiltersIconButton
          title={t('common.clearFiltersAria')}
          onClick={() => {
            setLocFilter('all');
            setReqSearch('');
          }}
        />
        <span className={ui.portalFilterMeta}>{t('app.supervisor.approvalInView', { n: requests.length })}</span>
      </div>

      <div className={ui.supervisorApprovalGrid}>
        <section className={ui.supervisorApprovalList}>
          {sortedRequests.length ? (
            approvalReqPager.pageSlice.map((request, index) => {
              const isSubmitting = reviewSubmittingId === request.id;
              const linkedInv = approvalInvoices.find(
                (i) => String(i.requisitionId || i.stockRequestId) === String(request.id)
              );
              const supportingDocUrl = resolvePortalDocumentUrl(
                linkedInv?.attachmentUrl || request.attachmentUrl || request.supportingDocumentUrl
              );
              const finalInvoiceUrl = resolvePortalDocumentUrl(linkedInv?.finalInvoiceUrl);
              const deliveryNoteUrl = resolvePortalDocumentUrl(linkedInv?.deliveryNoteUrl || request.deliveryNote);
              const lineCount = request.lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0);
              const primaryLine = request.lines[0];
              const priorityTone =
                request.priority === 'critical' || request.priority === 'high'
                  ? ui.supervisorApprovalPriorityHot
                  : request.priority === 'normal'
                    ? ui.supervisorApprovalPriorityWarm
                    : ui.supervisorApprovalPriorityCool;
              const clerkJustification = String(request.clerkJustification || '').trim();
              const quoteIsFromClerk = Boolean(clerkJustification);
              const quoteBody = quoteIsFromClerk
                ? clerkJustification
                : request.status === 'submitted'
                  ? t('app.supervisor.approvalCardNoteFallback', {
                      desc: primaryLine?.description || t('app.supervisor.approvalCardDescFallback'),
                      location: request.location || '—',
                      count: request.lines.length,
                    })
                  : String(request.supervisorNote || '').trim() ||
                    t('app.supervisor.approvalCardNoteFallback', {
                      desc: primaryLine?.description || t('app.supervisor.approvalCardDescFallback'),
                      location: request.location || '—',
                      count: request.lines.length,
                    });

              return (
                <article key={request.id} className={ui.supervisorApprovalCard}>
                  <div className={ui.supervisorApprovalIconWrap}>
                    <span className={ui.iconTile}>
                      <SupervisorIcon kind={index % 2 === 0 ? 'approval' : 'overview'} />
                    </span>
                  </div>
                  <div className={ui.supervisorApprovalBody}>
                    <div className={ui.supervisorApprovalHead}>
                      <div>
                        <div className={ui.supervisorApprovalTitleRow}>
                          <h2 className={ui.supervisorApprovalCardTitle}>{request.title}</h2>
                          <button
                            type="button"
                            className={`${ui.supervisorApprovalRequestId} ${ui.supervisorApprovalRequestIdBtn}`}
                            title={`${t('app.supervisor.approvalRequestIdLabel')}: ${request.id}`}
                            aria-label={t('app.supervisor.approvalRequestIdViewPdfAria', { id: request.id })}
                            onClick={() => setPdfPreviewReq(request)}
                          >
                            {request.id}
                          </button>
                          <span className={`${ui.supervisorApprovalPriority} ${priorityTone}`}>{request.priority}</span>
                        </div>
                        <div className={ui.supervisorApprovalMeta}>
                          <span>{request.clerkName}</span>
                          {request.requestingDepartment ? <span>{request.requestingDepartment}</span> : null}
                          <span>{formatDate(request.requestedAt)}</span>
                          <span>
                            {lineCount} {primaryLine?.unit || 'units'}
                          </span>
                        </div>
                      </div>
                      <StatusBadge status={workflowLabel(request.status)} />
                    </div>

                    <div className={ui.supervisorApprovalQuote}>
                      {quoteIsFromClerk ? (
                        <p className={ui.supervisorApprovalQuoteLabel}>{t('app.supervisor.approvalCardClerkNoteLabel')}</p>
                      ) : null}
                      <p className={ui.supervisorApprovalText}>
                        &ldquo;{quoteBody}&rdquo;
                      </p>
                    </div>

                    <div className={ui.supervisorApprovalFoot}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
                        <button type="button" className={ui.supervisorApprovalLink} onClick={() => setPdfPreviewReq(request)}>
                          {t('app.supervisor.approvalViewPdfLink')}
                        </button>
                        {supportingDocUrl ? (
                          <button
                            type="button"
                            className={ui.supervisorApprovalLink}
                            title="Open supporting document in new tab"
                            onClick={() => {
                              const href = /^https?:\/\//i.test(supportingDocUrl) ? supportingDocUrl : supportingDocUrl.startsWith('/') ? supportingDocUrl : `/${supportingDocUrl}`;
                              window.open(href, '_blank', 'noopener,noreferrer');
                            }}
                          >
                            📄 {request.status === 'approvedExternal' ? 'View External Approval Doc' : t('app.supervisor.approvalViewSupplierProformaLink')}
                          </button>
                        ) : null}
                        {finalInvoiceUrl ? (
                          <button
                            type="button"
                            className={ui.supervisorApprovalLink}
                            title="Open final invoice document in new tab"
                            onClick={() => {
                              const href = /^https?:\/\//i.test(finalInvoiceUrl) ? finalInvoiceUrl : finalInvoiceUrl.startsWith('/') ? finalInvoiceUrl : `/${finalInvoiceUrl}`;
                              window.open(href, '_blank', 'noopener,noreferrer');
                            }}
                          >
                            🧾 View Invoice Doc
                          </button>
                        ) : null}
                        {deliveryNoteUrl ? (
                          <button
                            type="button"
                            className={ui.supervisorApprovalLink}
                            title="Open delivery note in new tab"
                            onClick={() => {
                              const href = /^https?:\/\//i.test(deliveryNoteUrl) ? deliveryNoteUrl : deliveryNoteUrl.startsWith('/') ? deliveryNoteUrl : `/${deliveryNoteUrl}`;
                              window.open(href, '_blank', 'noopener,noreferrer');
                            }}
                          >
                            📦 View Delivery Note
                          </button>
                        ) : null}
                        <button type="button" className={ui.supervisorApprovalLink} onClick={() => navigate('/app/supervisor/invoices')}>
                          {t('app.supervisor.approvalViewJustification')}
                        </button>
                      </div>
                      {request.status === 'submitted' ? (
                        <div className={ui.supervisorApprovalActions}>
                          <div className={ui.supervisorApprovalFormRow}>
                            <div className={ui.supervisorApprovalSelectCol}>
                              <InventoryFilterSelect
                                disabled={isSubmitting}
                                value={selectedSupplierId[request.id] || ''}
                                onChange={(v) => {
                                  setSelectedSupplierId({ ...selectedSupplierId, [request.id]: v });
                                  if (v && supplierErrorId === request.id) setSupplierErrorId(null);
                                }}
                                options={[
                                  {
                                    value: '',
                                    label: 'No Portal Supplier (Clerk handles docs)',
                                  },
                                  ...linkedWorkspaceSuppliers.map((s) => ({ value: s.id, label: s.companyName })),
                                ]}
                              />
                              {supplierErrorId === request.id ? (
                                <p id={`approval-supplier-err-${request.id}`} className={ui.supervisorApprovalFieldError} role="alert">
                                  {t('app.supervisor.approvalSupplierRequired')}
                                </p>
                              ) : null}
                            </div>

                            <input
                              className={`${ui.supervisorApprovalInput} ${ui.supervisorApprovalNoteInput}`}
                              placeholder={t('app.supervisor.approvalSupervisorNotePh')}
                              disabled={isSubmitting}
                              value={note[request.id] || ''}
                              onChange={(event) => setNote({ ...note, [request.id]: event.target.value })}
                            />
                          </div>
                          <button
                            type="button"
                            className={ui.supervisorRejectBtn}
                            disabled={isSubmitting}
                            onClick={() => review(request.id, 'rejected')}
                          >
                            {isSubmitting ? (
                              <span className={ui.supervisorApprovalBtnInner}>
                                <span className={ui.supervisorApprovalSpinner} aria-hidden />
                                {t('app.supervisor.approvalActionWorking')}
                              </span>
                            ) : (
                              t('app.supervisor.approvalReject')
                            )}
                          </button>
                          <button
                            type="button"
                            className={ui.supervisorApproveBtn}
                            disabled={isSubmitting}
                            onClick={() => review(request.id, 'approved')}
                          >
                            {isSubmitting ? (
                              <span className={ui.supervisorApprovalBtnInner}>
                                <span className={ui.supervisorApprovalSpinner} aria-hidden />
                                {t('app.supervisor.approvalActionWorking')}
                              </span>
                            ) : (
                              t('app.supervisor.approvalApprove')
                            )}
                          </button>
                        </div>
                      ) : request.status === 'rejected' ? (
                        <div className={ui.supervisorApprovalRejectedBox}>
                          <p className={ui.supervisorApprovalRejectedLabel}>{t('app.supervisor.approvalRejectionReasonLabel')}</p>
                          <p className={ui.supervisorApprovalRejectedReason}>
                            {String(request.supervisorNote || '').trim() || t('app.supervisor.approvalRejectionNoNote')}
                          </p>
                        </div>
                      ) : (
                        <div className={ui.supervisorReviewedNote}>
                          {String(request.supplierName || '').trim()
                            ? t('app.supervisor.approvalRoutedWithSupplier', {
                                supplier: String(request.supplierName).trim(),
                              })
                            : request.supervisorNote || t('app.supervisor.approvalReviewedNote')}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          ) : (
            <div className={ui.panel}>
              <h2 className={ui.panelTitle}>{t('app.supervisor.approvalEmptyTitle')}</h2>
              <p className={ui.panelSub}>{t('app.supervisor.approvalEmptySub')}</p>
              <p className={ui.visuallyHidden}>{t('app.supervisor.approvalQueueClearSr')}</p>
            </div>
          )}
          <ListPageControls
            variant="feed"
            rangeFrom={approvalReqPager.rangeFrom}
            rangeTo={approvalReqPager.rangeTo}
            total={approvalReqPager.total}
            page={approvalReqPager.page}
            pageCount={approvalReqPager.pageCount}
            pagerNums={approvalReqPager.pagerNums}
            onPrev={approvalReqPager.goPrev}
            onNext={approvalReqPager.goNext}
            onSelectPage={approvalReqPager.setPage}
            canPrev={approvalReqPager.canPrev}
            canNext={approvalReqPager.canNext}
          />
        </section>

        <aside className={ui.supervisorApprovalRail}>
          <section className={ui.supervisorApprovalInsight}>
            <h2 className={ui.supervisorApprovalRailTitle}>{t('cungaAi.approvalInsightsRail')}</h2>
            
            <button type="button" className={ui.supervisorApprovalInsightBtn} onClick={() => navigate('/app/supervisor/reports')}>
              {t('app.supervisor.approvalViewOptimization')}
            </button>
          </section>

          <section className={ui.supervisorApprovalHistory}>
            <h2 className={ui.supervisorApprovalRailTitle}>{t('app.supervisor.approvalHistoryTitle')}</h2>
            <div className={ui.supervisorApprovalHistoryList}>
              {approvalHistory.map((entry) => (
                <article key={entry.id} className={ui.supervisorApprovalHistoryRow}>
                  <span className={ui.supervisorApprovalHistoryBar} />
                  <div>
                    <p className={ui.supervisorApprovalHistoryTitle}>{describeActivityEntry(entry, t)}</p>
                    <p className={ui.supervisorApprovalHistoryMeta}>
                      {entry.actorName} · {formatDate(entry.createdAt)}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className={ui.supervisorApprovalHealth}>
            <p className={ui.supervisorApprovalHealthLabel}>{t('app.supervisor.approvalHealthLabel')}</p>
            <strong className={ui.supervisorApprovalHealthValue}>{t('app.supervisor.approvalHealthStable', { pct: healthPct })}</strong>
          </section>
        </aside>
      </div>

      <RequisitionPdfModal
        isOpen={!!pdfPreviewReq}
        req={pdfPreviewReq}
        onClose={() => setPdfPreviewReq(null)}
        onDownload={downloadRequisitionPdf}
        users={state.users}
        company={state.company}
      />
    </div>
  );
}

export function SupervisorInvoices() {
  const { t } = useI18n();
  const { state } = usePortalData();
  const navigate = useNavigate();
  const [shift, setShift] = useState('Morning');
  const [sortBy, setSortBy] = useState('Accuracy'); // Accuracy = sort by closed %
  const [rosterDetailUser, setRosterDetailUser] = useState<PortalUser | null>(null);
  const [logDetailEntry, setLogDetailEntry] = useState<MonitorActivity | null>(null);
  const dayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, []);

  const operationalUsers = useMemo(
    () => state.users.filter((u) => ['clerk', 'accountant', 'supplier'].includes(u.role)),
    [state.users]
  );

  const monitorRows = useMemo(() => {
    const rows = operationalUsers.map((person) => {
      if (person.role === 'clerk') {
        const requisitions = state.requisitions.filter((entry) => entry.clerkId === person.id);
        const consumptions = state.consumptions.filter((entry) => entry.clerkId === person.id);
        const consumptionsToday = consumptions.filter((c) => new Date(c.createdAt).getTime() >= dayStart).length;
        const reqsToday = requisitions.filter((r) => new Date(r.requestedAt).getTime() >= dayStart).length;
        const tasksToday = consumptionsToday + reqsToday;
        const closedCount = requisitions.filter((r) => r.status === 'closed').length;
        const fulfillmentPct = requisitions.length === 0 ? null : (closedCount / requisitions.length) * 100;
        return {
          person,
          subtitle: (person.jobTitle || person.team || '').trim() || t('roles.clerk'),
          tasksToday,
          fulfillmentPct,
        };
      }
      if (person.role === 'accountant') {
        const invoices = state.invoices || [];
        const activityToday = (state.activity || []).filter(
          (a) => a.actorId === person.id && new Date(a.createdAt).getTime() >= dayStart
        ).length;
        const invToday = invoices.filter(
          (inv) => new Date(inv.updatedAt || inv.createdAt || 0).getTime() >= dayStart
        ).length;
        const tasksToday = activityToday + invToday;
        const closedInv = invoices.filter((i) => ['closed', 'paid'].includes(i.status)).length;
        const fulfillmentPct = invoices.length === 0 ? null : (closedInv / invoices.length) * 100;
        return {
          person,
          subtitle: (person.jobTitle || person.team || '').trim() || t('roles.accountant'),
          tasksToday,
          fulfillmentPct,
        };
      }
      const sid = person.id;
      const requisitions = state.requisitions.filter((r) => r.supplierId === sid);
      const invoices = (state.invoices || []).filter((i) => i.supplierId === sid);
      const activityToday = (state.activity || []).filter(
        (a) => a.actorId === sid && new Date(a.createdAt).getTime() >= dayStart
      ).length;
      const reqsToday = requisitions.filter(
        (r) => new Date(r.updatedAt || r.requestedAt || 0).getTime() >= dayStart
      ).length;
      const invToday = invoices.filter(
        (inv) => new Date(inv.updatedAt || inv.createdAt || 0).getTime() >= dayStart
      ).length;
      const tasksToday = activityToday + reqsToday + invToday;
      const closedCount = requisitions.filter((r) => ['closed', 'paid'].includes(r.status)).length;
      const fulfillmentPct = requisitions.length === 0 ? null : (closedCount / requisitions.length) * 100;
      return {
        person,
        subtitle: person.companyName || (person.jobTitle || person.team || '').trim() || t('roles.supplier'),
        tasksToday,
        fulfillmentPct,
      };
    });
    return rows;
  }, [operationalUsers, state.requisitions, state.consumptions, state.invoices, state.activity, dayStart, t]);

  const sortedMonitorRows = useMemo(() => {
    const copy = [...monitorRows];
    copy.sort((a, b) => {
      if (sortBy === 'Accuracy') return (b.fulfillmentPct ?? -1) - (a.fulfillmentPct ?? -1);
      return b.tasksToday - a.tasksToday;
    });
    return copy;
  }, [monitorRows, sortBy]);

  const rosterDetailBundle = useMemo(() => {
    if (!rosterDetailUser) return null;
    const uid = rosterDetailUser.id;
    const activities = [...(state.activity || [])]
      .filter((a) => a.actorId === uid)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((entry) => ({
        ...entry,
        title: monitorActivityEventTitle(entry.action),
        actionLabel: monitorActivityActionLabel(entry.action),
        metaLine: monitorActivityMetaLine(entry.meta),
      }));
    if (rosterDetailUser.role === 'clerk') {
      return {
        activities,
        requisitions: [...state.requisitions]
          .filter((r) => r.clerkId === uid)
          .sort(
            (a, b) =>
              new Date(b.updatedAt || b.requestedAt || 0).getTime() - new Date(a.updatedAt || a.requestedAt || 0).getTime()
          )
          .slice(0, 25),
        consumptions: [...(state.consumptions || [])]
          .filter((c) => c.clerkId === uid)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(0, 25),
      };
    }
    if (rosterDetailUser.role === 'accountant') {
      return {
        activities,
        invoices: [...(state.invoices || [])]
          .sort(
            (a, b) =>
              new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
          )
          .slice(0, 25),
      };
    }
    return {
      activities,
      requisitions: [...state.requisitions]
        .filter((r) => r.supplierId === uid)
        .sort(
          (a, b) =>
            new Date(b.updatedAt || b.requestedAt || 0).getTime() - new Date(a.updatedAt || a.requestedAt || 0).getTime()
        )
        .slice(0, 25),
      invoices: [...(state.invoices || [])]
        .filter((i) => i.supplierId === uid)
        .sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
        )
        .slice(0, 25),
    };
  }, [rosterDetailUser, state.activity, state.requisitions, state.consumptions, state.invoices]);

  const totalItems = state.stockItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const avgProcessHours =
    state.requisitions.length === 0
      ? 0
      : state.requisitions.reduce((sum, request) => {
          const created = new Date(request.requestedAt).getTime();
          const updated = new Date(request.updatedAt || request.requestedAt).getTime();
          return sum + Math.max(0, (updated - created) / (1000 * 60 * 60));
        }, 0) / state.requisitions.length;

  const liveLogs = useMemo(() => {
    const memberIds = new Set(operationalUsers.map((u) => u.id));
    const sorted = [...(state.activity || [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const preferred = sorted.filter((a) => memberIds.has(a.actorId));
    const rest = sorted.filter((a) => !memberIds.has(a.actorId));
    return [...preferred, ...rest].slice(0, 10).map((entry) => ({
      ...entry,
      title: monitorActivityEventTitle(entry.action),
      actionLabel: monitorActivityActionLabel(entry.action),
      metaLine: monitorActivityMetaLine(entry.meta),
    }));
  }, [state.activity, operationalUsers]);

  const logDetailRelated = useMemo(() => {
    if (!logDetailEntry) return null;
    return resolveActivityRelated(logDetailEntry, state);
  }, [logDetailEntry, state]);

  function navigateRelatedWorkspace(person: PortalUser) {
    if (person.role === 'clerk') navigate('/app/supervisor/visibility');
    else if (person.role === 'accountant') navigate('/app/supervisor/invoices');
    else navigate('/app/supervisor/suppliers');
  }

  return (
    <div className={ui.supervisorMonitorBoard}>
      <div className={ui.supervisorMonitorGrid}>
        <section className={ui.supervisorMonitorMain}>
          <div className={ui.supervisorMonitorTop}>
            <div className={ui.supervisorMonitorTitleBlock}>
              <h1 className={ui.supervisorMonitorTitle}>{t('app.supervisor.monitorTitle')}</h1>
              <p className={ui.supervisorMonitorLead}>{t('app.supervisor.monitorLead')}</p>
            </div>
            <article className={ui.supervisorMonitorMetric}>
              <span className={ui.supervisorMonitorMetricLabel}>{t('app.supervisor.monitorMetricReqAge')}</span>
              <strong className={ui.supervisorMonitorMetricValue}>{avgProcessHours.toFixed(1)}</strong>
              <span className={ui.supervisorMonitorMetricUnit}>{t('app.supervisor.monitorMetricHours')}</span>
            </article>
            <article className={ui.supervisorMonitorMetric}>
              <span className={ui.supervisorMonitorMetricLabel}>{t('app.supervisor.monitorMetricTotalItems')}</span>
              <strong className={ui.supervisorMonitorMetricValue}>{totalItems.toLocaleString()}</strong>
            </article>
          </div>

          <section className={ui.supervisorMonitorCard}>
            <div className={ui.supervisorMonitorCardHead}>
              <h2 className={ui.supervisorMonitorCardTitle}>{t('app.supervisor.monitorRosterTitle')}</h2>
              <div className={ui.supervisorMonitorFilters}>
                <button type="button" className={ui.supervisorMonitorChip} onClick={() => setShift(shift === 'Morning' ? 'Evening' : 'Morning')}>
                  {t('app.supervisor.monitorShift', { shift })}
                </button>
                <button
                  type="button"
                  className={ui.supervisorMonitorChip}
                  onClick={() => setSortBy(sortBy === 'Accuracy' ? 'Tasks' : 'Accuracy')}
                >
                  {sortBy === 'Accuracy' ? t('app.supervisor.monitorSortClosed') : t('app.supervisor.monitorSortTasks')}
                </button>
              </div>
            </div>

            <div className={ui.supervisorMonitorClerkList}>
              {sortedMonitorRows.map((entry) => (
                <article key={entry.person.id} className={ui.supervisorMonitorClerkRow}>
                  <div className={ui.supervisorMonitorClerkIdentity}>
                    <p className={ui.supervisorMonitorClerkName}>{entry.person.fullName}</p>
                    <p className={ui.supervisorMonitorClerkRole}>
                      {t(`roles.${entry.person.role}`)} · {entry.subtitle}
                    </p>
                  </div>
                  <div className={ui.supervisorMonitorStatCell}>
                    <span className={ui.supervisorMonitorMiniLabel}>{t('app.supervisor.monitorColToday')}</span>
                    <strong>{entry.tasksToday}</strong>
                  </div>
                  <div className={ui.supervisorMonitorStatCell}>
                    <span className={ui.supervisorMonitorMiniLabel}>{t('app.supervisor.monitorColClosed')}</span>
                    <strong>{entry.fulfillmentPct == null ? '—' : `${entry.fulfillmentPct.toFixed(1)}%`}</strong>
                  </div>
                  <button
                    type="button"
                    className={ui.supervisorMonitorViewBtn}
                    onClick={() => setRosterDetailUser(entry.person)}
                  >
                    {t('app.supervisor.monitorRosterView')}
                  </button>
                </article>
              ))}
            </div>
          </section>
        </section>

        <aside className={ui.supervisorMonitorRail}>
          <div className={ui.supervisorMonitorRailHead}>
            <h2 className={ui.supervisorMonitorRailTitle}>{t('app.supervisor.monitorLogTitle')}</h2>
            <button type="button" className={ui.supervisorMonitorRailIcon} onClick={() => navigate('/app/supervisor/reports')}>
              =
            </button>
          </div>

          <div className={ui.supervisorMonitorLogTable}>
            <div className={ui.supervisorMonitorLogTableHead}>
              <span>{t('app.supervisor.monitorLogColEvent')}</span>
              <span>{t('app.supervisor.monitorLogColActor')}</span>
              <span>{t('app.supervisor.monitorLogColAction')}</span>
              <span>{t('app.supervisor.monitorLogColDate')}</span>
              <span className={ui.supervisorMonitorLogTableHeadAction}>{t('app.supervisor.monitorLogColView')}</span>
            </div>
            <div className={ui.supervisorMonitorLogTableBody}>
              {liveLogs.map((entry) => (
                <div key={entry.id} className={ui.supervisorMonitorLogTableRow}>
                  <span>{entry.title}</span>
                  <span>{entry.actorName}</span>
                  <span>{entry.actionLabel}</span>
                  <span>{formatDate(entry.createdAt)}</span>
                  <span className={ui.supervisorMonitorLogTableCellAction}>
                    <button
                      type="button"
                      className={ui.supervisorMonitorLogViewBtn}
                      onClick={() => setLogDetailEntry(entry)}
                    >
                      {t('app.supervisor.monitorRosterView')}
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button type="button" className={ui.supervisorMonitorHistoryBtn} onClick={() => navigate('/app/supervisor/reports')}>
            {t('app.supervisor.monitorLogHistory')}
          </button>
        </aside>
      </div>

      {rosterDetailUser && rosterDetailBundle ? (
        <div
          className={ui.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="supervisor-roster-detail-title"
          onClick={() => setRosterDetailUser(null)}
        >
          <div
            className={ui.modalCard}
            style={{ maxWidth: 'min(640px, 96vw)', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={ui.modalHead}>
              <h2 id="supervisor-roster-detail-title" className={ui.modalTitle}>
                {rosterDetailUser.fullName}
              </h2>
              <button type="button" className={ui.modalClose} onClick={() => setRosterDetailUser(null)}>
                ×
              </button>
            </div>
            <div className={ui.modalBody} style={{ maxHeight: '72vh', overflowY: 'auto' }}>
              <p style={{ margin: '0 0 1rem', fontSize: '0.88rem', color: 'var(--ec-muted)' }}>
                {t(`roles.${rosterDetailUser.role}`)} ·{' '}
                {rosterDetailUser.email ||
                  (rosterDetailUser.jobTitle || rosterDetailUser.team || '').trim() ||
                  rosterDetailUser.phone ||
                  '—'}
              </p>
              <p style={{ margin: '0 0 0.75rem', fontSize: '0.82rem' }}>
                {t('app.supervisor.monitorDetailLead')}
              </p>

              <h3 className={ui.supervisorMonitorDetailSectionTitle}>{t('app.supervisor.monitorDetailSectionActivity')}</h3>
              {rosterDetailBundle.activities.length === 0 ? (
                <p className={ui.supervisorMonitorDetailEmpty}>{t('app.supervisor.monitorDetailEmpty')}</p>
              ) : (
                <ul className={ui.supervisorMonitorDetailList}>
                  {rosterDetailBundle.activities.map((row) => (
                    <li key={row.id} className={ui.supervisorMonitorDetailItem}>
                      <div className={ui.supervisorMonitorDetailItemMain}>
                        <strong>{row.title}</strong>
                        <span className={ui.supervisorMonitorDetailItemAction}>{row.actionLabel}</span>
                        {row.metaLine ? (
                          <span className={ui.supervisorMonitorDetailItemMeta}>{row.metaLine}</span>
                        ) : null}
                      </div>
                      <time className={ui.supervisorMonitorDetailItemDate}>{formatDate(row.createdAt)}</time>
                    </li>
                  ))}
                </ul>
              )}

              {rosterDetailUser.role === 'clerk' && rosterDetailBundle.requisitions ? (
                <>
                  <h3 className={ui.supervisorMonitorDetailSectionTitle}>
                    {t('app.supervisor.monitorDetailSectionReqs')}
                  </h3>
                  {rosterDetailBundle.requisitions.length === 0 ? (
                    <p className={ui.supervisorMonitorDetailEmpty}>{t('app.supervisor.monitorDetailEmpty')}</p>
                  ) : (
                    <ul className={ui.supervisorMonitorDetailList}>
                      {rosterDetailBundle.requisitions.map((r) => (
                        <li key={r.id} className={ui.supervisorMonitorDetailItem}>
                          <div className={ui.supervisorMonitorDetailItemMain}>
                            <strong>{r.title || r.id}</strong>
                            <span className={ui.supervisorMonitorDetailItemMeta}>{workflowLabel(r.status)}</span>
                          </div>
                          <time className={ui.supervisorMonitorDetailItemDate}>{formatDate(r.updatedAt || r.requestedAt)}</time>
                        </li>
                      ))}
                    </ul>
                  )}
                  <h3 className={ui.supervisorMonitorDetailSectionTitle}>
                    {t('app.supervisor.monitorDetailSectionConsumptions')}
                  </h3>
                  {rosterDetailBundle.consumptions?.length === 0 ? (
                    <p className={ui.supervisorMonitorDetailEmpty}>{t('app.supervisor.monitorDetailEmpty')}</p>
                  ) : (
                    <ul className={ui.supervisorMonitorDetailList}>
                      {(rosterDetailBundle.consumptions || []).map((c) => (
                        <li key={c.id} className={ui.supervisorMonitorDetailItem}>
                          <div className={ui.supervisorMonitorDetailItemMain}>
                            <strong>{c.itemName || c.itemId}</strong>
                            <span className={ui.supervisorMonitorDetailItemMeta}>
                              {c.quantity} {c.unit || ''}
                            </span>
                          </div>
                          <time className={ui.supervisorMonitorDetailItemDate}>{formatDate(c.createdAt)}</time>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : null}

              {rosterDetailUser.role === 'accountant' && rosterDetailBundle.invoices ? (
                <>
                  <h3 className={ui.supervisorMonitorDetailSectionTitle}>
                    {t('app.supervisor.monitorDetailSectionInvoices')}
                  </h3>
                  <p style={{ fontSize: '0.78rem', color: 'var(--ec-muted)', margin: '0 0 0.5rem' }}>
                    {t('app.supervisor.monitorDetailInvoicesNote')}
                  </p>
                  {rosterDetailBundle.invoices.length === 0 ? (
                    <p className={ui.supervisorMonitorDetailEmpty}>{t('app.supervisor.monitorDetailEmpty')}</p>
                  ) : (
                    <ul className={ui.supervisorMonitorDetailList}>
                      {rosterDetailBundle.invoices.map((inv) => (
                        <li key={inv.id} className={ui.supervisorMonitorDetailItem}>
                          <div className={ui.supervisorMonitorDetailItemMain}>
                            <strong>{inv.reference || inv.id}</strong>
                            <span className={ui.supervisorMonitorDetailItemMeta}>
                              {inv.status} · {formatMoney(inv.amount, inv.currency || state.company?.currency)}
                            </span>
                          </div>
                          <time className={ui.supervisorMonitorDetailItemDate}>
                            {formatDate(inv.updatedAt || inv.createdAt)}
                          </time>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : null}

              {rosterDetailUser.role === 'supplier' && rosterDetailBundle.requisitions ? (
                <>
                  <h3 className={ui.supervisorMonitorDetailSectionTitle}>
                    {t('app.supervisor.monitorDetailSectionReqs')}
                  </h3>
                  {rosterDetailBundle.requisitions.length === 0 ? (
                    <p className={ui.supervisorMonitorDetailEmpty}>{t('app.supervisor.monitorDetailEmpty')}</p>
                  ) : (
                    <ul className={ui.supervisorMonitorDetailList}>
                      {rosterDetailBundle.requisitions.map((r) => (
                        <li key={r.id} className={ui.supervisorMonitorDetailItem}>
                          <div className={ui.supervisorMonitorDetailItemMain}>
                            <strong>{r.title || r.id}</strong>
                            <span className={ui.supervisorMonitorDetailItemMeta}>{workflowLabel(r.status)}</span>
                          </div>
                          <time className={ui.supervisorMonitorDetailItemDate}>{formatDate(r.updatedAt || r.requestedAt)}</time>
                        </li>
                      ))}
                    </ul>
                  )}
                  <h3 className={ui.supervisorMonitorDetailSectionTitle}>
                    {t('app.supervisor.monitorDetailSectionInvoices')}
                  </h3>
                  {rosterDetailBundle.invoices?.length === 0 ? (
                    <p className={ui.supervisorMonitorDetailEmpty}>{t('app.supervisor.monitorDetailEmpty')}</p>
                  ) : (
                    <ul className={ui.supervisorMonitorDetailList}>
                      {(rosterDetailBundle.invoices || []).map((inv) => (
                        <li key={inv.id} className={ui.supervisorMonitorDetailItem}>
                          <div className={ui.supervisorMonitorDetailItemMain}>
                            <strong>{inv.reference || inv.id}</strong>
                            <span className={ui.supervisorMonitorDetailItemMeta}>
                              {inv.status} · {formatMoney(inv.amount, inv.currency || state.company?.currency)}
                            </span>
                          </div>
                          <time className={ui.supervisorMonitorDetailItemDate}>
                            {formatDate(inv.updatedAt || inv.createdAt)}
                          </time>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : null}

              <div className={ui.modalActions} style={{ marginTop: '1rem', paddingTop: '0.5rem' }}>
                <button type="button" className={ui.modalSecondaryBtn} onClick={() => setRosterDetailUser(null)}>
                  {t('app.supervisor.monitorDetailClose')}
                </button>
                <button
                  type="button"
                  className={ui.materialsSubmitBtn}
                  onClick={() => {
                    navigateRelatedWorkspace(rosterDetailUser);
                    setRosterDetailUser(null);
                  }}
                >
                  {t('app.supervisor.monitorDetailOpenRelated')}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {logDetailEntry ? (
        <div
          className={ui.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="supervisor-log-detail-title"
          onClick={() => setLogDetailEntry(null)}
        >
          <div
            className={ui.modalCard}
            style={{ maxWidth: 'min(560px, 96vw)', width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={ui.modalHead}>
              <h2 id="supervisor-log-detail-title" className={ui.modalTitle}>
                {t('app.supervisor.monitorLogDetailTitle')}
              </h2>
              <button type="button" className={ui.modalClose} onClick={() => setLogDetailEntry(null)}>
                ×
              </button>
            </div>
            <div className={ui.modalBody} style={{ maxHeight: '75vh', overflowY: 'auto' }}>
              <dl className={ui.supervisorMonitorLogDetailDl}>
                <dt>{t('app.supervisor.monitorLogColEvent')}</dt>
                <dd>{logDetailEntry.title}</dd>
                <dt>{t('app.supervisor.monitorLogDetailSystemAction')}</dt>
                <dd>
                  <code className={ui.supervisorMonitorLogDetailCode}>{logDetailEntry.action}</code>
                </dd>
                <dt>{t('app.supervisor.monitorLogColActor')}</dt>
                <dd>{logDetailEntry.actorName}</dd>
                <dt>{t('app.supervisor.monitorLogDetailActorId')}</dt>
                <dd>
                  <code className={ui.supervisorMonitorLogDetailCode}>{logDetailEntry.actorId}</code>
                </dd>
                <dt>{t('app.supervisor.monitorLogColDate')}</dt>
                <dd>{formatDate(logDetailEntry.createdAt)}</dd>
                {logDetailEntry.metaLine ? (
                  <>
                    <dt>{t('app.supervisor.monitorLogDetailSummary')}</dt>
                    <dd>{logDetailEntry.metaLine}</dd>
                  </>
                ) : null}
              </dl>

              {logDetailEntry.meta && typeof logDetailEntry.meta === 'object' && Object.keys(logDetailEntry.meta).length > 0 ? (
                <>
                  <h3 className={ui.supervisorMonitorDetailSectionTitle}>{t('app.supervisor.monitorLogDetailMetaTitle')}</h3>
                  <dl className={ui.supervisorMonitorLogDetailDl}>
                    {Object.entries(logDetailEntry.meta)
                      .filter(([, v]) => v != null && v !== '')
                      .map(([k, v]) => (
                        <Fragment key={k}>
                          <dt>{k}</dt>
                          <dd>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd>
                        </Fragment>
                      ))}
                  </dl>
                </>
              ) : null}

              {logDetailRelated ? (
                <>
                  <h3 className={ui.supervisorMonitorDetailSectionTitle}>{t('app.supervisor.monitorLogDetailRelatedTitle')}</h3>
                  <div className={ui.supervisorMonitorLogDetailRelated}>
                    {logDetailRelated.kind === 'requisition' ? (
                      <>
                        <p>
                          <strong>{logDetailRelated.data.title || logDetailRelated.data.id}</strong>
                        </p>
                        <p className={ui.supervisorMonitorDetailItemMeta}>
                          {workflowLabel(logDetailRelated.data.status)} · {logDetailRelated.data.id}
                        </p>
                        {Array.isArray(logDetailRelated.data.lines) && logDetailRelated.data.lines.length > 0 ? (
                          <ul className={ui.supervisorMonitorDetailList} style={{ marginTop: '0.5rem' }}>
                            {logDetailRelated.data.lines.slice(0, 8).map((line, idx) => (
                              <li key={idx} className={ui.supervisorMonitorDetailItemMeta}>
                                {line.description} — {line.quantity} {line.unit || ''}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </>
                    ) : null}
                    {logDetailRelated.kind === 'invoice' ? (
                      <>
                        <p>
                          <strong>{logDetailRelated.data.reference || logDetailRelated.data.id}</strong>
                        </p>
                        <p className={ui.supervisorMonitorDetailItemMeta}>
                          {logDetailRelated.data.status} ·{' '}
                          {formatMoney(logDetailRelated.data.amount, logDetailRelated.data.currency || state.company?.currency)}
                        </p>
                      </>
                    ) : null}
                    {logDetailRelated.kind === 'stock' ? (
                      <>
                        <p>
                          <strong>{logDetailRelated.data.name}</strong>
                        </p>
                        <p className={ui.supervisorMonitorDetailItemMeta}>
                          SKU {logDetailRelated.data.sku || '—'} · {logDetailRelated.data.quantity}{' '}
                          {logDetailRelated.data.unit || ''} · {logDetailRelated.data.location || '—'}
                        </p>
                      </>
                    ) : null}
                  </div>
                </>
              ) : activityMetaHasRefs(logDetailEntry.meta) ? (
                <p className={ui.supervisorMonitorDetailEmpty} style={{ marginTop: '0.75rem' }}>
                  {t('app.supervisor.monitorLogDetailMissingRelated')}
                </p>
              ) : null}

              <div className={ui.modalActions} style={{ marginTop: '1rem' }}>
                <button type="button" className={ui.modalSecondaryBtn} onClick={() => setLogDetailEntry(null)}>
                  {t('app.supervisor.monitorDetailClose')}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export const SupervisorReports = React.memo(function SupervisorReports() {
  const { t } = useI18n();
  const { state } = usePortalData();
  const [period, setPeriod] = useState('30d');
  const [repCategory, setRepCategory] = useState('all');
  const [repWarehouse, setRepWarehouse] = useState('all');
  const [repSearch, setRepSearch] = useState('');
  const [repReqStatus, setRepReqStatus] = useState('all');
  const [repStockStatus, setRepStockStatus] = useState('all');
  const [selectedUserFilter, setSelectedUserFilter] = useState('all');
  const [showSupplierDownload, setShowSupplierDownload] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState('');
  const [supplierSortBy, setSupplierSortBy] = useState('reqs'); // 'reqs'|'amount'|'rate'
  const [supplierMinReqs, setSupplierMinReqs] = useState(0);
  const [showMovementSection, setShowMovementSection] = useState(false);
  const [movementSearch, setMovementSearch] = useState('');
  const [movementSelectedProduct, setMovementSelectedProduct] = useState('');
  const [movementTypeFilter, setMovementTypeFilter] = useState('all'); // 'all' | 'IN' | 'OUT'
  const [movementClerkFilter, setMovementClerkFilter] = useState('all');
  const navigate = useNavigate();
  const trendGradId = useId().replace(/:/g, '');
  const reportTrendSvgRef = useRef<SVGSVGElement>(null);
  const [hoveredTrend, setHoveredTrend] = useState<{
    idx: number;
    x: number;
    y: number;
    pctX: number;
    label: string;
    value: number;
  } | null>(null);
  // Custom date filtering
  const [customDateFrom, setCustomDateFrom] = useState('');
  const [customDateTo, setCustomDateTo] = useState('');
  const [useCustomDate, setUseCustomDate] = useState(false);

  const periodBoundsResult = useMemo(() => {
    if (useCustomDate && customDateFrom && customDateTo) {
      const s = new Date(customDateFrom).getTime();
      const e = new Date(customDateTo + 'T23:59:59').getTime();
      if (Number.isFinite(s) && Number.isFinite(e) && s <= e) {
        return { start: s, end: e };
      }
    }
    // getPeriodBounds returns null for 'custom' — fall back to 30d while user picks dates
    // '30d' always yields bounds (getPeriodBounds only returns null for 'custom').
    return getPeriodBounds(period) ?? getPeriodBounds('30d')!;
  }, [period, useCustomDate, customDateFrom, customDateTo]);

  const { start, end } = periodBoundsResult;

  const reportCategories = useMemo(() => {
    if (isHealthcareCompany(state.company)) return HEALTHCARE_STOCK_CATEGORIES;
    return [...new Set(state.stockItems.map((item) => item.category).filter(Boolean))].sort();
  }, [state.stockItems, state.company]);
  const reportWarehouses = useMemo(
    () => [...new Set(state.stockItems.map((item) => item.location).filter(Boolean))].sort(),
    [state.stockItems]
  );

  // Company-wide user filtering
  const clerksForFilter = useMemo(() => {
    return state.users.filter((u) => u.role === 'clerk').sort((a, b) => (a.fullName || a.email).localeCompare(b.fullName || b.email));
  }, [state.users]);

  const reqsForReport = useMemo(() => {
    return state.requisitions.filter((r) => {
      if (repWarehouse !== 'all' && r.location !== repWarehouse) return false;
      if (!isoInRange(r.requestedAt, start, end)) return false;
      if (repReqStatus !== 'all' && r.status !== repReqStatus) return false;
      return true;
    });
  }, [state.requisitions, repWarehouse, start, end, repReqStatus]);

  const filteredReqsByUser = useMemo(() => {
    if (selectedUserFilter === 'all') return reqsForReport;
    return reqsForReport.filter((r) => r.clerkId === selectedUserFilter);
  }, [reqsForReport, selectedUserFilter]);

  // Approved requisition workflow statuses
  const APPROVED_REQUISITION_STATUSES = useMemo(() => new Set(REQUISITION_AFTER_SUPERVISOR_APPROVAL), []);

  // Clerk performance metrics
  const clerkPerformanceData = useMemo(() => {
    const clerkMap = new Map<string, ClerkPerformanceTally>();
    state.requisitions.forEach((req: LegacyRequisition) => {
      if (!req.clerkId) return;
      let data = clerkMap.get(req.clerkId);
      if (!data) {
        const clerk = state.users.find((u) => u.id === req.clerkId);
        data = {
          clerkId: req.clerkId,
          clerkName: clerk?.fullName || clerk?.email || 'Unknown',
          totalRequisitions: 0,
          approvedRequisitions: 0,
          rejectedRequisitions: 0,
          pendingRequisitions: 0,
          totalAmount: 0,
        };
        clerkMap.set(req.clerkId, data);
      }
      data.totalRequisitions += 1;
      const reqId = String(req.id || req._id);
      const linkedInv = (state.invoices || []).find(
        (inv: LegacyInvoice) => String(inv.requisitionId || inv.stockRequestId) === reqId
      );
      const invoiceAmt = Number(linkedInv?.amount || 0);
      const linesCost = (req.lines || []).reduce((sum, line) => sum + Number(line.estimatedCost || 0), 0);
      const effectiveAmount = invoiceAmt > 0 ? invoiceAmt : linesCost;
      data.totalAmount += effectiveAmount;
      if (APPROVED_REQUISITION_STATUSES.has(req.status)) {
        data.approvedRequisitions += 1;
      } else if (req.status === 'rejected') {
        data.rejectedRequisitions += 1;
      } else if (req.status === 'submitted') {
        data.pendingRequisitions += 1;
      }
    });
    return [...clerkMap.values()].map((clerk) => ({
      ...clerk,
      approvalRate: clerk.totalRequisitions > 0 ? Math.round((clerk.approvedRequisitions / clerk.totalRequisitions) * 100) : 0,
      avgAmount: clerk.totalRequisitions > 0 ? Math.round(clerk.totalAmount / clerk.totalRequisitions) : 0,
    })).sort((a, b) => b.approvalRate - a.approvalRate);
  }, [state.requisitions, state.users, state.invoices, APPROVED_REQUISITION_STATUSES]);

  // Average approval time calculation
  const avgApprovalTime = useMemo(() => {
    const approvedReqs = state.requisitions.filter((r: LegacyRequisition) =>
      APPROVED_REQUISITION_STATUSES.has(r.status) &&
      r.requestedAt &&
      (r.approvedAt || r.updatedAt)
    );
    if (approvedReqs.length === 0) return 0;
    const totalTime = approvedReqs.reduce((sum, r: LegacyRequisition) => {
      const approvedTime = r.approvedAt || r.updatedAt;
      const requestedTime = r.requestedAt;
      return sum + (new Date(approvedTime).getTime() - new Date(requestedTime).getTime());
    }, 0);
    return Math.round(totalTime / approvedReqs.length / (1000 * 60 * 60 * 24)); // in days
  }, [state.requisitions, APPROVED_REQUISITION_STATUSES]);

  // Supplier relationship data
  const supplierRelationshipData = useMemo(() => {
    const supplierMap = new Map<string, SupplierRelationshipTally>();
    state.requisitions.forEach((req: LegacyRequisition) => {
      if (req.supplierId) {
        let data = supplierMap.get(req.supplierId);
        if (!data) {
          data = {
            supplierId: req.supplierId,
            supplierName: req.supplierName || 'Unknown',
            totalRequisitions: 0,
            totalAmount: 0,
            approvedRequisitions: 0,
            rejectedRequisitions: 0,
          };
          supplierMap.set(req.supplierId, data);
        }
        data.totalRequisitions += 1;
        const reqId = String(req.id || req._id);
        const linkedInv = (state.invoices || []).find(
          (inv: LegacyInvoice) => String(inv.requisitionId || inv.stockRequestId) === reqId
        );
        const invoiceAmt = Number(linkedInv?.amount || 0);
        const linesCost = (req.lines || []).reduce((sum, line) => sum + Number(line.estimatedCost || 0), 0);
        const effectiveAmount = invoiceAmt > 0 ? invoiceAmt : linesCost;
        data.totalAmount += effectiveAmount;
        if (APPROVED_REQUISITION_STATUSES.has(req.status)) {
          data.approvedRequisitions += 1;
        } else if (req.status === 'rejected') {
          data.rejectedRequisitions += 1;
        }
      }
    });
    return [...supplierMap.values()];
  }, [state.requisitions, state.invoices, APPROVED_REQUISITION_STATUSES]);

  const filteredSupplierData = useMemo(() => {
    const minR = Number(supplierMinReqs) || 0;
    let list = supplierRelationshipData.filter((s) => {
      if (minR > 0 && s.totalRequisitions < minR) return false;
      if (supplierSearch && s.supplierName !== supplierSearch) return false;
      return true;
    });
    if (supplierSortBy === 'amount') list = [...list].sort((a, b) => b.totalAmount - a.totalAmount);
    else if (supplierSortBy === 'rate') {
      list = [...list].sort((a, b) => {
        const ra = a.totalRequisitions > 0 ? (a.approvedRequisitions / a.totalRequisitions) : 0;
        const rb = b.totalRequisitions > 0 ? (b.approvedRequisitions / b.totalRequisitions) : 0;
        return rb - ra;
      });
    } else {
      list = [...list].sort((a, b) => b.totalRequisitions - a.totalRequisitions);
    }
    return list;
  }, [supplierRelationshipData, supplierSearch, supplierSortBy, supplierMinReqs]);

  function downloadSupplierRelationship() {
    const companyName = state.company?.name || 'Company';
    const generatedDate = new Date().toLocaleDateString();
    const periodText = useCustomDate && customDateFrom && customDateTo
      ? `${customDateFrom} to ${customDateTo}`
      : period;

    const aoa = [
      ['e-Cunga Supplier Relationship Report'],
      [''],
      ['Company', companyName],
      ['Generated Date', generatedDate],
      ['Report Period', periodText],
      [''],
      ['Supplier Relationship Data'],
      ['Supplier ID', 'Supplier Name', 'Total Requisitions', 'Total Amount (RWF)', 'Approved Requisitions', 'Rejected Requisitions', 'Approval Rate', 'Average Amount (RWF)'],
      ...supplierRelationshipData.map((s) => {
        const approvalRate = s.totalRequisitions > 0 ? Math.round((s.approvedRequisitions / s.totalRequisitions) * 100) : 0;
        const avgAmount = s.totalRequisitions > 0 ? Math.round(s.totalAmount / s.totalRequisitions) : 0;
        return [
          s.supplierId,
          s.supplierName,
          s.totalRequisitions,
          s.totalAmount.toLocaleString(),
          s.approvedRequisitions,
          s.rejectedRequisitions,
          `${approvalRate}%`,
          avgAmount.toLocaleString(),
        ];
      }),
      [''],
      ['Summary'],
      ['Total Suppliers', supplierRelationshipData.length],
      ['Total Requisitions Across All Suppliers', supplierRelationshipData.reduce((sum, s) => sum + s.totalRequisitions, 0)],
      ['Total Amount Across All Suppliers', supplierRelationshipData.reduce((sum, s) => sum + s.totalAmount, 0).toLocaleString()],
      ['Total Approved', supplierRelationshipData.reduce((sum, s) => sum + s.approvedRequisitions, 0)],
      ['Total Rejected', supplierRelationshipData.reduce((sum, s) => sum + s.rejectedRequisitions, 0)],
    ];
    downloadAoAAsXlsx(`supplier-relationship-${new Date().toISOString().slice(0, 10)}`, aoa, 'Supplier Relationship');
  }

  const stockForReport = useMemo(() => {
    const q = repSearch.trim().toLowerCase();
    return state.stockItems.filter((item) => {
      if (repCategory !== 'all') {
        if (isHealthcareCompany(state.company)) {
          if (normalizeToHealthcareCategory(item.category) !== repCategory) return false;
        } else if (item.category !== repCategory) return false;
      }
      if (repWarehouse !== 'all' && item.location !== repWarehouse) return false;
      if (!matchesStockReportStatus(item, repStockStatus)) return false;
      if (q && !`${item.name} ${item.sku || ''} ${item.category || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [state.stockItems, state.company, repCategory, repWarehouse, repSearch, repStockStatus]);

  const scopedReqIds = useMemo(() => new Set(reqsForReport.map((r) => r.id)), [reqsForReport]);

  // ── Inventory movement (product search + period) ──────────────────────────
  const { events: movementEvents, summary: movementSummary, matchedItems: movementMatchedItems } = useMemo(
    () => {
      const startMs = typeof start === 'number' ? start : new Date(start).getTime();
      const endMs = typeof end === 'number' ? end : new Date(end).getTime();
      return buildInventoryMovement({
        consumptions: state.consumptions,
        requisitions: state.requisitions,
        stockItems: state.stockItems,
        productSearch: movementSearch,
        startMs,
        endMs,
      });
    },
    [state.consumptions, state.requisitions, state.stockItems, movementSearch, start, end]
  );
  const movementDisplayEvents = useMemo(() => {
    let evs = movementSelectedProduct
      ? movementEvents.filter((e) => e.productName === movementSelectedProduct)
      : movementEvents;
    if (movementTypeFilter !== 'all') evs = evs.filter((e) => e.type === movementTypeFilter);
    if (movementClerkFilter !== 'all') evs = evs.filter((e) => e.clerkId === movementClerkFilter);
    return evs;
  }, [movementEvents, movementSelectedProduct, movementTypeFilter, movementClerkFilter]);

  const movementProductNames = useMemo(
    () => [...new Set(movementEvents.map((e) => e.productName))].sort(),
    [movementEvents]
  );
  const invoicesScoped = useMemo(
    () =>
      state.invoices.filter(
        (inv) => scopedReqIds.has(inv.requisitionId) && isoInRange(inv.createdAt, start, end)
      ),
    [state.invoices, scopedReqIds, start, end]
  );

  const notificationsScoped = useMemo(
    () =>
      state.notifications.filter(
        (n) => n.role === 'supervisor' && isoInRange(n.createdAt, start, end)
      ),
    [state.notifications, start, end]
  );

  // ── Real financial values: use actual invoice amounts only ──────────────
  // estimatedCost from requisition lines is an early clerk estimate — not a
  // confirmed price. The confirmed price is invoice.amount set by the supplier.
  // We use invoicesScoped (invoices linked to requisitions in the report period)
  // as the authoritative spend figure. Stock on-hand value is shown separately
  // as quantity only — we do not invent a unit price.
  const invoiceTotal = invoicesScoped.reduce((sum, invoice) => sum + Number(invoice.amount || 0), 0);
  const invoicePaidTotal = invoicesScoped.reduce((sum, invoice) => sum + Number(invoice.amountPaid || 0), 0);
  const invoiceOutstanding = invoicesScoped.reduce((sum, invoice) => sum + Number(invoice.balanceDue ?? Math.max(0, Number(invoice.amount || 0) - Number(invoice.amountPaid || 0))), 0);
  const stockQtySum = stockForReport.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  // currentValue = confirmed invoice spend in period (real money, not estimated)
  const currentValue = Math.round(invoiceTotal);

  const { trendMonths, trendValues } = useMemo(() => {
    const now = new Date();
    const labels = [];
    const values = [];
    for (let i = 5; i >= 0; i--) {
      const d0 = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const d1 = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999);
      labels.push(d0.toLocaleString('default', { month: 'short' }));
      const sum = state.invoices
        .filter((inv) => {
          const t = new Date(inv.createdAt).getTime();
          return t >= d0.getTime() && t <= d1.getTime();
        })
        .reduce((s, inv) => s + Number(inv.amount || 0), 0);
      values.push(Math.round(sum));
    }
    return { trendMonths: labels, trendValues: values };
  }, [state.invoices]);

  const invoiceTrendDataMax = Math.max(0, ...trendValues);
  const invoiceTrendAxisMax = useMemo(
    () => (Math.ceil(invoiceTrendDataMax / 500) || 1) * 500 + 500,
    [invoiceTrendDataMax]
  );

  const SUP_REPORT_VB_W = 400;
  const SUP_REPORT_PAD_X = 40;
  const SUP_REPORT_Y_TOP = 20;

  const SUP_REPORT_VB_H = 220;
  const SUP_REPORT_Y_BOTTOM = 200;
  const SUP_REPORT_Y_SPAN = SUP_REPORT_Y_BOTTOM - SUP_REPORT_Y_TOP;

  const nT = trendValues.length;

  const txT = useMemo(() => {
    if (nT === 0) return [];
    if (nT === 1) return [SUP_REPORT_VB_W / 2];
    const innerW = SUP_REPORT_VB_W - SUP_REPORT_PAD_X * 2;
    const denom = nT - 1;
    return trendValues.map((_, i) => SUP_REPORT_PAD_X + (i / denom) * innerW);
  }, [nT, trendValues]);

  const tyT = useMemo(() => {
    return trendValues.map((v) => SUP_REPORT_Y_BOTTOM - (invoiceTrendAxisMax > 0 ? (v / invoiceTrendAxisMax) * SUP_REPORT_Y_SPAN : 0));
  }, [trendValues, invoiceTrendAxisMax]);

  const trendLineDT = txT.map((x, i) => `${i === 0 ? 'M' : 'L'} ${x} ${tyT[i]}`).join(' ');
  const trendAreaDT = nT > 0 ? `${trendLineDT} L ${txT[nT - 1]} ${SUP_REPORT_Y_BOTTOM} L ${txT[0]} ${SUP_REPORT_Y_BOTTOM} Z` : '';
  
  const reportTrendYTicks = useMemo(() => {
    const step = niceTickStepCounts(invoiceTrendAxisMax);
    const ticks = [];
    for (let v = 0; v <= invoiceTrendAxisMax + step / 2; v += step) {
      ticks.push({
        value: v,
        y: SUP_REPORT_Y_BOTTOM - (invoiceTrendAxisMax > 0 ? (v / invoiceTrendAxisMax) * SUP_REPORT_Y_SPAN : 0),
      });
    }
    return ticks;
  }, [invoiceTrendAxisMax]);
  const categoryGroups = stockForReport.reduce((map, item) => {
    const label = isHealthcareCompany(state.company)
      ? normalizeToHealthcareCategory(item.category)
      : item.category;
    map.set(label, (map.get(label) || 0) + 1);
    return map;
  }, new Map());
  let categorySplit = [...categoryGroups.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  if (categorySplit.length === 0) {
    categorySplit = [{ label: 'No items match filters', count: 1 }];
  }
  const splitTotal = categorySplit.reduce((sum, entry) => sum + entry.count, 0) || 1;
  const categoryDonutSlices = categorySplit.map((entry, i) => ({
    name: entry.label,
    count: entry.count,
    color: REPORT_SLICE_COLORS[i % REPORT_SLICE_COLORS.length],
  }));
  const categoryDonutPct = categoryDonutSlices.map((s) => Math.round(((s.count || 0) / splitTotal) * 100));
  const wasteRows = [
    { label: 'Damaged', value: notificationsScoped.filter((entry) => entry.severity === 'bad').length },
    {
      label: 'Expired',
      value: stockForReport.filter(
        (item) => item.expiryDate && new Date(item.expiryDate) < new Date(Date.now() + 1000 * 60 * 60 * 24 * 30)
      ).length,
    },
    { label: 'Missing', value: reqsForReport.filter((entry) => entry.status === 'submitted').length },
    { label: 'Other', value: notificationsScoped.filter((entry) => entry.severity === 'warn').length },
  ];
  const maxWaste = Math.max(...wasteRows.map((entry) => entry.value), 1);
  const wasteTotalUnits = wasteRows.reduce((s, e) => s + e.value, 0) || 1;
  const wasteDonutSlices = wasteRows.map((entry, i) => ({
    name: entry.label,
    value: entry.value,
    color: ['#dc2626', '#ca8a04', '#2563eb', '#64748b'][i % 4],
  }));
  const wasteDonutPct = wasteDonutSlices.map((s) => Math.round(((s.value || 0) / wasteTotalUnits) * 100));
  const totalItems = stockQtySum;
  const activeAlerts = notificationsScoped.filter((entry) => entry.severity !== 'ok').length;
  const monthlyFlux =
    trendValues[0] === 0 && trendValues[trendValues.length - 1] === 0
      ? 0
      : ((trendValues[trendValues.length - 1] - trendValues[0]) / Math.max(1, trendValues[0])) * 100;
  const efficiency =
    reqsForReport.length === 0
      ? 100
      : Math.min(
          99.9,
          Number(
            (
              (reqsForReport.filter((entry) => ['paid', 'deliveryNoteAttached', 'closed'].includes(entry.status)).length /
                reqsForReport.length) *
              100
            ).toFixed(1)
          )
        );
  const reportRows = [
    ['Total items', totalItems],
    ['Active alerts', activeAlerts],
    ['Total invoiced (period)', `${currentValue.toLocaleString()} RWF`],
    ['Total paid (period)', `${invoicePaidTotal.toLocaleString()} RWF`],
    ['Outstanding balance', `${invoiceOutstanding.toLocaleString()} RWF`],
    ['Monthly flux', `${monthlyFlux.toFixed(1)}%`],
    ['Efficiency', `${efficiency.toFixed(1)}%`],
  ];

  function downloadMovementReport() {
    const periodText = useCustomDate && customDateFrom && customDateTo
      ? `${customDateFrom} – ${customDateTo}`
      : period;
    const productLabel = movementSelectedProduct || movementSearch || 'All products';
    const clerkLabel = movementClerkFilter !== 'all'
      ? (clerksForFilter.find((c) => c.id === movementClerkFilter)?.fullName || movementClerkFilter)
      : 'All clerks';
    const aoa = [
      ['e-Cunga Inventory Movement Report — Supervisor'],
      ['Period', periodText],
      ['Product filter', productLabel],
      ['Type filter', movementTypeFilter === 'all' ? 'All' : movementTypeFilter],
      ['Clerk filter', clerkLabel],
      ['Generated', new Date().toLocaleDateString()],
      [],
      ['── MOVEMENT EVENTS ──'],
      ['Date', 'Time', 'Type', 'Subtype', 'Product', 'SKU', 'Category', 'Qty', 'Unit', 'Location', 'Clerk'],
      ...movementDisplayEvents.map((ev) => {
        const clerkUser = clerksForFilter.find((c) => c.id === ev.clerkId);
        const clerkName = clerkUser?.fullName || clerkUser?.email || ev.clerkId || '—';
        return [
          new Date(ev.date).toLocaleDateString(),
          new Date(ev.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          ev.type, ev.subtype, ev.productName,
          ev.productSku || '—', ev.category || '—',
          ev.quantity, ev.unit, ev.location || '—',
          clerkName,
        ];
      }),
      [],
      ['── PER-PRODUCT SUMMARY ──'],
      ['Product', 'SKU', 'Category', 'Total IN', 'Total OUT', 'Net', 'Unit', 'Current Stock'],
      ...movementSummary.map((s) => {
        const cur = movementMatchedItems.find((i) => i.name === s.productName);
        return [s.productName, s.productSku || '—', s.category || '—', s.totalIn, s.totalOut, s.netMovement, s.unit, cur?.quantity ?? '—'];
      }),
    ];
    downloadAoAAsXlsx(`inventory-movement-supervisor-${new Date().toISOString().slice(0, 10)}`, aoa, 'Inventory Movement');
  }

  function exportCsv() {
    const companyName = state.company?.name || 'Company';
    const generatedDate = new Date().toLocaleDateString();
    const periodText = useCustomDate && customDateFrom && customDateTo
      ? `${customDateFrom} to ${customDateTo}`
      : period;

    const aoa = [
      ['e-Cunga Supervisor Intelligence Report'],
      [''],
      ['Company', companyName],
      ['Generated Date', generatedDate],
      ['Report Period', periodText],
      [''],
      ['Summary Metrics'],
      ...reportRows,
      [''],
      ['Performance Metrics'],
      ['Average Approval Time (days)', avgApprovalTime],
      [''],
      ['Top Categories'],
      ['Category', 'Count', 'Percentage'],
      ...categorySplit.map((entry) => [
        entry.label,
        entry.count,
        `${Math.round((entry.count / splitTotal) * 100)}%`
      ]),
      [''],
      ['Waste / Loss Analytics'],
      ['Category', 'Value'],
      ...wasteRows.map((entry) => [entry.label, entry.value]),
      [''],
      ['Requisitions Summary'],
      ['Total Requisitions', filteredReqsByUser.length],
      ['Approved', reqsForReport.filter((r) => APPROVED_REQUISITION_STATUSES.has(r.status)).length],
      ['Rejected', reqsForReport.filter((r) => r.status === 'rejected').length],
      ['Pending', reqsForReport.filter((r) => r.status === 'submitted').length],
      [''],
      ['Clerk Performance'],
      ['Clerk Name', 'Total Requisitions', 'Approved', 'Rejected', 'Pending', 'Approval Rate', 'Avg Amount (RWF)'],
      ...clerkPerformanceData.map((c) => [
        c.clerkName,
        c.totalRequisitions,
        c.approvedRequisitions,
        c.rejectedRequisitions,
        c.pendingRequisitions,
        `${c.approvalRate}%`,
        c.avgAmount.toLocaleString(),
      ]),
    ];
    downloadAoAAsXlsx(`supervisor-ledger-report-${new Date().toISOString().slice(0, 10)}`, aoa, 'Supervisor Intelligence Report');
  }

  function exportPdf() {
    const companyName = state.company?.name || 'Company';
    const logoUrl     = state.company?.logoUrl || '';
    const periodText  = useCustomDate && customDateFrom && customDateTo
      ? `${customDateFrom} – ${customDateTo}`
      : period;
    // colour shorthands for KPI cards
    const C_PRIM_L  = '#f3e8ee';
    const C_GREEN_L = '#dcfce7';
    const C_AMBER_L = '#fef3c7';
    const C_BLUE_L  = '#dbeafe';

    createPdf({
      title: 'Supervisor Intelligence Report',
      companyName,
      logoUrl,
      subtitle: `Clerk performance, requisitions, financials — ${companyName}`,
      period: periodText,
    }).then((pdf) => {
      // ── KPI Cards ────────────────────────────────────────────────────────
      pdf.kpiRow([
        { label: 'Total Invoiced',  value: formatMoney(currentValue, 'RWF'),      bg: C_BLUE_L,  color: '#2563eb' },
        { label: 'Total Paid',      value: formatMoney(invoicePaidTotal, 'RWF'),  bg: C_GREEN_L, color: '#16a34a' },
        { label: 'Outstanding',     value: formatMoney(invoiceOutstanding, 'RWF'),bg: C_AMBER_L, color: '#d97706' },
        { label: 'Efficiency',      value: `${efficiency.toFixed(1)}%`,           bg: C_PRIM_L,  color: '#692751' },
      ]);
      pdf.kpiRow([
        { label: 'Total SKUs',       value: String(totalItems),                   bg: C_PRIM_L,  color: '#692751' },
        { label: 'Active Alerts',    value: String(activeAlerts),                 bg: activeAlerts > 0 ? C_AMBER_L : C_GREEN_L, color: activeAlerts > 0 ? '#d97706' : '#16a34a' },
        { label: 'Monthly Flux',     value: `${monthlyFlux.toFixed(1)}%`,         bg: C_BLUE_L,  color: '#2563eb' },
        { label: 'Avg Approval',     value: `${avgApprovalTime}d`,                bg: C_PRIM_L,  color: '#692751' },
      ]);

      // ── Top Categories ───────────────────────────────────────────────────
      pdf.section('Top Categories');
      pdf.table(
        ['Category', 'Count', 'Share'],
        categorySplit.map((e) => [e.label, String(e.count), `${Math.round((e.count / splitTotal) * 100)}%`]),
        { colWidths: [100, 42, 40] }
      );

      // ── Waste / Loss ─────────────────────────────────────────────────────
      pdf.section('Waste / Loss Analytics');
      pdf.table(
        ['Category', 'Value'],
        wasteRows.map((e) => [e.label, String(e.value)]),
        { colWidths: [110, 72] }
      );

      // ── Requisitions ─────────────────────────────────────────────────────
      const approved = reqsForReport.filter((r) => APPROVED_REQUISITION_STATUSES.has(r.status)).length;
      const rejected = reqsForReport.filter((r) => r.status === 'rejected').length;
      const pending  = reqsForReport.filter((r) => r.status === 'submitted').length;
      pdf.section('Requisitions Summary', { count: filteredReqsByUser.length });
      pdf.table(
        ['Status', 'Count', 'Rate'],
        [
          ['Total',             String(filteredReqsByUser.length), '100%'],
          ['Approved',          String(approved),                  filteredReqsByUser.length ? `${Math.round(approved/filteredReqsByUser.length*100)}%` : '—'],
          ['Rejected',          String(rejected),                  filteredReqsByUser.length ? `${Math.round(rejected/filteredReqsByUser.length*100)}%` : '—'],
          ['Pending',           String(pending),                   filteredReqsByUser.length ? `${Math.round(pending/filteredReqsByUser.length*100)}%` : '—'],
        ],
        { colWidths: [90, 36, 56] }
      );

      // ── Top Performing Clerks ────────────────────────────────────────────
      pdf.section('Top Performing Clerks', { count: clerkPerformanceData.length });
      pdf.table(
        ['Clerk', 'Reqs', 'Approved', 'Rejected', 'Rate', 'Avg (RWF)'],
        clerkPerformanceData.slice(0, 12).map((c) => [
          c.clerkName,
          String(c.totalRequisitions),
          String(c.approvedRequisitions),
          String(c.rejectedRequisitions),
          `${c.approvalRate}%`,
          c.avgAmount.toLocaleString(),
        ]),
        { colWidths: [50, 20, 22, 22, 22, 46] }
      );

      pdf.save(`supervisor-ledger-report-${new Date().toISOString().slice(0, 10)}`);
    });
  }

  function scheduleWeekly() {
    const nextMonday = new Date();
    nextMonday.setDate(nextMonday.getDate() + ((8 - nextMonday.getDay()) % 7 || 7));
    nextMonday.setHours(8, 0, 0, 0);
    const end = new Date(nextMonday);
    end.setHours(end.getHours() + 1);
    const formatIcs = (value: Date) =>
      value
        .toISOString()
        .replace(/[-:]/g, '')
        .replace(/\.\d{3}Z$/, 'Z');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      `DTSTART:${formatIcs(nextMonday)}`,
      `DTEND:${formatIcs(end)}`,
      'RRULE:FREQ=WEEKLY;COUNT=12',
      'SUMMARY:e-Cunga Weekly Supervisor Ledger',
      'DESCRIPTION:Recurring supervisor intelligence report review.',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'supervisor-weekly-ledger.ics';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className={ui.supervisorReportBoard}>
      <div className={ui.supervisorReportTop}>
        <div>
          <h1 className={ui.supervisorReportTitle}>{t('app.supervisor.reportTitle')}</h1>
          <div className={ui.analyticsKpiStrip} role="group" aria-label="Report summary">
            <span className={ui.analyticsKpiChip}>
              <strong>{formatMoney(currentValue, 'RWF')}</strong>
              <span className={ui.analyticsKpiChipLabel}>invoiced</span>
            </span>
            <span className={ui.analyticsKpiChip}>
              <strong style={{ color: '#16a34a' }}>{formatMoney(invoicePaidTotal, 'RWF')}</strong>
              <span className={ui.analyticsKpiChipLabel}>paid</span>
            </span>
            <span className={ui.analyticsKpiChip}>
              <strong style={{ color: invoiceOutstanding > 0 ? '#ca8a04' : 'inherit' }}>{formatMoney(invoiceOutstanding, 'RWF')}</strong>
              <span className={ui.analyticsKpiChipLabel}>outstanding</span>
            </span>
            <span className={ui.analyticsKpiChip}>
              <strong>{stockForReport.length}</strong>
              <span className={ui.analyticsKpiChipLabel}>SKUs</span>
            </span>
            <span className={ui.analyticsKpiChip}>
              <strong>{reqsForReport.length}</strong>
              <span className={ui.analyticsKpiChipLabel}>reqs</span>
            </span>
            <button
              type="button"
              className={ui.analyticsKpiChip}
              style={{ cursor: 'pointer', background: 'transparent', border: 'none', padding: 0, font: 'inherit', textAlign: 'inherit' }}
              onClick={() => {
                const el = document.getElementById('supervisor-report-invoices-section');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
              title="Click to view processed invoices and supporting documents"
            >
              <strong>{invoicesScoped.length}</strong>
              <span className={ui.analyticsKpiChipLabel}>invoices (view)</span>
            </button>
            <span className={ui.analyticsKpiChip}>
              <strong>{efficiency.toFixed(0)}%</strong>
              <span className={ui.analyticsKpiChipLabel}>efficiency</span>
            </span>
          </div>
        </div>
        <div className={ui.supervisorReportPeriod}>
          {[
            ['30d', 'Last 30 Days'],
            ['quarter', 'Quarterly'],
            ['year', 'Yearly'],
            ['custom', 'Custom Range'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={period === value ? `${ui.supervisorReportPeriodBtn} ${ui.supervisorReportPeriodBtnActive}` : ui.supervisorReportPeriodBtn}
              onClick={() => {
                setPeriod(value);
                if (value === 'custom') {
                  setUseCustomDate(true);
                } else {
                  setUseCustomDate(false);
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {useCustomDate && (
          <div className={ui.reportCustomDateRow}>
            <label className={ui.reportCustomDateLabel}>
              From
              <input
                type="date"
                className={ui.reportCustomDateInput}
                value={customDateFrom}
                onChange={(e) => setCustomDateFrom(e.target.value)}
              />
            </label>
            <span className={ui.reportCustomDateSep}>–</span>
            <label className={ui.reportCustomDateLabel}>
              To
              <input
                type="date"
                className={ui.reportCustomDateInput}
                value={customDateTo}
                onChange={(e) => setCustomDateTo(e.target.value)}
              />
            </label>
            <span className={`${ui.reportCustomDateHint} ${customDateFrom && customDateTo ? ui.reportCustomDateHintActive : ''}`}>
              {customDateFrom && customDateTo ? 'Custom range active' : 'Select start and end date'}
            </span>
          </div>
        )}
      </div>

      {/* Inventory Movement Section */}
      <section className={ui.analyticsLogCard}>
        <div className={ui.analyticsSectionHead}>
          <h2 className={ui.analyticsSectionTitle}>Inventory Movement</h2>
          <button type="button" className={ui.analyticsLinkBtn} onClick={() => setShowMovementSection(!showMovementSection)}>
            {showMovementSection ? 'Hide' : 'Show'}
          </button>
        </div>
        {showMovementSection && (
          <div>
            {/* ── Full unified filter bar (was global, now inside movement section) ─ */}
            <div className={`${ui.portalFilterBar} ${ui.reportsFilterToolbar}`} role="search" style={{ flexWrap: 'wrap', marginBottom: '0.85rem' }}>
              <label className={ui.portalFilterField}>
                <span className={ui.portalFilterLabel}>Warehouse</span>
                <InventoryFilterSelect value={repWarehouse} onChange={setRepWarehouse}
                  options={[{ value: 'all', label: 'All locations' }, ...reportWarehouses.map((w) => ({ value: w, label: w }))]} />
              </label>
              <label className={ui.portalFilterField}>
                <span className={ui.portalFilterLabel}>Category</span>
                <InventoryFilterSelect value={repCategory} onChange={setRepCategory}
                  options={[{ value: 'all', label: 'All categories' }, ...reportCategories.map((c) => ({ value: c, label: categoryFilterOptionLabel(c, state.company) }))]} />
              </label>
              <label className={ui.portalFilterField}>
                <span className={ui.portalFilterLabel}>Clerk</span>
                <InventoryFilterSelect value={selectedUserFilter}
                  onChange={(v) => { setSelectedUserFilter(v); setMovementClerkFilter(v); }}
                  options={[{ value: 'all', label: 'All Clerks' }, ...clerksForFilter.map((c) => ({ value: c.id, label: c.fullName || c.email }))]} />
              </label>
              <label className={ui.portalFilterField}>
                <span className={ui.portalFilterLabel}>Movement type</span>
                <InventoryFilterSelect value={movementTypeFilter} onChange={setMovementTypeFilter}
                  options={[{ value: 'all', label: 'All types' }, { value: 'IN', label: '↑ IN only' }, { value: 'OUT', label: '↓ OUT only' }]} />
              </label>
              {movementProductNames.length > 0 && (
                <label className={ui.portalFilterField}>
                  <span className={ui.portalFilterLabel}>Drill into product</span>
                  <InventoryFilterSelect value={movementSelectedProduct} onChange={setMovementSelectedProduct}
                    options={[{ value: '', label: `All (${movementProductNames.length})` }, ...movementProductNames.map((name) => ({ value: name, label: name }))]} />
                </label>
              )}
              <label className={`${ui.portalFilterField} ${ui.portalFilterFieldSearch}`}>
                <span className={ui.portalFilterLabel}>Search product</span>
                <input className={ui.portalFilterSearch} placeholder="SKU or name…" value={repSearch}
                  onChange={(e) => { setRepSearch(e.target.value); setMovementSearch(e.target.value); setMovementSelectedProduct(''); }} />
              </label>
              <ClearFiltersIconButton title={t('common.clearFiltersAria')} onClick={() => {
                setRepCategory('all'); setRepWarehouse('all'); setRepSearch('');
                setRepReqStatus('all'); setRepStockStatus('all'); setSelectedUserFilter('all');
                setMovementSearch(''); setMovementSelectedProduct(''); setMovementTypeFilter('all'); setMovementClerkFilter('all');
              }} />
              <button type="button" className={ui.analyticsDownloadBtn} onClick={downloadMovementReport}>Export Excel</button>
              <span className={ui.portalFilterMeta}>{movementDisplayEvents.length} events</span>
            </div>

            {/* Product summary chips removed — use the "Drill into product" dropdown filter above */}

            <p className={ui.movementMeta}>
              {movementDisplayEvents.length} events
              {movementSelectedProduct ? ` · product: "${movementSelectedProduct}"` : ''}
              {movementTypeFilter !== 'all' ? ` · type: ${movementTypeFilter}` : ''}
              {movementClerkFilter !== 'all' ? ` · clerk: ${clerksForFilter.find((c) => c.id === movementClerkFilter)?.fullName || movementClerkFilter}` : ''}
            </p>

            {/* ── Movement events table ────────────────────────────────── */}
            {movementDisplayEvents.length > 0 ? (
              <div className={ui.movementTableWrap}>
                <table className={ui.movementTable}>
                  <thead className={ui.movementTableHead}>
                    <tr>
                      {['Date', 'Type', 'Product', 'SKU', 'Movement', 'Location', 'Purpose / Ref', 'Clerk'].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {movementDisplayEvents.slice(0, 200).map((ev) => {
                      const clerkUser = clerksForFilter.find((c) => c.id === ev.clerkId);
                      const clerkName = clerkUser?.fullName || clerkUser?.email || (ev.clerkId ? ev.clerkId.slice(0, 8) + '…' : '—');
                      return (
                        <tr key={ev.id} className={ui.movementTableRow}>
                          <td className={`${ui.movementTableCell} ${ui.movementCellMuted}`} style={{ whiteSpace: 'nowrap' }}>
                            {new Date(ev.date).toLocaleDateString()}<br />
                            <span style={{ fontSize: '0.68rem' }}>{new Date(ev.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </td>
                          <td className={ui.movementTableCell}>
                            <span className={`${ui.movementTypeBadge} ${ev.type === 'IN' ? ui.movementTypeBadgeIn : ui.movementTypeBadgeOut}`}>{ev.type}</span>
                            <span className={ui.movementSubtype}>{ev.subtype}</span>
                          </td>
                          <td className={`${ui.movementTableCell} ${ui.movementCellBold}`} title={ev.productName}>{ev.productName}</td>
                          <td className={`${ui.movementTableCell} ${ui.movementCellMuted}`}>{ev.productSku || '—'}</td>
                          <td className={`${ui.movementTableCell} ${ev.type === 'IN' ? ui.movementQtyIn : ui.movementQtyOut}`}>
                            {formatMovementQty(ev.type, ev.quantity, ev.unit)}
                          </td>
                          <td className={`${ui.movementTableCell} ${ui.movementCellMuted}`}>{ev.location || '—'}</td>
                          <td className={`${ui.movementTableCell} ${ui.movementCellMuted}`} style={{ maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={ev.purpose}>{ev.purpose || ev.reference || '—'}</td>
                          <td className={`${ui.movementTableCell}`} style={{ fontWeight: 600, fontSize: '0.78rem' }}>{clerkName}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {movementDisplayEvents.length > 200 && (
                  <p className={ui.movementTableOverflow}>
                    Showing 200 of {movementDisplayEvents.length} — export for full data
                  </p>
                )}
              </div>
            ) : (
              <p className={ui.movementMeta} style={{ fontStyle: 'italic' }}>
                No movement data for this filter combination in the selected period.
              </p>
            )}

            {/* ── Net movement summary table ───────────────────────────── */}
            {movementSummary.length > 1 && !movementSelectedProduct && movementTypeFilter === 'all' && (
              <div className={ui.movementSummaryWrap}>
                <h3 className={ui.movementSummaryTitle}>Net movement by product</h3>
                <div className={ui.movementTableWrap}>
                  <table className={ui.movementTable}>
                    <thead className={ui.movementTableHead}>
                      <tr>
                        {['Product', 'Category', 'IN', 'OUT', 'Net', 'Unit', 'Current Stock'].map((h) => (
                          <th key={h} style={{ textAlign: h === 'Product' || h === 'Category' ? 'left' : 'right' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {movementSummary.map((s) => {
                        const cur = movementMatchedItems.find((i) => i.name === s.productName);
                        const net = s.netMovement;
                        return (
                          <tr key={s.productName} className={ui.movementTableRow}>
                            <td className={`${ui.movementTableCell} ${ui.movementCellBold}`} title={s.productName}>{s.productName}</td>
                            <td className={`${ui.movementTableCell} ${ui.movementCellMuted}`}>{s.category || '—'}</td>
                            <td className={`${ui.movementTableCell} ${ui.movementChipIn}`} style={{ textAlign: 'right' }}>{s.totalIn}</td>
                            <td className={`${ui.movementTableCell} ${ui.movementChipOut}`} style={{ textAlign: 'right' }}>{s.totalOut}</td>
                            <td className={`${ui.movementTableCell} ${net >= 0 ? ui.movementNetPos : ui.movementNetNeg}`} style={{ textAlign: 'right' }}>{net >= 0 ? `+${net}` : net}</td>
                            <td className={`${ui.movementTableCell} ${ui.movementCellMuted}`} style={{ textAlign: 'right' }}>{s.unit}</td>
                            <td className={ui.movementTableCell} style={{ textAlign: 'right', fontWeight: 600 }}>{cur?.quantity ?? '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Supplier Relationship Download Section */}
      <section className={ui.analyticsLogCard}>
        <div className={ui.analyticsSectionHead}>
          <h2 className={ui.analyticsSectionTitle}>Supplier Relationship Report</h2>
          <button type="button" className={ui.analyticsLinkBtn} onClick={() => setShowSupplierDownload(!showSupplierDownload)}>
            {showSupplierDownload ? 'Hide' : 'Show'}
          </button>
        </div>
        {showSupplierDownload && (
          <div>
            {/* ── Supplier filter bar ───────────────────────────────── */}
            <div className={`${ui.portalFilterBar} ${ui.reportsFilterToolbar}`} style={{ flexWrap: 'wrap', marginBottom: '0.85rem' }}>
              <label className={ui.portalFilterField}>
                <span className={ui.portalFilterLabel}>Supplier</span>
                <InventoryFilterSelect
                  value={supplierSearch}
                  onChange={setSupplierSearch}
                  options={[
                    { value: '', label: 'All suppliers' },
                    ...supplierRelationshipData.map((s) => ({ value: s.supplierName, label: s.supplierName })),
                  ]}
                />
              </label>
              <label className={ui.portalFilterField}>
                <span className={ui.portalFilterLabel}>Sort by</span>
                <InventoryFilterSelect
                  value={supplierSortBy}
                  onChange={setSupplierSortBy}
                  options={[
                    { value: 'reqs', label: 'Most requisitions' },
                    { value: 'amount', label: 'Highest amount' },
                    { value: 'rate', label: 'Best approval rate' },
                  ]}
                />
              </label>
              <label className={ui.portalFilterField}>
                <span className={ui.portalFilterLabel}>Min reqs</span>
                <input
                  type="number"
                  className={ui.portalFilterSearch}
                  min={0}
                  value={supplierMinReqs || ''}
                  onChange={(e) => setSupplierMinReqs(Number(e.target.value) || 0)}
                  placeholder="0"
                  style={{ maxWidth: '72px' }}
                />
              </label>
              <button type="button" className={ui.analyticsDownloadBtn} onClick={downloadSupplierRelationship}>
                Export Excel
              </button>
              {(supplierSearch || supplierSortBy !== 'reqs' || supplierMinReqs > 0) && (
                <button type="button" className={ui.analyticsLinkBtn}
                  onClick={() => { setSupplierSearch(''); setSupplierSortBy('reqs'); setSupplierMinReqs(0); }}>
                  Clear
                </button>
              )}
              <span className={ui.portalFilterMeta}>
                {filteredSupplierData.length} supplier{filteredSupplierData.length !== 1 ? 's' : ''}
              </span>
            </div>
            <div style={{ marginTop: '1rem', maxHeight: '400px', overflowY: 'auto', border: '1px solid var(--ec-border)', borderRadius: '0.375rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead style={{ position: 'sticky', top: 0, background: 'var(--ec-bg)' }}>
                  <tr>
                    <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Supplier Name</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Total Requisitions</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Total Amount (RWF)</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Approved</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Rejected</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Approval Rate</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Avg Amount (RWF)</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSupplierData.map((s) => {
                    const approvalRate = s.totalRequisitions > 0 ? Math.round((s.approvedRequisitions / s.totalRequisitions) * 100) : 0;
                    const avgAmount = s.totalRequisitions > 0 ? Math.round(s.totalAmount / s.totalRequisitions) : 0;
                    return (
                      <tr key={s.supplierId} style={{ borderBottom: '1px solid var(--ec-border)' }}>
                        <td style={{ padding: '0.5rem' }}>{s.supplierName}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'right' }}>{s.totalRequisitions}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'right' }}>{s.totalAmount.toLocaleString()}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'right', color: 'rgb(34 197 94)' }}>{s.approvedRequisitions}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'right', color: 'rgb(220 38 38)' }}>{s.rejectedRequisitions}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                          <span style={{
                            padding: '0.25rem 0.5rem',
                            borderRadius: '0.25rem',
                            backgroundColor: approvalRate >= 80 ? 'rgb(34 197 94)' : approvalRate >= 50 ? 'rgb(234 179 8)' : 'rgb(220 38 38)',
                            color: 'white',
                            fontSize: '0.7rem',
                            fontWeight: 600
                          }}>
                            {approvalRate}%
                          </span>
                        </td>
                        <td style={{ padding: '0.5rem', textAlign: 'right' }}>{avgAmount.toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Clerk Performance Table — rendered on screen */}
      {clerkPerformanceData.length > 0 && (
        <section className={ui.analyticsLogCard} style={{ marginTop: '1.5rem' }}>
          <div className={ui.analyticsSectionHead}>
            <h2 className={ui.analyticsSectionTitle}>Clerk Performance</h2>
            <button type="button" className={ui.analyticsDownloadBtn} onClick={exportCsv}>
              Export Excel
            </button>
          </div>
          <div style={{ overflowX: 'auto', borderRadius: '0.5rem', border: '1px solid var(--ec-border)', marginTop: '1rem' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead style={{ background: 'var(--ec-bg)' }}>
                <tr>
                  {['Clerk', 'Total Reqs', 'Approved', 'Rejected', 'Pending', 'Approval Rate', 'Avg Amount (RWF)'].map((h) => (
                    <th key={h} style={{ padding: '0.5rem 0.75rem', textAlign: h === 'Clerk' ? 'left' : 'right', borderBottom: '1px solid var(--ec-border)', fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {clerkPerformanceData.map((c) => (
                  <tr key={c.clerkId} style={{ borderBottom: '1px solid var(--ec-border)' }}>
                    <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>{c.clerkName}</td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>{c.totalRequisitions}</td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', color: '#16a34a', fontWeight: 600 }}>{c.approvedRequisitions}</td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{c.rejectedRequisitions}</td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', color: '#ca8a04' }}>{c.pendingRequisitions}</td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>
                      <span style={{
                        display: 'inline-block', padding: '2px 8px', borderRadius: 4, fontSize: '0.75rem', fontWeight: 700,
                        background: c.approvalRate >= 80 ? '#16a34a' : c.approvalRate >= 50 ? '#ca8a04' : '#dc2626',
                        color: 'white',
                      }}>
                        {c.approvalRate}%
                      </span>
                    </td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>{c.avgAmount.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className={ui.supervisorReportGrid}>
        <section className={ui.supervisorReportTrendCard}>
          <div className={ui.supervisorReportCardHead}>
            <h2 className={ui.supervisorReportCardTitle}>Invoices processed (6 mo)</h2>
            <div className={ui.supervisorReportValueBlock}>
              <strong>{invoicesScoped.length}</strong>
              <span>{formatMoney(currentValue, 'RWF')} invoiced · {formatMoney(invoicePaidTotal, 'RWF')} paid</span>
            </div>
          </div>

          <div className={`${ui.analyticsChartGrid} ${ui.analyticsChartGridTall}`}>
            <div className={ui.lineChartPlot}>
              <div className={ui.lineChartMain}>
                <svg
                  ref={reportTrendSvgRef}
                  viewBox={`0 0 ${SUP_REPORT_VB_W} ${SUP_REPORT_VB_H}`}
                  className={`${ui.supervisorReportTrendSvg} ${ui.analyticsChartSvgTall}`}
                  style={{ fontFamily: 'inherit' }}
                  preserveAspectRatio="none"
                  role="img"
                  aria-label="Monthly invoice totals trend"
                  onMouseMove={(e) => {
                    if (!nT) return;
                    const el = reportTrendSvgRef.current;
                    if (!el) return;
                    const r = el.getBoundingClientRect();
                    const px = e.clientX - r.left;
                    const w = r.width || 1;
                    const x = (px / w) * 400;
                    
                    let bestI = 0;
                    let bestD = Number.POSITIVE_INFINITY;
                    for (let i = 0; i < txT.length; i++) {
                      const d = Math.abs(txT[i] - x);
                      if (d < bestD) {
                        bestD = d;
                        bestI = i;
                      }
                    }
                    setHoveredTrend({
                      idx: bestI,
                      x: txT[bestI],
                      y: tyT[bestI],
                      pctX: (txT[bestI] / 400) * 100,
                      label: trendMonths[bestI],
                      value: trendValues[bestI],
                    });
                  }}
                  onMouseLeave={() => setHoveredTrend(null)}
                >
                  <defs>
                    <linearGradient id={`${trendGradId}-sup`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--ec-primary)" stopOpacity="0.15" />
                      <stop offset="100%" stopColor="var(--ec-primary)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {reportTrendYTicks.map((tk) => (
                    <g key={tk.value}>
                      <line
                        x1={SUP_REPORT_PAD_X}
                        y1={tk.y}
                        x2={400 - SUP_REPORT_PAD_X}
                        y2={tk.y}
                        stroke="var(--ec-chart-grid)"
                        strokeWidth="0.5"
                        vectorEffect="non-scaling-stroke"
                      />
                      <text
                        x={SUP_REPORT_PAD_X - 6}
                        y={tk.y}
                        textAnchor="end"
                        dominantBaseline="middle"
                        fontSize="10"
                        fill="var(--ec-text)"
                        style={{ 
                          fontWeight: 800, 
                          pointerEvents: 'none',
                          fontFamily: 'var(--ec-font-sans)',
                          letterSpacing: '-0.04em'
                        }}
                      >
                        {tk.value > 999999 ? `${(tk.value / 1000000).toFixed(1)}M` : tk.value > 999 ? `${(tk.value / 1000).toFixed(0)}k` : tk.value}
                      </text>
                    </g>
                  ))}
                  {trendAreaDT ? (
                    <>
                      <path d={trendAreaDT} fill={`url(#${trendGradId}-sup)`} />
                      <path
                        d={trendLineDT}
                        fill="none"
                        stroke="var(--ec-primary)"
                        strokeWidth="3"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                      />
                      {txT.map((x, i) => (
                        <circle
                          key={i}
                          cx={x}
                          cy={tyT[i]}
                          r={hoveredTrend?.idx === i ? "4" : "1.5"}
                          fill={hoveredTrend?.idx === i ? "var(--ec-primary)" : "var(--ec-white)"}
                          stroke="var(--ec-primary)"
                          strokeWidth={hoveredTrend?.idx === i ? "0" : "1.5"}
                          style={{ transition: 'all 0.2s ease' }}
                        />
                      ))}
                    </>
                  ) : null}
                </svg>
                {hoveredTrend && (
                  <div 
                    className={ui.clerkChartTooltip} 
                    style={{ 
                      left: `${hoveredTrend.pctX}%`,
                      top: '20px',
                      transform: 'translateX(-50%)',
                      pointerEvents: 'none'
                    }}
                  >
                    <p style={{ margin: 0, fontWeight: 700, fontSize: '0.75rem' }}>{hoveredTrend.label}</p>
                    <p style={{ margin: '2px 0 0', fontSize: '0.88rem', fontWeight: 800, color: 'var(--ec-primary)' }}>
                      {formatMoney(hoveredTrend.value, 'RWF')}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className={ui.supervisorReportMonthRow}>
            {trendMonths.map((month, idx) => (
              <span key={`${month}-${idx}`}>
                {month}
              </span>
            ))}
          </div>

          {invoicesScoped.length > 0 && (
            <div id="supervisor-report-invoices-section" style={{ marginTop: '1.5rem', borderTop: '1px solid var(--ec-border)', paddingTop: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800 }}>
                  Processed Invoices & Supporting Documents ({invoicesScoped.length})
                </h3>
              </div>
              <div style={{ overflowX: 'auto', borderRadius: '0.5rem', border: '1px solid var(--ec-border)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead style={{ background: 'var(--ec-bg)' }}>
                    <tr>
                      {['Invoice # / Ref', 'Requisition', 'Supplier', 'Amount', 'Status', 'Supporting Documents'].map((h) => (
                        <th key={h} style={{ padding: '0.5rem 0.75rem', textAlign: h === 'Amount' ? 'right' : 'left', borderBottom: '1px solid var(--ec-border)', fontWeight: 700, whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {invoicesScoped.map((inv: LegacyInvoice) => {
                      const req = state.requisitions.find((r) => String(r.id) === String(inv.requisitionId || inv.stockRequestId));
                      const proformaUrl = resolvePortalDocumentUrl(inv.attachmentUrl);
                      const finalUrl = resolvePortalDocumentUrl(inv.finalInvoiceUrl);
                      const deliveryUrl = resolvePortalDocumentUrl(inv.deliveryNoteUrl || req?.deliveryNote);
                      const payProofUrl = resolvePortalDocumentUrl(inv.paymentProofUrl);

                      return (
                        <tr key={inv.id || inv._id} style={{ borderBottom: '1px solid var(--ec-border)' }}>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 700 }}>
                            {inv.invoiceNumber || inv.reference || String(inv.id || inv._id).slice(0, 10)}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem', color: 'var(--ec-muted)' }}>
                            {req?.title || inv.requisitionId || '—'}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>{inv.supplierName || '—'}</td>
                          <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 700, color: 'var(--ec-primary)' }}>
                            {formatMoney(inv.amount, 'RWF')}
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            <span style={{
                              display: 'inline-block',
                              padding: '2px 8px',
                              borderRadius: 4,
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              background: inv.status === 'paid' ? '#dcfce7' : '#fef3c7',
                              color: inv.status === 'paid' ? '#166534' : '#92400e',
                            }}>
                              {inv.status}
                            </span>
                          </td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                              {proformaUrl && (
                                <button
                                  type="button"
                                  className={ui.invoiceDocBtn}
                                  onClick={() => window.open(proformaUrl, '_blank', 'noopener,noreferrer')}
                                  title="View Proforma / Supporting Document"
                                  style={{ padding: '3px 8px', fontSize: '0.75rem', cursor: 'pointer' }}
                                >
                                  📄 Supporting Doc
                                </button>
                              )}
                              {finalUrl && (
                                <button
                                  type="button"
                                  className={ui.invoiceDocBtn}
                                  onClick={() => window.open(finalUrl, '_blank', 'noopener,noreferrer')}
                                  title="View Final Invoice"
                                  style={{ padding: '3px 8px', fontSize: '0.75rem', cursor: 'pointer' }}
                                >
                                  🧾 Final Invoice
                                </button>
                              )}
                              {deliveryUrl && (
                                <button
                                  type="button"
                                  className={ui.invoiceDocBtn}
                                  onClick={() => window.open(deliveryUrl, '_blank', 'noopener,noreferrer')}
                                  title="View Delivery Note"
                                  style={{ padding: '3px 8px', fontSize: '0.75rem', cursor: 'pointer' }}
                                >
                                  📦 Delivery Note
                                </button>
                              )}
                              {payProofUrl && (
                                <button
                                  type="button"
                                  className={ui.invoiceDocBtn}
                                  onClick={() => window.open(payProofUrl, '_blank', 'noopener,noreferrer')}
                                  title="View Payment Proof"
                                  style={{ padding: '3px 8px', fontSize: '0.75rem', cursor: 'pointer' }}
                                >
                                  💳 Payment Proof
                                </button>
                              )}
                              {!proformaUrl && !finalUrl && !deliveryUrl && !payProofUrl && (
                                <span style={{ color: 'var(--ec-muted)', fontSize: '0.75rem' }}>No document uploaded</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        <div className={ui.supervisorReportDonutPair}>
          <section className={ui.supervisorReportCategoryCard}>
            <h2 className={ui.supervisorReportCardTitle}>Products mix by category</h2>
            <div className={ui.analyticsDonutRow}>
              <div
                className={`${ui.analyticsDonut} ${ui.analyticsDonutLg}`}
                style={{
                  background:
                    splitTotal > 0
                      ? `conic-gradient(${conicGradientFromSlices(categoryDonutSlices.map((s) => ({ count: s.count, color: s.color })))})`
                      : 'rgb(226 232 240)',
                }}
                role="img"
                aria-label="Category distribution"
              />
              <div className={ui.analyticsDonutLabel}>
                <strong>{categoryDonutPct[0] ?? 0}%</strong>
                <span>top</span>
              </div>
              <ul className={ui.analyticsLegend}>
                {categorySplit.map((entry, index) => (
                  <li key={entry.label} className={ui.analyticsLegendRow}>
                    <span
                      className={ui.analyticsLegendSwatch}
                      style={{ background: REPORT_SLICE_COLORS[index % REPORT_SLICE_COLORS.length] }}
                    />
                    <span className={ui.analyticsLegendName}>{categoryFilterOptionLabel(entry.label, state.company)}</span>
                    <span className={ui.analyticsLegendPct}>{categoryDonutPct[index]}%</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className={ui.supervisorReportWasteCard}>
            <div className={ui.supervisorReportCardHead}>
              <h2 className={ui.supervisorReportCardTitle}>Waste / loss signals</h2>
              <button type="button" className={ui.supervisorReportDetailBtn} onClick={() => navigate('/app/supervisor/monitoring')}>
                Monitoring
                <svg width={14} height={14} viewBox="0 0 24 24" fill="none" style={{ marginLeft: '6px' }}>
                  <path d="M5 12h14M12 5l7 7-7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className={ui.analyticsDonutRow}>
              <div
                className={ui.analyticsDonut}
                style={{
                  background:
                    wasteTotalUnits > 0
                      ? `conic-gradient(${conicGradientFromSlices(wasteDonutSlices)})`
                      : 'rgb(226 232 240)',
                }}
                role="img"
                aria-label="Waste composition"
              />
              <div className={ui.analyticsDonutLabel}>
                <strong>{wasteRows.reduce((s, e) => s + e.value, 0)}</strong>
                <span>signals</span>
              </div>
              <ul className={ui.analyticsLegend}>
                {wasteDonutSlices.map((s, i) => (
                  <li key={s.name} className={ui.analyticsLegendRow}>
                    <span className={ui.analyticsLegendSwatch} style={{ background: s.color }} />
                    <span className={ui.analyticsLegendName}>{s.name}</span>
                    <span className={ui.analyticsLegendQty}>{s.value}</span>
                    <span className={ui.analyticsLegendPct}>{wasteDonutPct[i]}%</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className={ui.analyticsMicroBars} aria-hidden>
              {wasteRows.map((entry) => (
                <div
                  key={entry.label}
                  className={ui.analyticsMicroBar}
                  style={{ height: `${Math.max(10, (entry.value / maxWaste) * 100)}%` }}
                />
              ))}
            </div>
          </section>
        </div>

        <aside className={ui.supervisorReportExportCard}>
          <h2 className={ui.supervisorReportExportTitle}>Export</h2>
          <p className={ui.supervisorReportExportMeta}>PDF · Excel · Calendar</p>
          <div className={ui.supervisorReportExportCols}>
            <div className={ui.supervisorReportExportActions}>
              <button type="button" className={ui.supervisorReportActionBtn} onClick={exportPdf}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px', verticalAlign: 'middle' }}>
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/>
                </svg>
                Export PDF
              </button>
              <button type="button" className={ui.supervisorReportActionBtn} onClick={exportCsv}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '5px', verticalAlign: 'middle' }}>
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><polyline points="16 13 12 17 8 13"/><line x1="12" y1="17" x2="12" y2="9"/>
                </svg>
                Export Excel
              </button>
              <button type="button" className={ui.supervisorReportActionBtn} onClick={scheduleWeekly}>
                Schedule Weekly
              </button>
            </div>
          </div>
        </aside>
      </div>

      <div className={ui.supervisorReportStats}>
        <article className={ui.supervisorReportStatCard}>
          <span>Total Items</span>
          <strong>{totalItems.toLocaleString()}</strong>
        </article>
        <article className={ui.supervisorReportStatCard}>
          <span>Active Alerts</span>
          <strong>{String(activeAlerts).padStart(2, '0')}</strong>
        </article>
        <article className={ui.supervisorReportStatCard}>
          <span>Monthly Flux</span>
          <strong>{monthlyFlux >= 0 ? '+' : ''}{monthlyFlux.toFixed(1)}%</strong>
        </article>
        <article className={ui.supervisorReportStatCard}>
          <span>Efficiency</span>
          <strong>{efficiency.toFixed(1)}%</strong>
        </article>
      </div>
    </div>
  );
});

export function SupervisorMessages() {
  return <PortalMessagingHub role="supervisor" />;
}

export function SupervisorPlaceholder({ title, body }: { title: ReactNode; body: ReactNode }) {
  return (
    <div className={ui.panel}>
      <h2 className={ui.panelTitle}>{title}</h2>
      <p className={ui.muted}>{body}</p>
    </div>
  );
}
