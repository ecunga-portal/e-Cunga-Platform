import { EditDraftRequisitionModal } from '../../components/EditDraftRequisitionModal.tsx';
import React, {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  type SVGProps,
} from 'react';
import * as XLSX from 'xlsx';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { categoryFilterOptionLabel } from '../../lib/formatters.ts';
import {
  HEALTHCARE_STOCK_CATEGORIES,
  isHealthcareCompany,
  normalizeToHealthcareCategory,
} from '../../constants/ecosystemCatalog.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { notificationsForRole, usePortalData } from '../../context/PortalStateContext.tsx';
import { getClerkVisibleRecords, normalizeOrgScopePart } from '../../utils/orgScope.ts';
import ListPageControls from '../../components/ListPageControls.tsx';
import { usePagedList } from '../../hooks/usePagedList.ts';
import { useShellSearchQuery } from '../../hooks/useShellSearchQuery.ts';
import { getClerkRangeBounds, isoInRange } from '../../utils/reportFilters.ts';
import {
  buildInventoryMovement,
  formatMovementQty,
  isInitialConsumption,
  isAdjustmentConsumption,
  isRealUsageConsumption,
  type ConsumptionLike,
} from '../../utils/inventoryMovement.ts';
import { REQUISITION_AFTER_SUPERVISOR_APPROVAL } from '../../utils/requisitionWorkflow.ts';
import { filterMasterRecommendations } from '../../utils/filterMasterRecommendations.ts';
import { SearchIcon, TrashIcon, CheckIcon, CloseIcon, DownloadIcon } from '../../components/Icons.tsx';
import { RequisitionPdfModal, downloadRequisitionPdf } from '../../components/RequisitionPdfModal.tsx';
import { DocumentViewerModal, resolvePortalDocumentUrl } from '../../components/InvoiceDocumentActions.tsx';
import { downloadAoAAsXlsx, buildExcelHeader, type XlsxCell } from '../../utils/downloadXlsx.ts';
import { createPdf } from '../../utils/buildPdf.ts';
import { InventoryFilterSelect } from '../../components/InventoryFilterSelect.tsx';
import PortalMessagingHub from './messaging/PortalMessagingHub.tsx';
import { useFlash } from '../../context/FlashContext.tsx';
import { apiUploadMedia } from '../../api/client.ts';
import ui from './DashboardUi.module.css';
import {
  ClearFiltersIconButton,
  formatDate,
  formatDateTime,
  formatIsoDateOnly,
  stockStatus,
  workflowLabel,
  type DateInput,
} from './roleUi.tsx';
import type { Translate } from '../../i18n/I18nContext.tsx';
import type { PortalWorkspaceState, RequisitionLineInput } from '../../context/PortalStateContext.tsx';
import type { OrgScoped } from '../../utils/orgScope.ts';
import type { SessionUser } from '../../types/user.ts';
import type {
  Consumption,
  Invoice,
  PortalNotification,
  PortalUser,
  Requisition,
  RequisitionPriority,
  StockItem,
} from '../../types/portal.ts';

/** Requisitions as read here; older rows may still carry `_id` / `createdAt`. */
type ClerkRequisition = Requisition & { _id?: string; createdAt?: string };

/** Consumption rows as read here; some sources also stamp `updatedAt`. */
type ClerkConsumption = Consumption & { updatedAt?: string };

function useClerkActor(state: PortalWorkspaceState, user: SessionUser | null) {
  return useMemo(
    () => state.users.find((entry) => entry.email === user?.email) || state.users.find((entry) => entry.role === 'clerk'),
    [state.users, user?.email]
  );
}

/** @deprecated use normalizeOrgScopePart from utils/orgScope.js */
function normalizeMembershipScope(value: unknown) {
  return normalizeOrgScopePart(value);
}

function clerkVisibleRecords<T extends OrgScoped>(records: readonly T[] | null | undefined, actor: OrgScoped | null | undefined) {
  return getClerkVisibleRecords(records, actor);
}

function clerkVisibleStockItems(state: PortalWorkspaceState, actor: OrgScoped | null | undefined) {
  return clerkVisibleRecords(state.stockItems, actor);
}

/** Chargeable billing entries use this prefix in `purpose` (legacy) or `consumptionKind === 'bill'`. */
const BILL_PURPOSE_PREFIX = 'Bill:';

function isBillConsumption(c: ConsumptionLike | null | undefined) {
  if (c?.consumptionKind === 'bill') return true;
  return String(c?.purpose || '').startsWith(BILL_PURPOSE_PREFIX);
}

function parseBillPurpose(purpose: unknown) {
  const p = String(purpose || '');
  if (!p.startsWith(BILL_PURPOSE_PREFIX)) {
    return { recipient: '—', detail: p || '—' };
  }
  const rest = p.slice(BILL_PURPOSE_PREFIX.length).trim();
  const sep = rest.indexOf(' — ');
  if (sep === -1) return { recipient: rest || '—', detail: '—' };
  return { recipient: rest.slice(0, sep).trim() || '—', detail: rest.slice(sep + 3).trim() || '—' };
}

function categoryForLineDescription(description: unknown, stockItems: readonly { name?: string; category?: string }[]) {
  const d = String(description || '').trim().toLowerCase();
  if (!d) return '';
  const lowerItems = stockItems.map((i) => ({
    name: String(i.name || '').trim().toLowerCase(),
    category: i.category,
  }));
  const exact = lowerItems.find((i) => i.name === d);
  if (exact?.category) return exact.category;
  const hit = lowerItems.find((i) => i.name && (d.includes(i.name) || i.name.includes(d)));
  return hit?.category || '';
}

function requisitionRequestedInMonth(req: ClerkRequisition, monthKey: string) {
  if (!monthKey) return true;
  const raw = req.requestedAt || req.createdAt;
  if (!raw) return false;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return false;
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  return key === monthKey;
}

interface ClerkMaterialsRailExportProps {
  t: Translate;
  companyName?: string;
  stockItems: readonly StockItem[];
  requisitions: readonly ClerkRequisition[];
  exportMonth: string;
  setExportMonth: (value: string) => void;
  exportCategory: string;
  setExportCategory: (value: string) => void;
}

function ClerkMaterialsRailExport({
  t,
  companyName,
  stockItems,
  requisitions,
  exportMonth,
  setExportMonth,
  exportCategory,
  setExportCategory,
}: ClerkMaterialsRailExportProps) {
  const categories = useMemo(
    () => [...new Set(stockItems.map((i) => i.category).filter(Boolean))].sort(),
    [stockItems]
  );
  const monthChoices = useMemo(() => {
    const out = [{ value: '', label: t('app.clerk.materialsExportAllMonths') }];
    const now = new Date();
    for (let i = 0; i < 24; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString(undefined, { month: 'long', year: 'numeric' });
      out.push({ value, label });
    }
    return out;
  }, [t]);

  function downloadHistoryExcel() {
    const mine = requisitions || [];
    const hdr  = buildExcelHeader({ title: 'My Requisition Lines', companyName, period: exportMonth || 'All months' });
    const aoa: XlsxCell[][] = [
      ...hdr,
      [
        t('app.clerk.materialsExportColReqId'),
        t('app.clerk.materialsExportColReqDate'),
        t('app.clerk.requisitionColDateValue'),
        t('app.clerk.materialsExportColTitle'),
        t('app.clerk.requisitionDepartmentLabel'),
        t('app.clerk.materialsExportColStatus'),
        t('app.clerk.requisitionColDescription'),
        t('app.clerk.requisitionColQtyRequested'),
        t('app.clerk.requisitionColUnit'),
        t('app.clerk.materialsExportColCategory'),
      ],
    ];
    for (const req of mine) {
      if (!requisitionRequestedInMonth(req, exportMonth)) continue;
      for (const line of req.lines || []) {
        const cat = categoryForLineDescription(line.description, stockItems);
        if (exportCategory !== 'all' && cat !== exportCategory) continue;
        aoa.push([
          req.id,
          req.requestedAt ? formatDate(req.requestedAt) : '—',
          line.dateValue || '—',
          req.title || '—',
          req.requestingDepartment || '—',
          req.status || '—',
          line.description || '—',
          line.quantity,
          line.unit || 'units',
          cat || '—',
        ]);
      }
    }
    if (aoa.length < 2) {
      aoa.push([t('app.clerk.materialsExportEmpty')]);
    }
    downloadAoAAsXlsx(
      `my-requisition-lines-${exportMonth || 'all'}-${new Date().toISOString().slice(0, 10)}`,
      aoa,
      'Requests'
    );
  }

  return (
    <div className={ui.clerkMaterialsRailExport}>
      <p className={ui.clerkMaterialsRailExportEyebrow}>{t('app.clerk.materialsExportEyebrow')}</p>
      <p className={ui.clerkMaterialsRailExportTitle}>{t('app.clerk.materialsExportTitle')}</p>
      <label className={ui.clerkMaterialsRailExportField}>
        <span>{t('app.clerk.materialsExportMonth')}</span>
        <InventoryFilterSelect
          value={exportMonth}
          onChange={setExportMonth}
          options={monthChoices}
        />
      </label>
      <label className={ui.clerkMaterialsRailExportField}>
        <span>{t('app.clerk.materialsExportCategory')}</span>
        <InventoryFilterSelect
          value={exportCategory}
          onChange={setExportCategory}
          options={[{ value: 'all', label: t('app.clerk.materialsExportAllCategories') }, ...categories.map(c => ({ value: c, label: c }))]}
        />
      </label>
      <button type="button" className={ui.clerkMaterialsRailExportBtn} onClick={downloadHistoryExcel}>
        {t('app.clerk.materialsExportDownload')}
      </button>
    </div>
  );
}

/** Shared props for the small inline SVG icons on this page. */
function iconProps(size: number): SVGProps<SVGSVGElement> {
  return { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true };
}

function ClerkIcon({ kind }: { kind: string }) {
  const common = iconProps(18);
  if (kind === 'inventory') {
    return (
      <svg {...common}>
        <path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M18 15v4m-2-2h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'request') {
    return (
      <svg {...common}>
        <path d="M6 4h9l3 3v13H6z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M9 12h6M9 16h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M5 19V9M12 19V5M19 19v-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function daysUntil(dateValue: DateInput) {
  if (!dateValue) return null;
  const diff = new Date(dateValue).getTime() - Date.now();
  return Math.ceil(diff / 86400000);
}

function shortMonthDay(dateValue: DateInput) {
  if (!dateValue) return '—';
  return new Date(dateValue).toLocaleDateString([], { day: '2-digit', month: 'short' });
}

function usageRows(consumptions: readonly Consumption[]) {
  const grouped = consumptions.filter(isRealUsageConsumption).reduce((map, entry) => {
    map.set(entry.itemName, (map.get(entry.itemName) || 0) + Math.abs(Number(entry.quantity || 0)));
    return map;
  }, new Map<string, number>());
  return [...grouped.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
}

const ANALYTICS_SLICE_COLORS = ['#692751', '#2563eb', '#16a34a', '#d97706', '#7c3aed', '#64748b'];

interface AnalyticsSlice {
  value: number;
  color: string;
}

function analyticsConicStops(slices: readonly AnalyticsSlice[]) {
  const total = slices.reduce((s, x) => s + Number(x.value || 0), 0) || 1;
  let acc = 0;
  return slices
    .map((sl) => {
      const v = Number(sl.value || 0);
      const start = (acc / total) * 100;
      acc += v;
      const end = (acc / total) * 100;
      return `${sl.color} ${start}% ${end}%`;
    })
    .join(', ');
}

function overviewName(actor: Pick<PortalUser, 'team' | 'location'> | null | undefined) {
  if (actor?.team === 'Warehouse A') return 'Warehouse Alpha';
  if (actor?.team === 'Warehouse B') return 'Warehouse Beta';
  return actor?.team || actor?.location || 'Warehouse Alpha';
}

function startOfLocalDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}

interface ChartSlot {
  id: string;
  added: number;
  billed: number;
  usage: number;
  balance: number;
  units: number;
  label: string;
  startMs: number;
  endMs: number;
}

/** Group daily totals into slots (e.g. 3-day buckets for a 30-day view) to keep SVG point count manageable. */
function chartSeriesFromConsumptions(
  consumptions: readonly ClerkConsumption[],
  totalDaysInput: number | string = 30,
  maxSlots = 12,
  stockItems: readonly StockItem[] = [],
) {
  const now = new Date();
  let totalDays = Number(totalDaysInput);

  if (totalDaysInput === 'all') {
    const allEvents = [...consumptions, ...stockItems];
    if (allEvents.length === 0) {
      totalDays = 30; // fallback
    } else {
      const earliest = allEvents.reduce((acc, c) => {
        const t = new Date(c.createdAt || c.updatedAt || Date.now()).getTime();
        return t < acc ? t : acc;
      }, now.getTime());
      totalDays = Math.max(7, Math.ceil((now.getTime() - earliest) / 86400000) + 1);
    }
  }

  const dailyBuckets: { key: number; date: Date; added: number; billed: number; usage: number; total: number; balance: number }[] = [];
  for (let i = totalDays - 1; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = startOfLocalDay(d);
    dailyBuckets.push({ key, date: d, added: 0, billed: 0, usage: 0, total: 0, balance: 0 });
  }

  const byKey = new Map(dailyBuckets.map((b) => [b.key, b]));
  consumptions.forEach((c) => {
    const key = startOfLocalDay(new Date(c.createdAt || c.updatedAt || Date.now()));
    const b = byKey.get(key);
    if (b) {
      // Exclude initial stock registrations and stock adjustments from regular trend
      if (isInitialConsumption(c) || isAdjustmentConsumption(c)) return;

      const qty = Number(c.quantity || 0);
      const isOutflow = isBillConsumption(c) || c.consumptionKind === 'usage' || qty < 0;

      if (isOutflow) {
        const absQty = Math.abs(qty);
        if (isBillConsumption(c)) {
          b.billed += absQty;
        } else {
          b.usage += absQty;
        }
        b.total += absQty;
      } else if (qty > 0) {
        // This is a restock / addition (qty > 0 and not explicitly usage/bill)
        b.added += qty;
        b.total += qty;
      }
    }
  });

  // Note: We no longer include initial quantities from stockItems.forEach to avoid 
  // false spikes on creation/sync day. "Added" strictly tracks restocks in the movement feed.

  const currentStockTotal = stockItems.reduce((s, i) => s + Number(i.quantity || 0), 0);
  
  // Calculate historical daily balances by walking backwards from today
  let rollingBalance = currentStockTotal;
  // We need to walk backwards from today's bucket to the oldest.
  // dailyBuckets is oldest -> newest, so we reverse it for the calculation loop.
  const reversedBuckets = [...dailyBuckets].reverse();
  reversedBuckets.forEach((b) => {
    // b.balance is the balance AT THE END of that day.
    b.balance = rollingBalance;
    // For the NEXT iteration (which is the previous day), we subtract today's net change.
    // Net change today = Added - (Billed + Usage)
    rollingBalance -= (b.added - (b.billed + b.usage));
  });

  const slotSize = Math.ceil(totalDays / maxSlots);
  const slots: ChartSlot[] = [];
  for (let i = 0; i < dailyBuckets.length; i += slotSize) {
    const chunk = dailyBuckets.slice(i, i + slotSize);
    const first = chunk[0];
    const last = chunk[chunk.length - 1];
    const added = chunk.reduce((s, b) => s + b.added, 0);
    const billed = chunk.reduce((s, b) => s + b.billed, 0);
    const usage = chunk.reduce((s, b) => s + b.usage, 0);
    const total = chunk.reduce((s, b) => s + b.total, 0);
    // For the slot balance, we take the balance at the end of the last day in the chunk.
    const balance = last.balance;
    
    const label = chunk.length === 1 ? first.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : `${first.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}–${last.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
    slots.push({
      id: `slot_${first.key}`,
      added,
      billed,
      usage,
      balance,
      units: total,
      label,
      startMs: first.key,
      endMs: last.key
    });
  }

  return slots;
}

/** Compare units consumed last 7 days vs the previous 7 days. */
function consumptionWeekOverWeekDelta(consumptions: readonly Consumption[]) {
  const now = Date.now();
  const ms7 = 7 * 86400000;
  let recent = 0;
  let prior = 0;
  consumptions.forEach((c) => {
    // Exclude initial stock and adjustments from week-over-week consumption tracking
    if (isInitialConsumption(c) || isAdjustmentConsumption(c)) return;

    // Only count outflows (usage or billing) for the week-over-week delta
    const isOutflow = isBillConsumption(c) || c.consumptionKind === 'usage' || Number(c.quantity || 0) < 0;
    if (!isOutflow) return;

    const t = new Date(c.createdAt).getTime();
    const q = Math.abs(Number(c.quantity || 0));
    if (t >= now - ms7) recent += q;
    else if (t >= now - 2 * ms7 && t < now - ms7) prior += q;
  });
  if (prior <= 0 && recent <= 0) return { label: '—', className: 'info' };
  if (prior <= 0) return { label: `+${Math.round(recent)}`, className: 'info' };
  const pct = ((recent - prior) / prior) * 100;
  const rounded = Math.abs(pct) >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return {
    label: `${pct >= 0 ? '+' : ''}${rounded}%`,
    className: pct > 0 ? 'up' : pct < 0 ? 'down' : 'info',
  };
}

interface MovementFeedEvent {
  sortTime: number;
  id: string;
  kind: string;
  time: string;
  title: string;
  meta: string;
  tag: string;
  tone: string;
}

/** Stock row annotated with days until its expiry date. */
type ExpiringStockItem = StockItem & { daysLeft: number | null };

function movementFeed({
  requisitions,
  consumptions,
  nearExpiryItems,
  alerts,
}: {
  requisitions: readonly Requisition[];
  consumptions: readonly Consumption[];
  nearExpiryItems: readonly ExpiringStockItem[];
  alerts: readonly PortalNotification[];
}) {
  const events: MovementFeedEvent[] = [];

  requisitions.forEach((entry) => {
    events.push({
      sortTime: new Date(entry.updatedAt || entry.requestedAt).getTime(),
    id: `mov-${entry.id}`,
    kind: 'request',
    time: formatDate(entry.updatedAt || entry.requestedAt),
    title: entry.title,
    meta: `${entry.location} · ${workflowLabel(entry.status)}`,
    tag: entry.priority === 'critical' ? 'Urgent' : 'Workflow',
    tone: entry.priority === 'critical' ? 'bad' : 'ok',
    });
  });

  consumptions.forEach((entry) => {
    const isInit = isInitialConsumption(entry);
    const isAdj = isAdjustmentConsumption(entry);
    const bill = isBillConsumption(entry);
    const restock = Number(entry.quantity || 0) > 0;
    const { recipient: billTo } = bill ? parseBillPurpose(entry.purpose) : { recipient: '' };
    const kind = isInit ? 'initial' : isAdj ? 'adjustment' : bill ? 'bill' : restock ? 'restock' : 'usage';
    const title = isInit
      ? `${entry.itemName} registered (initial stock)`
      : isAdj
        ? `${entry.itemName} stock adjusted`
        : bill
          ? `${entry.itemName} billed`
          : restock
            ? `${entry.itemName} added`
            : `${entry.itemName} used`;
    events.push({
      sortTime: new Date(entry.createdAt).getTime(),
      id: `use_${entry.id}`,
      kind,
      time: formatDate(entry.createdAt),
      title,
      meta: bill
        ? `${Math.abs(entry.quantity)} ${entry.unit} · ${billTo}${entry.relatedRequisitionId ? ` · Req ${entry.relatedRequisitionId}` : ''}`
        : `${Math.abs(entry.quantity)} ${entry.unit || ''} · ${entry.purpose || 'Usage'}${entry.relatedRequisitionId ? ` · Req ${entry.relatedRequisitionId}` : ''}`,
      tag: isInit ? 'Initial Stock' : isAdj ? 'Adjustment' : bill ? 'Billed' : restock ? 'Restock' : 'Consumed',
      tone: isInit || restock ? 'ok' : 'neutral',
    });
  });

  nearExpiryItems.forEach((entry) => {
    const dl = entry.daysLeft != null ? entry.daysLeft : 999;
    events.push({
      sortTime: Date.now() - dl * 86400000,
    id: `exp_${entry.id}`,
    kind: 'alert',
    time: `${entry.daysLeft} days left`,
    title: `${entry.name} nearing expiry`,
    meta: `${entry.quantity} ${entry.unit} remaining`,
    tag: 'Restock',
    tone: 'warn',
    });
  });

  alerts.forEach((entry) => {
    events.push({
      sortTime: new Date(entry.createdAt).getTime(),
    id: `ntf_${entry.id}`,
    kind: 'alert',
    time: formatDate(entry.createdAt),
    title: entry.title,
    meta: entry.body,
    tag: 'Monitor',
    tone: 'warn',
    });
  });

  events.sort((a, b) => b.sortTime - a.sortTime);
  const seen = new Set<string>();
  return events.filter((e) => (seen.has(e.id) ? false : seen.add(e.id))).slice(0, 4);
}

function StatCardIcon({ kind }: { kind: string }) {
  const common = iconProps(15);
  if (kind === 'stock') {
    return (
      <svg {...common}>
        <path d="M7 8h10M7 12h7m-7 4h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <rect x="4" y="5" width="16" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (kind === 'warning') {
    return (
      <svg {...common}>
        <path d="M12 4 20 19H4L12 4Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M12 9v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="12" cy="16" r="1" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect x="5" y="5" width="14" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.5 9.5h7M8.5 12h7M8.5 14.5h4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function EyeLineIcon() {
  return (
    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" aria-hidden>
      <path d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12Z" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" aria-hidden>
      <path d="m4 16.5 9.8-9.8 3.5 3.5L7.5 20H4v-3.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="m12.8 7.7 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}



function niceTickStepCounts(axisMax: number, maxTicks = 5) {
  if (axisMax <= 0) return 1;
  // Use fixed 500 interval for inventory dashboard as requested
  if (axisMax <= 5000) return 500;
  const rough = Math.ceil(axisMax / maxTicks);
  const pow10 = 10 ** Math.floor(Math.log10(rough));
  const r = rough / pow10;
  const nice = r <= 1 ? 1 : r <= 2 ? 2 : r <= 5 ? 5 : 10;
  return nice * pow10;
}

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

/** A chart point; some series position by `plotX` instead of `x`. */
interface PlotPoint {
  x?: number;
  plotX?: number;
  y: number;
}

function linearPathFromPoints(points: readonly PlotPoint[]) {
  if (points.length < 2) return '';
  const xAt = (p: PlotPoint) => p.x ?? p.plotX;
  const yAt = (p: PlotPoint) => p.y;
  let d = `M ${xAt(points[0])} ${yAt(points[0])}`;
  for (let i = 1; i < points.length; i += 1) {
    d += ` L ${xAt(points[i])} ${yAt(points[i])}`;
  }
  return d;
}

/** A point on the inventory-trend chart, in SVG viewBox units plus percent-of-width. */
interface CurvePoint {
  plotX: number;
  pctX: number;
  y: number;
}

type HoveredChartPoint = CurvePoint & ChartSlot & { idx: number; tooltipTopPx: number | null };

const CLERK_VELOCITY_PAD_X = 40; 
const CLERK_VELOCITY_Y_TOP = 10;
const CLERK_VELOCITY_VB_W = 400;

export const ClerkDashboard = React.memo(function ClerkDashboard() {
  const { t } = useI18n();
  const { state } = usePortalData();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [timeRange, setTimeRange] = useState<number | 'all'>('all');
  const [hoveredPoint, setHoveredPoint] = useState<HoveredChartPoint | null>(null);
  const clerkVelocitySvgRef = useRef<SVGSVGElement | null>(null);
  const actor = useClerkActor(state, user);

  // scopeComplete is true when the clerk profile has both location AND department set.
  // Without both fields, clerkVisibleRecords falls back to personal-only visibility,
  // which means clerks in the same dept/location see different subsets → split dashboards.
  const scopeComplete = Boolean(
    normalizeMembershipScope(actor?.location) &&
    normalizeMembershipScope(actor?.department || actor?.team)
  );

  const dashboardMetrics = useMemo(() => {
    const items = clerkVisibleStockItems(state, actor);
    const requisitions = clerkVisibleRecords(state.requisitions, actor);
    const alerts = notificationsForRole(state, 'clerk', user?.id);
    const consumptions = clerkVisibleRecords(state.consumptions, actor);
    const usageForTrends = consumptions;

    const skuCount = items.length;
    const low = items.filter((item) => Number(item.quantity) <= Number(item.minThreshold || 0) && Number(item.quantity) > 0).length;
    const out = items.filter((item) => Number(item.quantity) <= 0).length;
    const nearExpiryItems = items
      .filter((item) => item.expiryDate)
      .map((item) => ({ ...item, daysLeft: daysUntil(item.expiryDate) }))
      .filter((item) => item.daysLeft != null && item.daysLeft <= 30)
      .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
    const activeRequests = requisitions.filter((entry) => entry.status !== 'closed');
    const totalUnitsOnHand = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    const lowStockOrOutCount = low + out;
    const usageWow = consumptionWeekOverWeekDelta(usageForTrends);
    
    // Adjust chart density based on range
    const chartBars = chartSeriesFromConsumptions(usageForTrends, timeRange, 12, items);
    
    const recentMovement = movementFeed({ requisitions, consumptions, nearExpiryItems, alerts });
    const firstExpiry = nearExpiryItems[0];
    return {
      skuCount,
      low,
      out,
      nearExpiryItems,
      activeRequests,
      totalUnitsOnHand,
      lowStockOrOutCount,
      usageWow,
      chartBars,
      recentMovement,
      firstExpiry,
    };
  // Include actor.location and actor.department in the dep array so the dashboard
  // correctly recomputes when these profile fields are updated, and so all clerks
  // with the same location+department arrive at the same shared scope computation.
  }, [actor?.id, actor?.location, actor?.department, actor?.team, state.stockItems, state.requisitions, state.consumptions, state.notifications, state.users, timeRange]);

  const {
    skuCount,
    low,
    out,
    nearExpiryItems,
    activeRequests,
    totalUnitsOnHand,
    lowStockOrOutCount,
    usageWow,
    chartBars,
    recentMovement,
    firstExpiry,
  } = dashboardMetrics;

  const stockDeltaClass =
    usageWow.className === 'up' ? ui.clerkDeltaWarn : usageWow.className === 'down' ? ui.clerkDeltaOk : ui.clerkDeltaInfo;

  const overviewTitle = overviewName(actor);

  const { trendAdded, trendBilled, trendBalance } = useMemo(() => {
    return {
      trendAdded: chartBars.map((b) => b.added),
      trendBilled: chartBars.map((b) => b.billed + b.usage),
      trendBalance: chartBars.map((b) => b.balance),
    };
  }, [chartBars]);

  const chartMaxUnits = useMemo(() => {
    if (!trendAdded.length) return 0;
    return Math.max(...trendAdded, ...trendBilled, ...trendBalance);
  }, [trendAdded, trendBilled, trendBalance]);
  const clerkVelocityAxisMax = useMemo(
    () => (Math.ceil(chartMaxUnits / 500) || 1) * 500 + 500,
    [chartMaxUnits]
  );

  const CLERK_VELOCITY_VB_H = Math.min(1200, (clerkVelocityAxisMax / 500) * 100 + 20);
  const CLERK_VELOCITY_Y_BOTTOM = CLERK_VELOCITY_VB_H - 10;
  const CLERK_VELOCITY_Y_SPAN = CLERK_VELOCITY_Y_BOTTOM - CLERK_VELOCITY_Y_TOP;

  const getCurveData = (key: string): CurvePoint[] => {
    const n = chartBars.length;
    if (!n) return [];
    const denom = n > 1 ? n - 1 : 1;
    return chartBars.map((_bar, i) => {
      const units = key === 'balance' ? trendBalance[i] : key === 'billed' ? trendBilled[i] : trendAdded[i];
      const norm = clerkVelocityAxisMax > 0 ? units / clerkVelocityAxisMax : 0;
      const innerW = CLERK_VELOCITY_VB_W - CLERK_VELOCITY_PAD_X * 2;
      const plotX = CLERK_VELOCITY_PAD_X + (n > 1 ? (i / denom) * innerW : innerW / 2);
      const pctX = (plotX / CLERK_VELOCITY_VB_W) * 100;
      return {
        plotX,
        pctX,
        y: CLERK_VELOCITY_Y_BOTTOM - norm * CLERK_VELOCITY_Y_SPAN,
      };
    });
  };

  const curveDataBalance = useMemo(() => getCurveData('balance'), [chartBars, clerkVelocityAxisMax]);
  const curveDataBilled = useMemo(() => getCurveData('billed'), [chartBars, clerkVelocityAxisMax]);
  const curveDataAdded = useMemo(() => getCurveData('added'), [chartBars, clerkVelocityAxisMax]);

  const linePathBalance = useMemo(() => linearPathFromPoints(curveDataBalance), [curveDataBalance]);
  const linePathBilled = useMemo(() => linearPathFromPoints(curveDataBilled), [curveDataBilled]);
  const linePathAdded = useMemo(() => linearPathFromPoints(curveDataAdded), [curveDataAdded]);

  const clerkVelocityYTicks = useMemo(
    () => buildCountAxisTicks(clerkVelocityAxisMax, CLERK_VELOCITY_Y_BOTTOM, CLERK_VELOCITY_Y_SPAN),
    [clerkVelocityAxisMax, CLERK_VELOCITY_Y_BOTTOM, CLERK_VELOCITY_Y_SPAN]
  );

  const getAreaPath = (curveData: readonly CurvePoint[]) => {
    if (curveData.length < 2) return '';
    const firstX = curveData[0].plotX;
    const lastX = curveData[curveData.length - 1].plotX;
    return `${linearPathFromPoints(curveData)} L ${lastX} ${CLERK_VELOCITY_Y_BOTTOM} L ${firstX} ${CLERK_VELOCITY_Y_BOTTOM} Z`;
  };

  const areaPathBalance = useMemo(() => getAreaPath(curveDataBalance), [curveDataBalance]);
  const areaPathBilled = useMemo(() => getAreaPath(curveDataBilled), [curveDataBilled]);
  const areaPathAdded = useMemo(() => getAreaPath(curveDataAdded), [curveDataAdded]);

  return (
    <div className={ui.clerkBoard}>
      {!scopeComplete && (
        <div
          role="alert"
          style={{
            background: 'linear-gradient(90deg, #780b23 0%, #b91c3c 100%)',
            color: '#fff',
            borderRadius: '10px',
            padding: '0.9rem 1.2rem',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            fontSize: '0.85rem',
            lineHeight: 1.5,
            boxShadow: '0 2px 12px rgb(120 11 35 / 0.22)',
          }}
        >
          <svg width={20} height={20} viewBox="0 0 24 24" fill="none" aria-hidden style={{ flexShrink: 0 }}>
            <path d="M12 4 20 19H4L12 4Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M12 9v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="12" cy="16" r="1" fill="currentColor" />
          </svg>
          <span>
            <strong>Dashboard scope incomplete.</strong>&nbsp;Your profile is missing a&nbsp;
            {!normalizeMembershipScope(actor?.location) ? <strong>Location</strong> : null}
            {!normalizeMembershipScope(actor?.location) && !normalizeMembershipScope(actor?.department || actor?.team) ? ' and ' : null}
            {!normalizeMembershipScope(actor?.department || actor?.team) ? <strong>Department</strong> : null}.
            &nbsp;Without these, you only see your personally created items — not the shared pool with your colleagues.
            &nbsp;Ask your administrator to update your profile.
          </span>
          <button
            type="button"
            onClick={() => navigate('/app/clerk/account-settings')}
            style={{
              marginLeft: 'auto',
              flexShrink: 0,
              background: 'rgba(255,255,255,0.18)',
              border: '1px solid rgba(255,255,255,0.35)',
              color: '#fff',
              borderRadius: '6px',
              padding: '0.35rem 0.85rem',
              cursor: 'pointer',
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          >
            My Profile
          </button>
        </div>
      )}
      <div className={ui.clerkBoardHeader}>
        <div>
          <h1 className={ui.clerkBoardTitle}>
            {overviewTitle} <span>{t('app.clerk.overviewSpan')}</span>
          </h1>
          <p className={ui.clerkBoardMeta}>
            {t('app.clerk.dashboardMeta', {
              total: skuCount,
              location: actor?.location || t('common.yourWarehouse'),
            })}
          </p>
          {scopeComplete && (
            <p style={{ fontSize: '0.75rem', color: 'var(--ec-muted)', marginTop: '0.2rem' }}>
              Shared pool: <strong>{normalizeMembershipScope(actor?.location)}</strong> · <strong>{normalizeMembershipScope(actor?.department || actor?.team)}</strong>
            </p>
          )}
        </div>
      </div>

      <div className={ui.clerkBoardGrid}>
        <div className={ui.clerkBoardMain}>
          <div className={ui.clerkStatRow}>
            <article className={`${ui.clerkStatCard} ${ui.clerkStatCardPurple}`}>
              <div className={ui.summaryCardHead}>
                <p className={ui.clerkStatLabel}>Total stock balance</p>
                <button
                  type="button"
                  className={ui.summaryCardPlus}
                  onClick={() => navigate('/app/clerk/inventory')}
                  title="View Inventory"
                >
                  <EyeLineIcon />
                </button>
              </div>
              <div className={ui.clerkStatMain}>
                <p className={ui.clerkStatValue}>{Math.round(totalUnitsOnHand).toLocaleString()}</p>
                <span className={stockDeltaClass} title="Change in units consumed vs the previous 7 days">
                  {usageWow.label}
                </span>
              </div>
              <p className={ui.clerkStatMeta}>
                Units on hand across {skuCount.toLocaleString()} {skuCount === 1 ? 'SKU' : 'SKUs'}
              </p>
            </article>

            <article className={`${ui.clerkStatCard} ${ui.clerkStatCardOrange}`}>
              <div className={ui.clerkStatHead}>
                <p className={ui.clerkStatLabel}>Low / out of stock</p>
                <button
                  type="button"
                  className={`${ui.clerkStatAction} ${ui.clerkStatIconPeach}`}
                  onClick={() => navigate('/app/clerk/inventory?status=lowAndOut')}
                  title="View Low & Out of Stock"
                >
                  <StatCardIcon kind="warning" />
                </button>
              </div>
              <div className={ui.clerkStatMain}>
                <p className={ui.clerkStatValue}>{lowStockOrOutCount.toLocaleString()}</p>
                <span className={out > 0 ? ui.clerkDeltaWarn : low > 0 ? ui.clerkDeltaInfo : ui.clerkDeltaOk}>
                  {out > 0 ? `${out} out` : low > 0 ? `${low} low` : 'OK'}
                </span>
              </div>
              <p className={ui.clerkStatMeta}>
                {nearExpiryItems.length} SKU{nearExpiryItems.length === 1 ? '' : 's'} expiring within 30 days
              </p>
            </article>

            <article className={`${ui.clerkStatCard} ${ui.clerkStatCardBlue}`}>
              <div className={ui.clerkStatHead}>
                <p className={ui.clerkStatLabel}>Active requests</p>
                <button
                  type="button"
                  className={`${ui.clerkStatAction} ${ui.clerkStatIconPurple}`}
                  onClick={() => navigate('/app/clerk/materials')}
                  title="View Requests"
                >
                  <StatCardIcon kind="pending" />
                </button>
              </div>
              <div className={ui.clerkStatMain}>
                <p className={ui.clerkStatValue}>{activeRequests.length}</p>
                <span className={ui.clerkDeltaInfo}>
                  {activeRequests.length} in queue
                </span>
              </div>
              <p className={ui.clerkStatMeta}>
                Orders awaiting fulfillment or supplier action
              </p>
            </article>

            <article className={`${ui.clerkStatCard} ${ui.clerkStatCardRed}`}>
              <div className={ui.clerkStatHead}>
                <p className={ui.clerkStatLabel}>Expiring soon</p>
                <button
                  type="button"
                  className={`${ui.clerkStatAction} ${ui.clerkStatIconYellow}`}
                  onClick={() => navigate('/app/clerk/expiry')}
                  title="View Expiry Tracking"
                >
                  <StatCardIcon kind="time" />
                </button>
              </div>
              <div className={ui.clerkStatMain}>
                <p className={ui.clerkStatValue}>{nearExpiryItems.length}</p>
                <span className={nearExpiryItems.length > 0 ? ui.clerkDeltaWarn : ui.clerkDeltaOk}>
                  {nearExpiryItems.length > 0 ? 'Review dates' : 'Dates optimal'}
                </span>
              </div>
              <p className={ui.clerkStatMeta}>
                Items reaching expiry in the next 30 days
              </p>
            </article>
          </div>

          <section className={ui.clerkChartCard}>
            <div className={ui.clerkSectionHead}>
              <div>
                <h2 className={ui.clerkSectionTitle}>Inventory Trends</h2>
                <p className={ui.clerkSectionSub}>
                  {timeRange === 'all' ? 'Tracking cumulative stock levels and daily activity (All Time).' : `Tracking cumulative stock levels and daily activity (last ${timeRange} days).`}
                </p>
              </div>
              <div className={ui.clerkRangePills}>
                {([7, 30, 90, 'all'] as const).map((d) => (
                  <button 
                    key={d}
                    type="button" 
                    className={timeRange === d ? ui.clerkRangePillBtnActive : ui.clerkRangePillBtn}
                    onClick={() => setTimeRange(d)}
                  >
                    {d === 'all' ? 'All' : `${d} D`}
                  </button>
                ))}
              </div>
            </div>
            
            <div className={ui.clerkChartContainer}>
              <div className={ui.supervisorTrendLegend}>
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
              <div className={ui.lineChartPlot}>
                <div className={ui.lineChartMain}>
                  <svg
                    ref={clerkVelocitySvgRef}
                    viewBox={`0 0 ${CLERK_VELOCITY_VB_W} ${CLERK_VELOCITY_VB_H}`}
                    style={{ fontFamily: 'inherit', height: `${CLERK_VELOCITY_VB_H}px`, minHeight: '160px' }}
                    className={ui.clerkChartSvg}
                    preserveAspectRatio="none"
                    onMouseMove={(e) => {
                      if (!curveDataBalance.length) return;
                      const el = clerkVelocitySvgRef.current;
                      if (!el) return;
                      const r = el.getBoundingClientRect();
                      const px = e.clientX - r.left;
                      const w = r.width || 1;
                      const x = (px / w) * CLERK_VELOCITY_VB_W;
                      let bestI = 0;
                      let bestD = Number.POSITIVE_INFINITY;
                      for (let i = 0; i < curveDataBalance.length; i += 1) {
                        const d = Math.abs((curveDataBalance[i]?.plotX ?? 0) - x);
                        if (d < bestD) {
                          bestD = d;
                          bestI = i;
                        }
                      }
                      const h = el.clientHeight ?? 0;
                      const y = curveDataBalance[bestI]?.y ?? 0;
                      const tooltipTopPx = h > 0 ? (y / CLERK_VELOCITY_VB_H) * h : null;
                      setHoveredPoint({
                        ...curveDataBalance[bestI],
                        ...chartBars[bestI],
                        idx: bestI,
                        tooltipTopPx,
                      });
                    }}
                    onMouseLeave={() => setHoveredPoint(null)}
                  >
                    <defs>
                      <linearGradient id="clerkTrendFillUsage" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--ec-primary)" stopOpacity="0.12" />
                        <stop offset="100%" stopColor="var(--ec-primary)" stopOpacity="0.01" />
                      </linearGradient>
                      <linearGradient id="clerkTrendFillBilled" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity="0.12" />
                        <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
                      </linearGradient>
                      <linearGradient id="clerkTrendFillAdded" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.12" />
                        <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>
                    {clerkVelocityYTicks.map((tk, i) => (
                      <g key={i}>
                        <line
                          x1={CLERK_VELOCITY_PAD_X}
                          y1={tk.y}
                          x2={400 - CLERK_VELOCITY_PAD_X}
                          y2={tk.y}
                          stroke="var(--ec-chart-grid)"
                          strokeWidth="0.35"
                          strokeDasharray="2 2"
                          vectorEffect="non-scaling-stroke"
                        />
                        <text
                          x={CLERK_VELOCITY_PAD_X - 6}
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
                          {Math.round(tk.value).toLocaleString()}
                        </text>
                      </g>
                    ))}

                    <line
                      x1={CLERK_VELOCITY_PAD_X}
                      y1={CLERK_VELOCITY_Y_TOP}
                      x2={CLERK_VELOCITY_PAD_X}
                      y2={CLERK_VELOCITY_Y_BOTTOM}
                      stroke="var(--ec-chart-axis)"
                      strokeWidth="0.55"
                      vectorEffect="non-scaling-stroke"
                    />
                    <line
                      x1={CLERK_VELOCITY_PAD_X}
                      y1={CLERK_VELOCITY_Y_BOTTOM}
                      x2={400 - CLERK_VELOCITY_PAD_X}
                      y2={CLERK_VELOCITY_Y_BOTTOM}
                      stroke="var(--ec-chart-axis)"
                      strokeWidth="0.55"
                      vectorEffect="non-scaling-stroke"
                    />

                    {/* Total Stock Series */}
                    <path d={areaPathBalance} fill="url(#clerkTrendFillUsage)" />
                    <path
                      d={linePathBalance}
                      fill="none"
                      stroke="var(--ec-primary)"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />

                    {/* Billed Series */}
                    <path d={areaPathBilled} fill="url(#clerkTrendFillBilled)" />
                    <path
                      d={linePathBilled}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />

                    {/* Added Series */}
                    <path d={areaPathAdded} fill="url(#clerkTrendFillAdded)" />
                    <path
                      d={linePathAdded}
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="2"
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
                          <span>Total Stock:</span>
                          <strong>{Math.round(hoveredPoint.balance).toLocaleString()}</strong>
                        </div>
                        <div style={{ color: '#10b981', display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                          <span>Billed/Usage:</span>
                          <strong>{Math.round(trendBilled[hoveredPoint.idx] || 0).toLocaleString()}</strong>
                        </div>
                        <div style={{ color: '#f59e0b', display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                          <span>Added:</span>
                          <strong>{Math.round(hoveredPoint.added).toLocaleString()}</strong>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className={ui.clerkChartXLabels} aria-hidden>
                    {chartBars.map((entry, i) => (
                      <span key={entry.id} className={ui.clerkChartXLabel} style={{ left: `${curveDataBalance[i]?.pctX ?? 0}%` }}>
                        {entry.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <div className={ui.clerkQuickRow}>
            <button
              type="button"
              className={`${ui.clerkQuickAction} ${ui.clerkQuickPink}`}
              onClick={() => window.dispatchEvent(new CustomEvent('ecunga-open-add-item-modal'))}
            >
              <span className={ui.clerkQuickIcon}>
                <ClerkIcon kind="inventory" />
              </span>
              <span>
                <svg
                  width={14}
                  height={14}
                  viewBox="0 0 24 24"
                  fill="none"
                  style={{ marginRight: '4px', display: 'inline-block', verticalAlign: 'middle' }}
                >
                  <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>{' '}
                Add Item
              </span>
            </button>
            <button
              type="button"
              className={`${ui.clerkQuickAction} ${ui.clerkQuickBlue}`}
              onClick={() => window.dispatchEvent(new CustomEvent('ecunga-open-bill-item-modal'))}
            >
              <span className={ui.clerkQuickIcon}>
                <ClerkIcon kind="analytics" />
              </span>
              <span>Record usage</span>
            </button>
            <button
              type="button"
              className={`${ui.clerkQuickAction} ${ui.clerkQuickGreen}`}
              onClick={() => navigate('/app/clerk/materials')}
            >
              <span className={ui.clerkQuickIcon}>
                <ClerkIcon kind="request" />
              </span>
              <span>
                <svg
                  width={14}
                  height={14}
                  viewBox="0 0 24 24"
                  fill="none"
                  style={{ marginRight: '4px', display: 'inline-block', verticalAlign: 'middle' }}
                >
                  <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>{' '}
                Request Item
              </span>
            </button>
          </div>

          <section className={ui.clerkRecoBanner}>
            <div className={ui.clerkRecoCopy}>
              <span className={ui.clerkRecoIcon}>
                <ClerkIcon kind="analytics" />
              </span>
              <div>
                <h2 className={ui.clerkRecoTitle}>{t('cungaAi.recommendationTitle')}</h2>
                <p className={ui.clerkRecoText}>
                  {firstExpiry ? (
                    <>
                      <strong>{firstExpiry.name}</strong> expires in <strong>{firstExpiry.daysLeft}</strong> day
                      {firstExpiry.daysLeft === 1 ? '' : 's'} ({firstExpiry.quantity} {firstExpiry.unit} on hand). Consider
                      requesting replenishment before stock runs out.
                    </>
                  ) : (
                    <>No items in the 30-day expiry window. Keep logging usage so forecasts stay accurate.</>
                  )}
                </p>
              </div>
            </div>
            <div className={ui.clerkRecoActions}>
              <button type="button" className={ui.clerkRecoPrimary} onClick={() => navigate('/app/clerk/materials')}>
                {t('cungaAi.applyForecast')}
              </button>
              <button type="button" className={ui.clerkRecoSecondary}>
                {t('cungaAi.dismiss')}
              </button>
            </div>
          </section>
        </div>

        <aside className={ui.clerkSideRail}>
          <div className={ui.clerkSectionHead}>
            <h2 className={ui.clerkSideTitle}>Recent Movement</h2>
            <span className={ui.clerkSideDot} />
          </div>
          
          <div className={ui.clerkMovementTableWrap}>
            <table className={ui.clerkMovementTable}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Tag</th>
                  <th>Details</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {recentMovement.map((entry) => (
                  <tr key={entry.id}>
                    <td className={ui.clerkMovementTableTime}>{entry.time}</td>
                    <td>
                      <span className={ui.clerkMovementTableTag}>{entry.tag}</span>
                    </td>
                    <td>
                      <p className={ui.clerkMovementTableTitle}>{entry.title}</p>
                    </td>
                    <td>
                      <span className={`${ui.clerkMovementTableStatus} ${ui[`clerkMovementTableTone_${entry.tone}`]}`}>
                        {entry.meta}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button type="button" className={ui.clerkHistoryBtn} onClick={() => navigate('/app/clerk/documents')}>
            View full history log
          </button>
        </aside>
      </div>
    </div>
  );
});

/** Row + filter label: prefer subcategory; healthcare companies use canonical category buckets. */
function inventoryCategoryLabel(
  item: Pick<StockItem, 'category' | 'subcategory'>,
  company: Parameters<typeof categoryFilterOptionLabel>[1],
) {
  const c = String(item.category || '').trim();
  const catLabel = c ? categoryFilterOptionLabel(c, company) : 'Uncategorized';
  const sub = String(item.subcategory || '').trim();
  if (sub) return `${catLabel} (${sub})`;
  return catLabel;
}



/** Stock row as shown in the billing picker; legacy rows may carry a unit `price`. */
type PricedStockItem = StockItem & { price?: number };

interface BasketEntry {
  itemId: string;
  name: string;
  unit: string;
  /** '' while the quantity input is being edited. */
  quantity: number | '';
  price: number;
  max: number;
}

export function ClerkBillItemModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { state, consumeStockItem } = usePortalData();
  const { user } = useAuth();
  const actor = useClerkActor(state, user);
  const useHealthcare = isHealthcareCompany(state.company);

  const categories = useMemo(() => {
    if (useHealthcare) return ['All', ...HEALTHCARE_STOCK_CATEGORIES];
    return ['All', 'Laboratory', 'Consumables', 'Medications', 'Sanitation', 'Office materials', 'Others'];
  }, [useHealthcare]);

  const [activeCategory, setActiveCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [basket, setBasket] = useState<BasketEntry[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState<'ok' | 'err' | null>(null);
  const [error, setError] = useState('');

  const stockItems = useMemo<PricedStockItem[]>(() => {
    return clerkVisibleStockItems(state, actor);
  }, [state.stockItems, state.users, actor?.id, actor?.location, actor?.department, actor?.team]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return stockItems.filter((s) => {
      let matchesCat = true;
      if (activeCategory !== 'All') {
        if (useHealthcare) {
          matchesCat = normalizeToHealthcareCategory(s.category) === activeCategory;
        } else if (activeCategory === 'Others') {
          const mainCats = categories.slice(1, categories.length - 1).map((c) => c.toLowerCase());
          const categoryText = String(s.category || '').toLowerCase();
          matchesCat = !mainCats.some((c) => categoryText.includes(c));
        } else {
          const categoryText = String(s.category || '').toLowerCase();
          if (activeCategory === 'Medications') {
            matchesCat = ['medication', 'medications', 'medicament', 'pharmacy'].some((k) => categoryText.includes(k));
          } else {
            matchesCat = categoryText.includes(activeCategory.toLowerCase());
          }
        }
      }
      const matchesSearch = !q || s.name.toLowerCase().includes(q) || (s.sku && s.sku.toLowerCase().includes(q));
      return matchesCat && matchesSearch;
    });
  }, [stockItems, activeCategory, searchQuery, categories, useHealthcare]);

  function addToBasket(item: PricedStockItem) {
    setBasket((prev) => {
      const exists = prev.find((i) => i.itemId === item.id);
      if (exists) return prev;
      return [...prev, {
        itemId: item.id,
        name: item.name,
        unit: item.unit || 'units',
        quantity: 1,
        price: item.price || 0,
        max: Number(item.quantity) || 0,
      }];
    });
  }

  function updateQty(itemId: string, delta: number) {
    setBasket((prev) => prev.map((i) => {
      if (i.itemId === itemId) {
        const next = Math.max(1, Math.min(i.max, Number(i.quantity) + delta));
        return { ...i, quantity: next };
      }
      return i;
    }));
  }

  function removeFromBasket(itemId: string) {
    setBasket((prev) => prev.filter((i) => i.itemId !== itemId));
  }

  async function handleSave() {
    if (!basket.length) return;
    setSaving(true);
    setError('');
    setSaveResult(null);
    try {
      for (const entry of basket) {
        await consumeStockItem({
          itemId: entry.itemId,
          quantity: Number(entry.quantity),
          purpose: 'Billed to patient/procedure',
          consumptionKind: 'bill',
        }, actor?.id);
      }
      setSaveResult('ok');
      setBasket([]);
      setTimeout(() => {
        setSaveResult(null);
        onClose();
      }, 1500);
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : '');
      setSaveResult('err');
    } finally {
      setSaving(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div className={ui.modalOverlay} role="dialog" aria-modal="true">
      <div className={`${ui.modalCard} ${ui.checkoutModal}`} style={{ marginLeft: '2rem', marginRight: '2rem' }}>
        <div className={ui.modalHead}>
          <div className={ui.checkoutHeadLeft}>
            <h2 className={ui.modalTitle}>Record daily usage</h2>
            <div className={ui.checkoutItemsPill}>
              Selected Items: <span>{basket.length}</span>
            </div>
          </div>
          <div className={ui.checkoutHeadActions}>
            <button
              type="button"
              className={`${ui.checkoutSaveBtn} ${saving ? ui.checkoutSaveBtnSaving : ''} ${saveResult === 'ok' ? ui.checkoutSaveBtnSuccess : ''} ${saveResult === 'err' ? ui.checkoutSaveBtnError : ''}`}
              onClick={handleSave}
              disabled={saving || !basket.length}
            >
              {saving ? '...' : saveResult === 'ok' ? 'SAVED' : saveResult === 'err' ? 'FAILED' : <><span style={{ fontSize: '1.1rem' }}>+</span> SAVE</>}
            </button>
            <button type="button" className={ui.modalClose} onClick={onClose}>×</button>
          </div>
        </div>

        <div className={ui.checkoutTabs}>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={activeCategory === cat ? `${ui.checkoutTab} ${ui.checkoutTabActive}` : ui.checkoutTab}
              onClick={() => setActiveCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className={ui.checkoutSearchWrap}>
          <SearchIcon size={16} className={ui.checkoutSearchIcon} />
          <input
            type="text"
            className={ui.checkoutSearchInput}
            placeholder="Search by Name Or ID"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className={ui.checkoutBody}>
          <div className={ui.checkoutSourcePane}>
            {error && <p className={ui.err}>{error}</p>}
            {filteredItems.length ? filteredItems.map((item) => {
              const inBasket = basket.some((b) => b.itemId === item.id);
              return (
                <div
                  key={item.id}
                  className={inBasket ? `${ui.checkoutSourceItem} ${ui.checkoutSourceItemPicked}` : ui.checkoutSourceItem}
                  onClick={() => !inBasket && addToBasket(item)}
                >
                  <div className={ui.checkoutItemInfo}>
                    <p className={ui.checkoutItemName}>{item.name}</p>
                    <p className={ui.checkoutItemSub}>{item.category} · Stock: {item.quantity}</p>
                  </div>
                  <div className={ui.checkoutItemPrice}>
                    {item.unit || (item.price ? `${item.price.toLocaleString()} RWF` : 'Unit')}
                  </div>
                  {inBasket && <CheckIcon size={14} className={ui.checkoutPickedCheck} />}
                </div>
              );
            }) : (
              <p className={ui.checkoutEmpty}>No items found in this category.</p>
            )}
          </div>

          <div className={ui.checkoutBasketPane}>
            {basket.length ? basket.map((item) => (
              <div key={item.itemId} className={ui.checkoutBasketRow}>
                <div className={ui.checkoutBasketLeft}>
                  <p className={ui.checkoutBasketName}>{item.name}</p>
                  <p className={ui.checkoutBasketMeta}>{item.unit || (item.price ? `${item.price.toLocaleString()} RWF` : 'Unit')}</p>
                </div>
                <div className={ui.checkoutQtyControl}>
                  <button type="button" onClick={() => updateQty(item.itemId, -1)}>−</button>
                  <input
                    type="number"
                    className={ui.checkoutQtyVal}
                    value={item.quantity}
                    min={1}
                    max={item.max}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        setBasket((prev) => prev.map((i) => i.itemId === item.itemId ? { ...i, quantity: '' } : i));
                        return;
                      }
                      const n = parseInt(raw, 10);
                      if (!isNaN(n)) {
                        setBasket((prev) => prev.map((i) => i.itemId === item.itemId ? { ...i, quantity: Math.max(1, Math.min(i.max, n)) } : i));
                      }
                    }}
                    onBlur={() => {
                      setBasket((prev) => prev.map((i) => {
                        if (i.itemId === item.itemId) {
                          const clamped = Math.max(1, Math.min(i.max, Number(i.quantity) || 1));
                          return { ...i, quantity: clamped };
                        }
                        return i;
                      }));
                    }}
                  />
                  <button type="button" onClick={() => updateQty(item.itemId, 1)}>+</button>
                </div>
                <button
                  type="button"
                  className={ui.checkoutRemoveBtn}
                  onClick={() => removeFromBasket(item.itemId)}
                >
                  <TrashIcon size={16} />
                </button>
              </div>
            )) : (
              <div className={ui.basketPlaceholder}>
                <p>Your basket is empty</p>
                <span>Select items from the left to start billing</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function RestockBoxIcon() {
  return (
    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" aria-hidden>
      <path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4v-9Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M3.5 7.5 12 11.5l8.5-4M12 11.5v9" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M12 14v4M10 16h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Clerk restock dialog (GitHub issue #2): add received quantity to an existing item
 * without editing the item or uploading supporting documents.
 */
function ClerkRestockModal({ item, onClose }: { item: StockItem; onClose: () => void }) {
  const { t } = useI18n();
  const { restockStockItem } = usePortalData();
  const { showFlash } = useFlash();
  const titleId = useId();
  const quantityRef = useRef<HTMLInputElement | null>(null);
  const [quantity, setQuantity] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    quantityRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const current = Number(item.quantity || 0);
  const received = Number(quantity);
  const validReceived = quantity.trim() !== '' && Number.isFinite(received) && received > 0;
  const unit = item.unit || '';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validReceived) {
      setError(t('app.clerk.restockInvalidQuantity'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      await restockStockItem({
        itemId: item.id,
        quantity: received,
        note: note.trim(),
        batchNumber: batchNumber.trim(),
        expiryDate: expiryDate.trim(),
      });
      showFlash(t('app.clerk.restockSuccess', { name: item.name, quantity: received, unit }), 'ok');
      onClose();
    } catch (ex) {
      setError((ex instanceof Error && ex.message) || t('app.clerk.restockFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={ui.modalOverlay} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className={ui.modalCard} style={{ maxWidth: '480px' }}>
        <div className={ui.modalHead}>
          <h2 className={ui.modalTitle} id={titleId}>
            {t('app.clerk.restockTitle')}
          </h2>
          <button type="button" className={ui.modalClose} onClick={onClose} aria-label={t('app.clerk.restockClose')}>
            <CloseIcon size={18} />
          </button>
        </div>
        <form className={ui.modalForm} onSubmit={handleSubmit} noValidate>
          {error ? <p className={ui.err} role="alert">{error}</p> : null}
          <div className={ui.modalFormGrid}>
            <p style={{ margin: 0, color: 'var(--ec-text)', fontWeight: 700 }}>{item.name}</p>
            <p style={{ margin: '-0.6rem 0 0', color: 'var(--ec-muted)', fontSize: '0.85rem', lineHeight: 1.45 }}>
              {t('app.clerk.restockLead')}
            </p>
            <p style={{ margin: 0, color: 'var(--ec-text)', fontSize: '0.9rem' }}>
              {t('app.clerk.restockCurrent')}: <strong>{current} {unit}</strong>
              {validReceived ? (
                <span style={{ color: 'var(--ec-muted)' }}>
                  {'  '}&middot;{'  '}{t('app.clerk.restockNewQuantity')}: <strong style={{ color: 'var(--ec-text)' }}>{current + received} {unit}</strong>
                </span>
              ) : null}
            </p>
            <label className={ui.materialsField}>
              <span>{t('app.clerk.restockQuantity')}{unit ? ' (' + unit + ')' : ''}</span>
              <input
                ref={quantityRef}
                className={ui.materialsInput}
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </label>
            <label className={ui.materialsField}>
              <span>{t('app.clerk.restockBatch')}</span>
              <input
                className={ui.materialsInput}
                value={batchNumber}
                placeholder={item.batchNumber || ''}
                onChange={(e) => setBatchNumber(e.target.value)}
              />
            </label>
            <label className={ui.materialsField}>
              <span>{t('app.clerk.restockExpiry')}</span>
              <input
                className={ui.materialsInput}
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
              />
            </label>
            <label className={ui.materialsField}>
              <span>{t('app.clerk.restockNote')}</span>
              <textarea
                className={ui.materialsTextarea}
                rows={2}
                value={note}
                placeholder={t('app.clerk.restockNotePlaceholder')}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </div>
          <div className={ui.modalActions}>
            <button type="button" className={ui.modalSecondaryBtn} onClick={onClose} disabled={saving}>
              {t('app.clerk.restockCancel')}
            </button>
            <button type="submit" className={ui.modalPrimaryBtn} disabled={saving}>
              {saving ? t('app.clerk.restockSaving') : t('app.clerk.restockSubmit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export const ClerkInventory = React.memo(function ClerkInventory() {
  const { t } = useI18n();
  const { state } = usePortalData();
  const { user } = useAuth();
  const navigate = useNavigate();
  const actor = useClerkActor(state, user);
  const items = clerkVisibleStockItems(state, actor);
  const [searchParams] = useSearchParams();
  const initialFilter = searchParams.get('status') || 'all';
  const [filter, setFilter] = useState(initialFilter);
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState(() => new Set<string>());
  const [selectedDetailItem, setSelectedDetailItem] = useState<StockItem | null>(null);
  const [insightDismissed, setInsightDismissed] = useState(false);
  const [restockItem, setRestockItem] = useState<StockItem | null>(null);
  const shellSearch = useShellSearchQuery();
  const selectAllRef = useRef<HTMLInputElement | null>(null);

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
  const recRawList = state.masterStock || [];
  const recList = useMemo(
    () => filterMasterRecommendations(recRawList, recSearch),
    [recRawList, recSearch]
  );
  const recTotal = recList.length;
  const recVisible = Math.min(recVisibleCount, recTotal);
  const recSlice = recList.slice(0, recVisible);
  const recCanMore = recVisible < recTotal;
  const recCanLess = recVisible > RECOMMENDATIONS_PAGE;

  const categories = useMemo(() => {
    if (isHealthcareCompany(state.company)) return HEALTHCARE_STOCK_CATEGORIES;
    return [...new Set(items.map((item) => item.category).filter(Boolean))].sort();
  }, [state.company, items]);

  const categorySelectOptions = useMemo(
    () => [
      { value: 'all', label: 'All Categories' },
      ...categories.map((category) => ({
        value: category,
        label: categoryFilterOptionLabel(category, state.company),
      })),
    ],
    [categories, state.company],
  );

  const statusSelectOptions = useMemo(
    () => [
      { value: 'all', label: 'Any Status' },
      { value: 'low', label: 'Low Stock' },
      { value: 'out', label: 'Out of Stock' },
      { value: 'lowAndOut', label: 'Low / Out of Stock' },
      { value: 'expiry', label: 'With Expiry' },
    ],
    [],
  );

  const filteredItems = items.filter((item) => {
    const tokens = [query, shellSearch]
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);
    const hay = `${item.name} ${item.sku || ''} ${item.category || ''} ${item.subcategory || ''} ${inventoryCategoryLabel(item, state.company)}`.toLowerCase();
    const matchesQuery = tokens.length === 0 || tokens.every((tok) => hay.includes(tok));
    if (!matchesQuery) return false;
    if (categoryFilter !== 'all') {
      if (isHealthcareCompany(state.company)) {
        if (normalizeToHealthcareCategory(item.category) !== categoryFilter) return false;
      } else if (item.category !== categoryFilter) return false;
    }
    if (filter === 'low') return stockStatus(item) === 'Low stock';
    if (filter === 'out') return stockStatus(item) === 'Out of stock';
    if (filter === 'lowAndOut') {
      const status = stockStatus(item);
      return status === 'Low stock' || status === 'Out of stock';
    }
    if (filter === 'expiry') return Boolean(item.expiryDate);
    return true;
  });

  useEffect(() => {
    setSelectedIds(new Set());
  }, [filter, categoryFilter, query, shellSearch]);

  const sortedFilteredItems = useMemo(
    () => [...filteredItems].sort((a, b) => String(b.id).localeCompare(String(a.id))),
    [filteredItems]
  );
  const inventoryPager = usePagedList(sortedFilteredItems, {
    resetKey: `${filter}|${categoryFilter}|${query}|${shellSearch}`,
  });

  const pageIds = useMemo(() => inventoryPager.pageSlice.map((row) => row.id), [inventoryPager.pageSlice]);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
  const somePageSelected = pageIds.some((id) => selectedIds.has(id));

  useEffect(() => {
    const el = selectAllRef.current;
    if (el) el.indeterminate = somePageSelected && !allPageSelected;
  }, [somePageSelected, allPageSelected]);

  function toggleSelectAllPage() {
    if (allPageSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        pageIds.forEach((id) => next.delete(id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        pageIds.forEach((id) => next.add(id));
        return next;
      });
    }
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function rowsToSheetObjects(list: readonly StockItem[]) {
    return list.map((item) => ({
      'Item name': item.name,
      Category: inventoryCategoryLabel(item, state.company),
      SKU: item.sku || '',
      Quantity: item.quantity,
      Unit: item.unit || '',
      Status: stockStatus(item),
      'Expiry date': item.expiryDate ? formatDate(item.expiryDate) : '',
      Location: item.location || '',
    }));
  }

  function downloadXlsx(list: readonly StockItem[]) {
    const sheetRows = rowsToSheetObjects(list);
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Inventory');
    XLSX.writeFile(wb, 'clerk-inventory.xlsx');
  }

  const selectedItems = sortedFilteredItems.filter((row) => selectedIds.has(row.id));
  const isLowAndOutFilter = filter === 'lowAndOut';

  function addSelectedToRequisition() {
    const lines = selectedItems.map((item) => {
      const currentQty = Number(item.quantity || 0);
      const minQty = Math.max(1, Number(item.minThreshold || 1));
      return {
        ...newMaterialReqLine(),
        description: item.name || '',
        dateValue: '',
        quantityRequested: Math.max(1, minQty - currentQty),
        quantityReceived: '',
        unit: item.unit || 'units',
      };
    });
    navigate('/app/clerk/materials', { state: { prefillReqLines: lines } });
  }

  return (
    <div className={ui.inventoryBoard}>
      {restockItem ? <ClerkRestockModal item={restockItem} onClose={() => setRestockItem(null)} /> : null}
      <div className={ui.inventoryHeader}>
        <h1 className={ui.inventoryTitle}>{t('app.clerk.inventoryTitle')}</h1>
        <div className={ui.inventoryHeaderSub}>
          <div className={ui.inventoryLeadBlock}>
            <p className={ui.inventoryLead}>{t('app.clerk.inventoryLead')}</p>
            <Link to="/terms" className={ui.inventoryLegalLink}>
              {t('shell.termsAndConditions')}
            </Link>
          </div>
          <button type="button" className={ui.inventoryDownloadBtn} onClick={() => downloadXlsx(filteredItems)}>
            <DownloadIcon />
            <span>{t('app.clerk.downloadXlsx')}</span>
          </button>
        </div>
      </div>

      <div className={ui.inventoryFilterRow}>
        <label className={ui.inventoryFilter}>
          <span>Category:</span>
          <InventoryFilterSelect value={categoryFilter} onChange={setCategoryFilter} options={categorySelectOptions} />
        </label>

        <label className={ui.inventoryFilter}>
          <span>Status:</span>
          <InventoryFilterSelect value={filter} onChange={setFilter} options={statusSelectOptions} />
        </label>

        <input
          className={ui.inventorySearch}
          placeholder="Search inventory ledger..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <span className={ui.inventoryCount}>
          {sortedFilteredItems.length
            ? `${inventoryPager.rangeFrom}–${inventoryPager.rangeTo} of ${sortedFilteredItems.length} items`
            : '0 items'}
        </span>
      </div>

      {selectedIds.size > 0 ? (
        <div className={ui.inventorySelectionBar} role="status">
          <span className={ui.inventorySelectionMeta}>
            {t('app.clerk.inventorySelectedCount', { count: selectedIds.size })}
          </span>
          <button
            type="button"
            className={ui.inventorySelectionBtn}
            onClick={isLowAndOutFilter ? addSelectedToRequisition : () => downloadXlsx(selectedItems)}
          >
            {isLowAndOutFilter ? 'Add selected to requisition' : t('app.clerk.downloadSelectedXlsx')}
          </button>
          <button type="button" className={ui.inventorySelectionBtnGhost} onClick={() => setSelectedIds(new Set())}>
            {t('app.clerk.clearSelection')}
          </button>
        </div>
      ) : null}

      <div className={ui.inventoryTableCard}>
        <div className={ui.inventoryTableHead}>
          <span className={ui.inventorySelectCell}>
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={allPageSelected}
              onChange={toggleSelectAllPage}
              aria-label={t('app.clerk.selectPageAria')}
            />
          </span>
          <span>Item name</span>
          <span>Category</span>
          <span>Stock level</span>
          <span>Status</span>
          <span>Expiry date</span>
          <span>Actions</span>
        </div>

        <div className={ui.inventoryRows}>
          {inventoryPager.pageSlice.length === 0 ? (
            <div style={{ padding: '1.75rem 1rem', textAlign: 'center', color: 'var(--ec-muted)', fontSize: '0.84rem' }}>
              {items.length === 0
                ? 'No stock items recorded yet. Add an item from the recommended catalog below or click "+ Add Item".'
                : 'No items match your current filter criteria.'}
            </div>
          ) : null}
          {inventoryPager.pageSlice.map((item) => {
            const status = stockStatus(item);
            const minT = Number(item.minThreshold);
            const maxT = Number(item.maxThreshold);
            const minLabel = Number.isFinite(minT) && minT > 0 ? minT : '—';
            const maxLabel = Number.isFinite(maxT) && maxT > 0 ? maxT : '—';

            const pendingRequest = (state.stockEditRequests || []).find(
              (r) => r.stockItemId === item.id && r.status === 'pending'
            );

            return (
              <article key={item.id} className={ui.inventoryRow}>
                <label className={ui.inventorySelectCell}>
                  <input
                    type="checkbox"
                    checked={selectedIds.has(item.id)}
                    onChange={() => toggleRow(item.id)}
                    aria-label={t('app.clerk.selectRowAria', { name: item.name })}
                  />
                </label>
                <div className={ui.inventoryItemCell}>
                  <div>
                    <p className={ui.inventoryItemName}>{item.name}</p>
                    <p className={ui.inventoryItemMeta}>
                      SKU: {item.sku || '—'}
                      {pendingRequest && (
                        <span className={`${ui.badge} ${ui.badgeWarn}`} style={{ fontSize: '0.65rem', marginLeft: '0.6rem', padding: '0.1rem 0.35rem' }}>
                          Pending Approval
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className={ui.inventoryCategoryCell}>
                  <span className={ui.inventoryCategoryPill}>{inventoryCategoryLabel(item, state.company)}</span>
                </div>

                <div className={`${ui.inventoryLevelCell} ${ui.inventoryLevelCellSlim}`}>
                  <div className={ui.inventoryLevelNumbers}>
                    <strong>{item.quantity}</strong>
                    <span>/ {maxLabel}</span>
                    <span style={{ marginLeft: '0.5rem', color: 'var(--ec-muted)', fontSize: '0.72rem' }}>
                      min {minLabel}
                    </span>
                  </div>
                </div>

                <div>
                  <span
                    className={
                      status === 'Out of stock'
                        ? `${ui.inventoryStatusPill} ${ui.inventoryStatusBad}`
                        : status === 'Low stock'
                          ? `${ui.inventoryStatusPill} ${ui.inventoryStatusWarn}`
                          : `${ui.inventoryStatusPill} ${ui.inventoryStatusOk}`
                    }
                  >
                    {status === 'Out of stock' ? 'Out of Stock' : status === 'Low stock' ? 'Low Stock' : 'In Stock'}
                  </span>
                </div>

                <div className={status === 'Out of stock' ? ui.inventoryExpiryBad : ui.inventoryExpiryText}>
                  {item.expiryDate ? formatDate(item.expiryDate) : '—'}
                </div>

                <div className={ui.inventoryActions}>
                  <button type="button" className={ui.inventoryActionBtn} title={`View ${item.name}`} onClick={() => setSelectedDetailItem(item)}>
                    <EyeLineIcon />
                  </button>
                  <button
                    type="button"
                    className={ui.inventoryActionBtn}
                    aria-label={`Edit ${item.name}`}
                    onClick={() => window.dispatchEvent(new CustomEvent('ecunga-open-add-item-modal', { detail: { item } }))}
                  >
                    <PencilIcon />
                  </button>
                  <button
                    type="button"
                    className={ui.inventoryActionBtn}
                    aria-label={t('app.clerk.restockAction') + ' ' + item.name}
                    title={t('app.clerk.restockAction') + ' ' + item.name}
                    onClick={() => setRestockItem(item)}
                  >
                    <RestockBoxIcon />
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <StockItemDetailModal
          isOpen={Boolean(selectedDetailItem)}
          item={selectedDetailItem}
          onClose={() => setSelectedDetailItem(null)}
        />


        <ListPageControls
          className={ui.inventoryPagination}
          variant="table"
          rangeFrom={inventoryPager.rangeFrom}
          rangeTo={inventoryPager.rangeTo}
          total={inventoryPager.total}
          page={inventoryPager.page}
          pageCount={inventoryPager.pageCount}
          pagerNums={inventoryPager.pagerNums}
          onPrev={inventoryPager.goPrev}
          onNext={inventoryPager.goNext}
          onSelectPage={inventoryPager.setPage}
          canPrev={inventoryPager.canPrev}
          canNext={inventoryPager.canNext}
        />
      </div>

      <div className={ui.inventoryInsightGrid}>
        {!insightDismissed ? (
        <section className={ui.inventoryAlertCard}>
            <p className={ui.inventoryAlertEyebrow}>{t('shell.cungaAi')}</p>
            <h2 className={ui.inventoryAlertTitle}>Stock guidance</h2>
            <p className={ui.inventoryAlertText}>
              {items.length === 0
                ? 'Your inventory ledger is empty. Use "+ Add Item" or pick from the recommended catalog below to begin tracking stock.'
                : (() => {
                    const lowOrOut = items.filter((i) => stockStatus(i) !== 'In stock').length;
                    return lowOrOut > 0
                      ? `${lowOrOut} of ${items.length} tracked ${items.length === 1 ? 'item needs' : 'items need'} attention (low or out of stock).`
                      : `All ${items.length} tracked ${items.length === 1 ? 'item is' : 'items are'} within healthy stock levels.`;
                  })()}
            </p>
        </section>
        ) : (
          <section className={ui.inventoryAlertCard} aria-live="polite">
            <p className={ui.inventoryAlertText} style={{ margin: 0 }}>
              Insight dismissed for this session. You can still request materials from the Materials page.
            </p>
            <div className={ui.inventoryAlertActions}>
              <button type="button" className={ui.inventoryAlertPrimary} onClick={() => setInsightDismissed(false)}>
                Show insight again
              </button>
            </div>
          </section>
        )}

        <div className={ui.inventoryMetricStack}>
          <article className={`${ui.inventoryMetricCard} ${ui.inventoryMetricBlue}`}>
            <p className={ui.inventoryMetricLabel}>Total SKUs</p>
            <p className={ui.inventoryMetricValue}>{items.length}</p>
            <span className={ui.inventoryMetricMeta}>In your stock ledger</span>
          </article>
          <article className={`${ui.inventoryMetricCard} ${ui.inventoryMetricGreen}`}>
            <p className={ui.inventoryMetricLabel}>Healthy stock</p>
            <p className={ui.inventoryMetricValue}>{items.filter((i) => stockStatus(i) === 'In stock').length}</p>
            <span className={ui.inventoryMetricMeta}>Above minimum level</span>
          </article>
        </div>

        <div className={ui.inventoryRecommendationsSection}>
          <div className={ui.sectorRecommendations}>
            <h3 className={ui.sectorRecommendationsTitle}>
              Recommended for {state.company?.type || 'Healthcare'}
            </h3>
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
                        <div key={m._id} className={ui.sectorRecommendationsCard}>
                          <div className={ui.sectorRecommendationsCardName}>{m.name}</div>
                          <div className={ui.sectorRecommendationsCardCat}>{m.category}</div>
                          <button
                            type="button"
                            className={ui.sectorRecommendationsCardBtn}
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent('ecunga-open-add-item-modal', { detail: { prefillMaster: m } })
                              )
                            }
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
        </div>
      </div>
    </div>
  );
});

/** One editable row of the requisition form; quantities hold raw input text while editing. */
interface MaterialReqLine {
  id: string;
  description: string;
  dateValue: string;
  quantityRequested: number | string;
  quantityReceived: number | string;
  unit: string;
}

function newMaterialReqLine(): MaterialReqLine {
  return {
    id: `ln_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    description: '',
    dateValue: '',
    quantityRequested: 1,
    quantityReceived: '',
    unit: 'units',
  };
}

function requestStatusBucket(status: string) {
  if (status === 'closed') return 'Closed';
  if (status === 'rejected') return 'Rejected';
  if (status === 'draft') return 'Draft';
  if (status === 'cancelled') return 'Cancelled';
  if (
    [
      'approved',
      'approvedExternal',
      'sentToSupplier',
      'proformaAwaitingClerk',
      'proformaReceived',
      'proformaApproved',
      'finalInvoiceReceived',
      'paid',
      'creditPurchase',
      'creditAndPaid',
      'deliveryNoteAttached',
    ].includes(status)
  ) {
    return 'Approved';
  }
  return 'Pending';
}

function requestStockState(
  requisition: Pick<Requisition, 'lines'> | null | undefined,
  stockItems: readonly Pick<StockItem, 'name' | 'quantity'>[],
) {
  const lines = Array.isArray(requisition?.lines) ? requisition.lines : [];
  if (!lines.length) return 'Check stock';
  let matched = 0;
  let fullyCovered = 0;
  let hasOut = false;
  lines.forEach((line) => {
    const text = String(line.description || '').trim().toLowerCase();
    if (!text) return;
    const item = stockItems.find((s) => String(s.name || '').trim().toLowerCase() === text);
    if (!item) return;
    matched += 1;
    const have = Number(item.quantity || 0);
    const need = Number(line.quantity || 0);
    if (have <= 0) hasOut = true;
    if (need > 0 && have >= need) fullyCovered += 1;
  });
  if (matched === 0) return 'Check stock';
  if (hasOut) return 'Out of stock';
  if (fullyCovered === matched) return 'In stock';
  return 'Partially in stock';
}

function clerkSafeDocUrl(url: unknown) {
  if (!url || typeof url !== 'string') return '';
  const t = url.trim();
  if (!t) return '';
  if (/^https?:\/\//i.test(t)) return t;
  return t.startsWith('/') ? t : `/${t}`;
}

function clerkResolveDocUrl(url: unknown) {
  return resolvePortalDocumentUrl(url) || clerkSafeDocUrl(url);
}

/** After payment, credit release, or external final invoice: clerk may upload delivery note. */
/** Invoices as read here; older rows link to their requisition via `stockRequestId`. */
type ClerkInvoice = Invoice & { stockRequestId?: string };

function invoiceForClerkDeliveryNoteUpload(invoices: readonly ClerkInvoice[] | null | undefined, requisitionId: string) {
  return (invoices || []).find(
    (i) =>
      i.requisitionId === requisitionId &&
      ['paid', 'creditPurchase', 'finalInvoiceReceived'].includes(i.status) &&
      !String(i.deliveryNoteUrl || '').trim()
  );
}

function deliveryNoteUrlForClerkRequisition(invoices: readonly ClerkInvoice[] | null | undefined, requisitionId: unknown) {
  const rid = String(requisitionId || '').trim();
  if (!rid) return '';
  const inv = (invoices || []).find((i) => {
    const ir = String(i.requisitionId || i.stockRequestId || '').trim();
    return ir === rid && String(i.deliveryNoteUrl || '').trim();
  });
  return String(inv?.deliveryNoteUrl || '').trim();
}

/** Supplier official invoice URL for this requisition (same invoice row is updated from proforma → final on the server). */
function proformaUrlForClerkRequisition(invoices: readonly ClerkInvoice[] | null | undefined, requisitionId: unknown) {
  const rid = String(requisitionId || '').trim();
  if (!rid) return '';
  for (const inv of invoices || []) {
    const ir = String(inv.requisitionId || inv.stockRequestId || '').trim();
    if (ir !== rid) continue;
    const url = String(inv.attachmentUrl || '').trim();
    if (url) return url;
  }
  return '';
}

function finalInvoiceUrlForClerkRequisition(invoices: readonly ClerkInvoice[] | null | undefined, requisitionId: unknown) {
  const rid = String(requisitionId || '').trim();
  if (!rid) return '';
  for (const inv of invoices || []) {
    const ir = String(inv.requisitionId || inv.stockRequestId || '').trim();
    if (ir !== rid) continue;
    const fi = String(inv.finalInvoiceUrl || '').trim();
    if (fi) return fi;
  }
  return '';
}

/** Requisition opened in the external-document upload modal, with the kind of document to upload. */
type ExternalUploadTarget = ClerkRequisition & { uploadType?: 'proforma' | 'final' };

interface DocPreview {
  url: string;
  title: string;
}

/** Lets a dashboard page render extra content in the app shell's right rail. */
interface RailSlotProps {
  setRailSlot?: (slot: ReactNode) => void;
}

export function ClerkMaterials({ setRailSlot }: RailSlotProps) {
  const { t } = useI18n();
  const { showFlash } = useFlash();
  const {
    state,
    createRequisition,
    clerkProformaReview,
    clerkUploadExternalProforma,
    attachDeliveryNote,
    submitAutoDraft,
    updateAutoDraftLines,
    cancelAutoDraft,
    refreshPortalState,
  } = usePortalData();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const actor = useClerkActor(state, user);
  const invoices: readonly ClerkInvoice[] = state.invoices || [];

  // Force a fresh fetch on mount so the clerk always sees the latest proforma / requisition status
  // without waiting for the 15-second polling interval.
  useEffect(() => {
    refreshPortalState({ force: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(
    () => clerkVisibleStockItems(state, actor),
    [state.stockItems, state.users, actor?.id, actor?.location, actor?.department, actor?.team]
  );
  const priorityMeta = [
    { id: 'low', label: 'Low', copy: 'Standard restocking, 3-5 business days.' },
    { id: 'medium', label: 'Medium', copy: 'Required for upcoming tasks, 1-2 business days.' },
    { id: 'high', label: 'High', copy: 'Production bottleneck potential, 24-hour fulfillment.' },
    { id: 'urgent', label: 'Urgent', copy: 'Critical line stoppage, immediate dispatch.' },
  ];
  const [err, setErr] = useState('');
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [department, setDepartment] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [reqLines, setReqLines] = useState(() => [newMaterialReqLine()]);
  const [prefillApplied, setPrefillApplied] = useState(false);
  const [form, setForm] = useState<{ priority: string; reason: string }>({ priority: 'low', reason: '' });
  const [exportMonth, setExportMonth] = useState('');
  const [exportCategory, setExportCategory] = useState('all');
  const [reqFilter, setReqFilter] = useState('all');
  const [reqSearch, setReqSearch] = useState('');
  const [selectedReqForPdf, setSelectedReqForPdf] = useState<ClerkRequisition | null>(null);
  const [selectedReqForEdit, setSelectedReqForEdit] = useState<ClerkRequisition | null>(null);
  const [clerkDocPreview, setClerkDocPreview] = useState<DocPreview | null>(null);
  const [externalUploadReq, setExternalUploadReq] = useState<ExternalUploadTarget | null>(null);
  const deliveryNoteInputRef = useRef<HTMLInputElement | null>(null);
  const deliveryNoteTargetReqIdRef = useRef<string | null>(null);
  const [deliveryNoteUploadingReqId, setDeliveryNoteUploadingReqId] = useState<string | null>(null);
  const preferredDepartment = String(actor?.department || user?.department || actor?.team || user?.team || 'Operation').trim();

  useEffect(() => {
    if (preferredDepartment) {
      setDepartment(preferredDepartment);
    }
  }, [actor?.department, user?.department, actor?.team, user?.team, preferredDepartment]);

  useEffect(() => {
    const prefill = location.state?.prefillReqLines;
    if (!prefillApplied && Array.isArray(prefill) && prefill.length > 0) {
      setReqLines(prefill.map((line) => ({ ...newMaterialReqLine(), ...line })));
      setPrefillApplied(true);
    }
  }, [location.state?.prefillReqLines, prefillApplied]);

  const defaultStock = items[0];
  const selectedItem = defaultStock;
  const stockPercent = Math.max(
    8,
    Math.min(
      100,
      Math.round((Number(selectedItem?.quantity || 0) / Math.max(1, Number(selectedItem?.maxThreshold || 1500))) * 100)
    )
  );
  const priorityMap: Record<string, RequisitionPriority> = { low: 'low', medium: 'normal', high: 'high', urgent: 'critical' };
  const priorityCopy = priorityMeta.find((p) => p.id === form.priority)?.copy || '';
  const filteredMyRequisitions = useMemo(() => {
    let list = clerkVisibleRecords<ClerkRequisition>(state.requisitions, actor);
    if (reqFilter !== 'all') {
      list = list.filter((r) => requestStatusBucket(r.status).toLowerCase() === reqFilter.toLowerCase());
    }
    const q = reqSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          String(r.id).toLowerCase().includes(q) ||
          String(r.title || '').toLowerCase().includes(q) ||
          (r.lines || []).some((l) => String(l.description || '').toLowerCase().includes(q))
      );
    }
    return list.sort((a, b) => new Date(b.requestedAt || b.updatedAt || 0).getTime() - new Date(a.requestedAt || a.updatedAt || 0).getTime());
  }, [state.requisitions, actor?.id, actor?.location, actor?.department, actor?.team, reqFilter, reqSearch]);

  useEffect(() => {
    if (typeof setRailSlot !== 'function') return undefined;
    setRailSlot(
      <ClerkMaterialsRailExport
        t={t}
        companyName={state.company?.name}
        stockItems={items}
        requisitions={clerkVisibleRecords(state.requisitions, actor)}
        exportMonth={exportMonth}
        setExportMonth={setExportMonth}
        exportCategory={exportCategory}
        setExportCategory={setExportCategory}
      />
    );
    return () => setRailSlot(null);
  }, [setRailSlot, t, state.company?.name, items, state.requisitions, actor?.id, exportMonth, exportCategory]);

  function updateLine(id: string, patch: Partial<MaterialReqLine>) {
    setReqLines((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setSubmitted(false);
  }

  function addLine() {
    setReqLines((rows) => [...rows, newMaterialReqLine()]);
    setSubmitted(false);
  }

  function openClerkDeliveryNotePicker(requisitionId: string) {
    deliveryNoteTargetReqIdRef.current = requisitionId;
    deliveryNoteInputRef.current?.click();
  }

  async function onClerkDeliveryNoteFileChange(ev: ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    const reqId = deliveryNoteTargetReqIdRef.current;
    ev.target.value = '';
    deliveryNoteTargetReqIdRef.current = null;
    if (!file || !reqId) return;

    const okType = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!okType) {
      showFlash('Please choose a PDF file.', 'warn');
      return;
    }

    const inv = invoiceForClerkDeliveryNoteUpload(state.invoices, reqId);
    if (!inv) {
      showFlash('Delivery note can be uploaded after finance marks this request as paid.', 'warn');
      return;
    }

    setDeliveryNoteUploadingReqId(reqId);
    showFlash(t('app.clerk.deliveryNoteToastUploading'), 'loading');
    try {
      const resp = await apiUploadMedia(file);
      const url = resp?.secure_url || resp?.url;
      if (!url) throw new Error('Upload did not return a file URL.');
      await attachDeliveryNote(inv.id, url);
      showFlash(t('app.clerk.deliveryNoteToastSuccess'), 'ok');
    } catch (e) {
      showFlash((e instanceof Error && e.message) || t('app.clerk.deliveryNoteToastError'), 'error');
    } finally {
      setDeliveryNoteUploadingReqId(null);
    }
  }

  function removeLine(id: string) {
    setReqLines((rows) => (rows.length <= 1 ? rows : rows.filter((r) => r.id !== id)));
    setSubmitted(false);
  }

  function downloadRequisitionExcel() {
    const dept = department.trim() || '—';
    const dn = deliveryNote.trim() || '—';
    const dateStr = new Date().toLocaleString();
    const notes = form.reason.trim() || '—';
    const header = [
      [t('app.clerk.requisitionFormTitle')],
      [t('app.clerk.requisitionFormSubtitle')],
      [''],
      [t('app.clerk.requisitionDepartmentLabel'), dept],
      [t('app.clerk.requisitionDeliveryNoteLabel'), dn],
      [t('app.clerk.requisitionDateLabel'), dateStr],
      [t('app.clerk.requisitionInternalNotesLabel'), notes],
      [''],
      [
        t('app.clerk.requisitionColNo'),
        t('app.clerk.requisitionColDescription'),
        t('app.clerk.requisitionColDateValue'),
        t('app.clerk.requisitionColQtyRequested'),
        t('app.clerk.requisitionColQtyReceived'),
        t('app.clerk.requisitionColUnit'),
      ],
      ...reqLines.map((row, i) => [
        i + 1,
        row.description || '',
        row.dateValue || '',
        row.quantityRequested,
        row.quantityReceived === '' || row.quantityReceived == null ? '' : row.quantityReceived,
        row.unit || 'units',
      ]),
    ];
    downloadAoAAsXlsx(`requisition-form-${new Date().toISOString().slice(0, 10)}`, header, 'Requisition');
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validLines = reqLines
      .map((row) => ({
        description: String(row.description || '').trim(),
        dateValue: String(row.dateValue || '').trim(),
        quantity: Math.max(0, Number(row.quantityRequested) || 0),
        unit: String(row.unit || 'units').trim() || 'units',
      }))
      .filter((line) => line.description && line.quantity >= 1);
    if (!validLines.length) {
      setErr(t('app.clerk.requisitionErrorLines'));
      showFlash(t('app.clerk.requisitionErrorLines'), 'warn');
      setSubmitted(false);
      return;
    }
    const dept = department.trim() || actor?.team || actor?.location || 'General';
    const title = t('app.clerk.requisitionTitleSubmit', { department: dept });
    const linesPayload: RequisitionLineInput[] = validLines.map((line) => ({
      description: line.description,
      dateValue: line.dateValue,
      quantity: line.quantity,
      unit: line.unit,
    }));
    setReqSubmitting(true);
    showFlash(t('app.clerk.requisitionToastSubmitting'), 'loading');
    try {
      await createRequisition(
        {
          title,
          lines: linesPayload,
          priority: priorityMap[form.priority] || form.priority,
          location: selectedItem?.location || actor?.location || 'Warehouse-B / A14',
          requestingDepartment: department.trim(),
          deliveryNote: deliveryNote.trim(),
          clerkJustification: form.reason.trim(),
        },
      );
      setReqLines([newMaterialReqLine()]);
      setDepartment('');
      setDeliveryNote('');
      setForm({ priority: 'low', reason: '' });
      setErr('');
      setSubmitted(true);
      showFlash(t('app.clerk.requisitionToastSuccess'), 'ok');
    } catch (ex) {
      const message = ex instanceof Error ? ex.message : '';
      setErr(message);
      setSubmitted(false);
      showFlash(message || t('app.clerk.requisitionToastError'), 'error');
    } finally {
      setReqSubmitting(false);
    }
  }

  return (
    <div className={ui.materialsBoard}>
      <div className={ui.materialsHeader}>
        <button type="button" className={ui.materialsBackBtn} onClick={() => navigate('/app/clerk/inventory')}>
          ← Return to Inventory
        </button>
        <h1 className={ui.materialsTitle}>{t('app.clerk.materialsTitle')}</h1>
        <p className={ui.materialsLead}>{t('app.clerk.materialsLeadRequisition')}</p>
      </div>

      {err ? <p className={ui.err}>{err}</p> : null}

      <div className={ui.materialsGrid}>
        <section className={ui.materialsFormCard}>
          <form className={ui.materialsForm} onSubmit={submitRequest}>
            <div className={ui.materialsRequisitionCard}>
              <h2 className={ui.materialsRequisitionH1}>{t('app.clerk.requisitionFormTitle')}</h2>
            <label className={ui.materialsField}>
                <span>{t('app.clerk.requisitionDepartmentField')}</span>
              <input
                className={ui.materialsInput}
                  value={preferredDepartment || department || 'Operation'}
                  readOnly
                  disabled
                  style={{
                    background: 'var(--ec-bg-soft, #f1f5f9)',
                    cursor: 'not-allowed',
                    color: 'var(--ec-muted, #64748b)',
                    fontWeight: 600,
                  }}
                  placeholder={t('app.clerk.requisitionDepartmentPlaceholder')}
                  autoComplete="organization"
              />
            </label>
              <label className={ui.materialsField}>
                <span>{t('app.clerk.requisitionDeliveryNoteField')} <span className={ui.optionalText}>(optional)</span></span>
                <textarea
                  className={ui.materialsTextarea}
                  rows={3}
                  value={deliveryNote}
                  onChange={(e) => {
                    setDeliveryNote(e.target.value);
                    setSubmitted(false);
                  }}
                  placeholder={t('app.clerk.requisitionDeliveryNotePlaceholder')}
                  maxLength={500}
                />
                <div className={ui.characterCount}>
                  {deliveryNote.length}/500 characters
                </div>
              </label>

              <div className={ui.materialsRequisitionTableWrap}>
                <table className={ui.materialsRequisitionTable}>
                  <thead>
                    <tr>
                      <th scope="col">{t('app.clerk.requisitionColNo')}</th>
                      <th scope="col">{t('app.clerk.requisitionColDescription')}</th>
                      <th scope="col">{t('app.clerk.requisitionColDateValue')}</th>
                      <th scope="col">{t('app.clerk.requisitionColQtyRequested')}</th>
                      <th scope="col">{t('app.clerk.requisitionColQtyReceived')}</th>
                      <th scope="col">{t('app.clerk.requisitionColUnit')}</th>
                      <th scope="col" className={ui.materialsRequisitionThActions}>
                        <span className={ui.visuallyHidden}>{t('app.clerk.requisitionRowActions')}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {reqLines.map((row, index) => (
                      <tr key={row.id}>
                        <td className={ui.materialsRequisitionTdNum} data-label={t('app.clerk.requisitionColNo')}>
                          {index + 1}
                        </td>
                        <td data-label={t('app.clerk.requisitionColDescription')}>
                          <input
                            className={ui.materialsRequisitionInput}
                            list="clerk-material-catalog"
                            value={row.description}
                            onChange={(e) => updateLine(row.id, { description: e.target.value })}
                            placeholder={t('app.clerk.requisitionDescriptionPlaceholder')}
                          />
                        </td>
                        <td data-label={t('app.clerk.requisitionColDateValue')}>
                          <input
                            className={ui.materialsRequisitionInputDate}
                            type="date"
                            value={row.dateValue}
                            onChange={(e) => updateLine(row.id, { dateValue: e.target.value })}
                            aria-label={t('app.clerk.requisitionColDateValue')}
                          />
                        </td>
                        <td data-label={t('app.clerk.requisitionColQtyRequested')}>
                          <input
                            className={ui.materialsRequisitionInputNum}
                            type="number"
                            min={1}
                            value={row.quantityRequested}
                            onChange={(e) => updateLine(row.id, { quantityRequested: e.target.value })}
                          />
                        </td>
                        <td data-label={t('app.clerk.requisitionColQtyReceived')}>
                          <input
                            className={ui.materialsRequisitionInputNum}
                            type="number"
                            min={0}
                            value={row.quantityReceived}
                            onChange={(e) => updateLine(row.id, { quantityReceived: e.target.value })}
                            placeholder="—"
                            aria-label={t('app.clerk.requisitionColQtyReceived')}
                          />
                        </td>
                        <td data-label={t('app.clerk.requisitionColUnit')}>
                          <input
                            className={ui.materialsRequisitionInputUnit}
                            value={row.unit}
                            onChange={(e) => updateLine(row.id, { unit: e.target.value })}
                          />
                        </td>
                        <td className={ui.materialsRequisitionTdActions} data-label={t('app.clerk.requisitionRowActions')}>
                          <button
                            type="button"
                            className={ui.materialsRequisitionRemoveBtn}
                            onClick={() => removeLine(row.id)}
                            disabled={reqLines.length <= 1}
                          >
                            {t('app.clerk.requisitionRemoveRow')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <datalist id="clerk-material-catalog">
                {items.map((item) => (
                  <option key={item.id} value={item.name} />
                ))}
              </datalist>
              <button type="button" className={ui.materialsRequisitionAddBtn} onClick={addLine}>
                {t('app.clerk.requisitionAddRow')}
              </button>
            </div>

            <div className={ui.portalProfileFormStack}>
              <div className={ui.portalProfilePair}>
              <label className={ui.materialsField}>
                  <span>{t('app.clerk.requisitionPriorityLabel')}</span>
                <InventoryFilterSelect
                  value={form.priority}
                  onChange={(val) => {
                    setForm({ ...form, priority: val });
                    setSubmitted(false);
                  }}
                  options={priorityMeta.map((p) => ({ value: p.id, label: p.label }))}
                />
              </label>
                <div className={ui.materialsPriorityHint} aria-live="polite">
                  {priorityCopy}
                </div>
            </div>

              <div className={ui.portalProfileRowFull}>
            <label className={ui.materialsField}>
                  <span>{t('app.clerk.requisitionJustificationLabel')}</span>
              <textarea
                className={ui.materialsTextarea}
                    rows={4}
                    placeholder={t('app.clerk.requisitionJustificationPlaceholder')}
                value={form.reason}
                onChange={(event) => {
                  setForm({ ...form, reason: event.target.value });
                  setSubmitted(false);
                }}
              />
            </label>
              </div>
            </div>

            <div className={ui.materialsFormActions}>
            <button type="submit" className={ui.materialsSubmitBtn} disabled={reqSubmitting} aria-busy={reqSubmitting}>
                {reqSubmitting ? t('app.clerk.requisitionSubmitting') : t('app.clerk.requisitionSubmit')}
            </button>
              <button type="button" className={ui.materialsExcelBtn} onClick={downloadRequisitionExcel}>
                {t('app.clerk.requisitionDownloadExcel')}
              </button>
            </div>

            <p className={ui.materialsFootnote}>
              {submitted ? t('app.clerk.requisitionSuccessFootnote') : t('app.clerk.requisitionDefaultFootnote')}
            </p>
          </form>
        </section>

        <section className={ui.materialsGuideCardWide}>
          <input
            ref={deliveryNoteInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className={ui.visuallyHidden}
            aria-hidden
            tabIndex={-1}
            onChange={onClerkDeliveryNoteFileChange}
          />
          <p className={ui.materialsGuideEyebrow}>Request status</p>
          <div className={ui.materialsRequestStatusHead}>
            <h2 className={ui.materialsRequestStatusTitle}>Approved, Pending, and Rejected requests</h2>
            <span className={ui.materialsRequestStatusMeta}>
              {filteredMyRequisitions.length} {filteredMyRequisitions.length === 1 ? 'request' : 'requests'}
            </span>
          </div>

          <div className={ui.materialsTableToolbar}>
            <div className={ui.materialsFilterGroup}>
              {['all', 'draft', 'pending', 'approved', 'rejected'].map((f) => (
                <button
                  key={f}
                  type="button"
                  className={reqFilter === f ? `${ui.materialsFilterBtn} ${ui.materialsFilterBtnActive}` : ui.materialsFilterBtn}
                  onClick={() => setReqFilter(f)}
                >
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            <input
              type="search"
              className={ui.materialsTableSearch}
              placeholder="Search request ID or items..."
              value={reqSearch}
              onChange={(e) => setReqSearch(e.target.value)}
            />
          </div>
          <div className={ui.materialsRequestStatusTableWrap}>
            <table className={ui.materialsRequestStatusTable}>
              <thead>
                <tr>
                  <th scope="col">Request</th>
                  <th scope="col">Qty</th>
                  <th scope="col">Status</th>
                  <th scope="col">Stock</th>
                  <th scope="col">Requested</th>
                  <th scope="col">Approved</th>
                  <th scope="col">Proforma</th>
                  <th scope="col">Final Invoice</th>
                  <th scope="col">Delivery note</th>
                </tr>
              </thead>
              <tbody>
                {filteredMyRequisitions.length ? (
                  filteredMyRequisitions.map((req) => {
                    const proformaUrl = proformaUrlForClerkRequisition(state.invoices, req.id);
                    const finalInvoiceUrl = finalInvoiceUrlForClerkRequisition(state.invoices, req.id);
                    const statusBucket = req.status === 'closed' ? 'Closed' : requestStatusBucket(req.status);
                    const isApproved = requestStatusBucket(req.status) === 'Approved' || req.status === 'closed';
                    const stockState = requestStockState(req, items);
                    const qtyRequested = (req.lines || []).reduce((sum, line) => sum + Number(line.quantity || 0), 0);
                    const reqIdNorm = String(req.id || '').trim();
                    const proforma =
                      invoices.find(
                        (inv) =>
                          String(inv.requisitionId || inv.stockRequestId || '').trim() === reqIdNorm &&
                          inv.type === 'proforma'
                      ) ||
                      invoices.find(
                        (inv) =>
                          String(inv.requisitionId || inv.stockRequestId || '').trim() === reqIdNorm &&
                          inv.type === 'final' &&
                          String(inv.attachmentUrl || '').trim()
                      );
                    const deliveryNoteUrl = deliveryNoteUrlForClerkRequisition(state.invoices, req.id);
                    const canUploadDeliveryNote = Boolean(invoiceForClerkDeliveryNoteUpload(state.invoices, req.id));
                    const requestedAt = req.requestedAt || req.createdAt;
                    const reviewedAt = isApproved ? (req.reviewedAt || req.updatedAt || req.requestedAt || req.createdAt) : null;
                    const isNoPortalSupplier = !req.supplierId || String(req.supplierId).trim() === '';
                    const canUploadProforma = isNoPortalSupplier && isApproved && !proformaUrl && !proforma;
                    // For non-portal suppliers (including approvedExternal), allow final invoice upload after proforma is uploaded and accepted
                    const canUploadFinalInvoice = isNoPortalSupplier && isApproved && proformaUrl && !finalInvoiceUrl;
                    const canUploadDeliveryNoteForNoPortal = isNoPortalSupplier && isApproved && finalInvoiceUrl && !deliveryNoteUrl;
                    return (
                      <tr key={req.id}>
                        <td>
                          <button
                            type="button"
                            className={ui.materialsLinkBtn}
                            onClick={() => setSelectedReqForPdf(req)}
                            title="View Requisition PDF"
                          >
                            {req.id}
                          </button>
                        </td>
                        <td>{qtyRequested || '—'}</td>
                        <td>
                          <span
                            className={
                              statusBucket === 'Approved'
                                ? `${ui.badge} ${ui.badgeOk}`
                                : statusBucket === 'Rejected' || statusBucket === 'Cancelled'
                                  ? `${ui.badge} ${ui.badgeBad}`
                                  : `${ui.badge} ${ui.badgeWarn}`
                            }
                          >
                            {statusBucket}
                          </span>
                          {!isApproved && req.status !== 'cancelled' && (
                            <div style={{ marginTop: '0.4rem', display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => setSelectedReqForEdit(req)}
                                title="Edit or update this requisition"
                                style={{
                                  padding: '0.25rem 0.5rem',
                                  fontSize: '0.725rem',
                                  borderRadius: '4px',
                                  background: 'var(--ec-primary, #692751)',
                                  color: 'white',
                                  border: 'none',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (window.confirm(`Are you sure you want to delete requisition ${req.id}?`)) {
                                    showFlash('Deleting requisition...', 'loading');
                                    try {
                                      await cancelAutoDraft(req.id);
                                      showFlash('Requisition deleted successfully.', 'ok');
                                    } catch (err) {
                                      showFlash((err instanceof Error && err.message) || 'Failed to delete requisition.', 'error');
                                    }
                                  }
                                }}
                                title="Delete this requisition"
                                style={{
                                  padding: '0.25rem 0.5rem',
                                  fontSize: '0.725rem',
                                  borderRadius: '4px',
                                  background: '#ef4444',
                                  color: 'white',
                                  border: 'none',
                                  cursor: 'pointer',
                                  fontWeight: 700,
                                }}
                              >
                                Delete
                              </button>
                            </div>
                          )}
                          {req.status === 'rejected' && String(req.supervisorNote || '').trim() ? (
                            <p className={ui.materialsClerkRejectionNote}>
                              {t('app.clerk.requisitionSupervisorReason', { reason: String(req.supervisorNote).trim() })}
                            </p>
                          ) : null}
                        </td>
                        <td>{stockState}</td>
                        <td>{requestedAt ? (() => { const d = new Date(requestedAt); return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`; })() : '—'}</td>
                        <td>{reviewedAt ? (() => { const d = new Date(reviewedAt); return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`; })() : '—'}</td>
                        <td className={ui.materialsProformaCell}>
                          {proformaUrl || proforma ? (
                            <div className={ui.materialsActionRow}>
                              {proformaUrl || proforma?.attachmentUrl ? (
                                <button
                                  type="button"
                                  className={ui.invoiceDocBtn}
                                  title="Proforma"
                                  onClick={() =>
                                    setClerkDocPreview({
                                      url: clerkResolveDocUrl(proformaUrl || proforma?.attachmentUrl),
                                      title: 'Proforma',
                                    })
                                  }
                                >
                                  Proforma
                                </button>
                              ) : (
                                '—'
                              )}
                              {req.status === 'proformaAwaitingClerk' && (
                                <div className={ui.materialsMiniActions}>
                                  <button
                                    type="button"
                                    className={ui.materialsMiniActionBtnOk}
                                    onClick={async () => {
                                      showFlash(t('app.clerk.proformaToastAccepting'), 'loading');
                                      try {
                                        await clerkProformaReview(req.id, 'accepted', 'Clerk accepted proforma');
                                        showFlash(t('app.clerk.proformaToastAccepted'), 'ok');
                                      } catch (e) {
                                        showFlash((e instanceof Error && e.message) || t('app.clerk.proformaToastError'), 'error');
                                      }
                                    }}
                                    title="Accept proforma"
                                  >
                                    <CheckIcon size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className={ui.materialsMiniActionBtnBad}
                                    onClick={async () => {
                                      showFlash(t('app.clerk.proformaToastDeclining'), 'loading');
                                      try {
                                        await clerkProformaReview(req.id, 'rejected', 'Clerk declined proforma');
                                        showFlash(t('app.clerk.proformaToastDeclined'), 'warn');
                                      } catch (e) {
                                        showFlash((e instanceof Error && e.message) || t('app.clerk.proformaToastError'), 'error');
                                      }
                                    }}
                                    title="Decline proforma"
                                  >
                                    <CloseIcon size={14} />
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : canUploadProforma || req.status === 'approvedExternal' ? (
                            <button
                              type="button"
                              className={ui.materialsUploadBtn}
                              onClick={() => {
                                setExternalUploadReq(req);
                              }}
                            >
                              Upload Proforma
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          {finalInvoiceUrl ? (
                            <button
                              type="button"
                              className={ui.materialsViewLink}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}
                              title="Final invoice from supplier"
                              onClick={() =>
                                setClerkDocPreview({
                                  url: resolvePortalDocumentUrl(finalInvoiceUrl) || clerkResolveDocUrl(finalInvoiceUrl),
                                  title: 'Final invoice',
                                })
                              }
                            >
                              Final Invoice
                            </button>
                          ) : canUploadFinalInvoice ? (
                            <button
                              type="button"
                              className={ui.materialsUploadBtn}
                              onClick={() => {
                                setExternalUploadReq({ ...req, uploadType: 'final' });
                              }}
                            >
                              Upload Final Invoice
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          {deliveryNoteUrl ? (
                            <button
                              type="button"
                              className={ui.materialsViewLink}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}
                              onClick={() =>
                                setClerkDocPreview({
                                  url: clerkResolveDocUrl(deliveryNoteUrl),
                                  title: 'Delivery note',
                                })
                              }
                            >
                              View
                            </button>
                          ) : canUploadDeliveryNote || canUploadDeliveryNoteForNoPortal ? (
                            <button
                              type="button"
                              className={ui.materialsUploadBtn}
                              disabled={deliveryNoteUploadingReqId === req.id}
                              onClick={() => openClerkDeliveryNotePicker(req.id)}
                            >
                              {deliveryNoteUploadingReqId === req.id ? 'Uploading…' : 'Upload PDF'}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={9} className={ui.materialsRequestStatusEmpty}>
                      No requests yet. Submit a requisition above to start tracking status.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className={ui.materialsRequestStatusNote}>{t('app.clerk.requisitionFormSubtitle')}</p>
        </section>

        <RequisitionPdfModal
          isOpen={!!selectedReqForPdf}
          req={selectedReqForPdf}
          onClose={() => setSelectedReqForPdf(null)}
          onDownload={downloadRequisitionPdf}
          users={state.users}
          company={state.company}
        />

        <EditDraftRequisitionModal
          isOpen={!!selectedReqForEdit}
          requisition={selectedReqForEdit}
          onClose={() => setSelectedReqForEdit(null)}
          onSave={updateAutoDraftLines}
          onSubmit={submitAutoDraft}
          onCancel={cancelAutoDraft}
        />

        <ClerkUploadExternalProformaModal
          isOpen={!!externalUploadReq}
          requisition={externalUploadReq}
          onClose={() => setExternalUploadReq(null)}
          onUpload={async (reqId, payload) => {
            showFlash('Uploading document...', 'loading');
            try {
              await clerkUploadExternalProforma(reqId, payload);
              if (payload.type === 'final') {
                showFlash('Final invoice uploaded successfully!', 'ok');
              } else {
                showFlash('Proforma uploaded — finance can review it next.', 'ok');
              }
            } catch (err) {
              showFlash((err instanceof Error && err.message) || 'Failed to upload document.', 'error');
              throw err;
            }
          }}
        />

        <DocumentViewerModal
          open={Boolean(clerkDocPreview?.url)}
          title={clerkDocPreview?.title}
          url={clerkDocPreview?.url}
          onClose={() => setClerkDocPreview(null)}
        />

        <aside className={ui.materialsRail}>
          <section className={ui.materialsStockCard}>
            <p className={ui.materialsSideEyebrow}>Current available stock</p>
            <div className={ui.materialsStockValue}>
              <strong>{Number(selectedItem?.quantity || 0).toLocaleString()}</strong>
              <span>Units</span>
            </div>
            <div className={ui.materialsStockTrack}>
              <div className={ui.materialsStockFill} style={{ width: `${stockPercent}%` }} />
            </div>
            <div className={ui.materialsStatList}>
              <div className={ui.materialsStatRow}>
                <span>Last Replenished</span>
                <strong>—</strong>
              </div>
              <div className={ui.materialsStatRow}>
                <span>Reorder Point</span>
                <strong className={ui.materialsStatWarn}>
                  {Number.isFinite(Number(selectedItem?.minThreshold)) ? Number(selectedItem?.minThreshold) : '—'} Units
                </strong>
              </div>
              <div className={ui.materialsStatRow}>
                <span>Storage Location</span>
                <strong>{selectedItem?.location || actor?.location || '—'}</strong>
              </div>
            </div>
          </section>

          <section className={ui.materialsPromoCard}>
            <div>
              <strong>The Intelligent Ledger</strong>
              <span>Precision Inventory Management System</span>
            </div>
          </section>
        </aside>

        <section className={ui.materialsGuideCardWide}>
            <p className={ui.materialsGuideEyebrow}>Priority guidelines</p>
            <div className={ui.materialsGuideList}>
              {priorityMeta.map((entry) => (
                <article
                  key={entry.id}
                  className={
                    entry.id === 'low'
                      ? `${ui.materialsGuideItem} ${ui.materialsGuideLow}`
                      : entry.id === 'medium'
                        ? `${ui.materialsGuideItem} ${ui.materialsGuideMedium}`
                        : entry.id === 'high'
                          ? `${ui.materialsGuideItem} ${ui.materialsGuideHigh}`
                          : `${ui.materialsGuideItem} ${ui.materialsGuideUrgent}`
                  }
                >
                  <strong>{entry.label}</strong>
                  <span>{entry.copy}</span>
                </article>
              ))}
            </div>
          </section>

      </div>
    </div>
  );
}

export function ClerkExpiry() {
  const { t } = useI18n();
  const { state } = usePortalData();
  const { user } = useAuth();
  const navigate = useNavigate();
  const actor = useClerkActor(state, user);
  const items = clerkVisibleStockItems(state, actor)
    .filter((item) => item.expiryDate)
    // expiryDate is set here, so daysUntil never returns null; ?? 0 only satisfies the type.
    .map((item) => ({ ...item, daysLeft: daysUntil(item.expiryDate) ?? 0 }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
  const [filter, setFilter] = useState('all');
  const [salvageMarked, setSalvageMarked] = useState<string[]>([]);
  const [expCat, setExpCat] = useState('all');
  const [expQ, setExpQ] = useState('');

  const criticalItems = items.filter((item) => item.daysLeft <= 2);
  const upcomingItems = items.filter((item) => item.daysLeft > 2 && item.daysLeft <= 30);
  const stableItems = items.filter((item) => item.daysLeft > 30);
  const underMinItems = items.filter((item) => Number(item.quantity || 0) <= Number(item.minThreshold || 0));
  const filteredItems =
    filter === 'critical' ? criticalItems : filter === 'upcoming' ? items.filter((item) => item.daysLeft <= 30) : items;
  const expCategories = useMemo(() => [...new Set(items.map((i) => i.category).filter(Boolean))].sort(), [items]);
  const qExp = expQ.trim().toLowerCase();
  const queueItems = filteredItems.filter((item) => {
    if (expCat !== 'all' && item.category !== expCat) return false;
    if (qExp && !`${item.name} ${item.sku || ''}`.toLowerCase().includes(qExp)) return false;
    return true;
  });
  const expiryQueuePager = usePagedList(queueItems, { resetKey: `${filter}|${expCat}|${expQ}` });
  const roadmapCritical = criticalItems[0] || items[0];
  const roadmapNext = upcomingItems[0] || items.find((item) => item.daysLeft > 2) || items[1];
  const roadmapFuture = stableItems[0] || items[items.length - 1];
  const assistantFocus = criticalItems[0] || upcomingItems[0] || items[0];
  const wasteDrop = items.length ? Math.max(8, Math.min(21, Math.round((stableItems.length / items.length) * 18))) : 14;

  function exportLog() {
    const title = 'INTELLIGENT LEDGER - INVENTORY EXPIRY LOG';
    const metadata = [`Generated on: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}`];
    const filterDesc = [`Active Filters: Category: ${expCat}, Search: ${expQ || 'All'}, View: ${filter}`];
    
    const headers = [
      'Inventory Item', 
      'SKU Code', 
      'Classification', 
      'Expiry Status', 
      'Days Remaining', 
      'Expiration Date', 
      'Stored Qty', 
      'Unit of Measure',
      'Storage Location'
    ];
    
    const rows = items.map((item) => {
      let status = 'Stable';
      if (item.daysLeft <= 2) status = 'CRITICAL';
      else if (item.daysLeft <= 14) status = 'Warning';
      else if (item.daysLeft <= 30) status = 'Upcoming';
      
      return [
        item.name,
        item.sku || '—',
        item.category || '—',
        status,
        item.daysLeft,
        shortMonthDay(item.expiryDate),
        item.quantity,
        item.unit || 'Units',
        item.location || '—',
      ];
    });

    const aoa = [
      [title],
      metadata,
      filterDesc,
      [''], // spacer
      headers,
      ...rows
    ];

    downloadAoAAsXlsx('clerk-expiry-report', aoa, 'Expiry Status Log');
  }

  function toggleSalvage(itemId: string) {
    setSalvageMarked((current) => (current.includes(itemId) ? current.filter((id) => id !== itemId) : [...current, itemId]));
  }

  return (
    <div className={ui.expiryBoard}>
      <header className={ui.expiryHeader}>
        <div className={ui.expiryHeaderTop}>
          <div className={ui.expiryTitleBlock}>
          <h1 className={ui.expiryTitle}>{t('app.clerk.expiryTitle')}</h1>
          <p className={ui.expiryLead}>Prioritized oversight of assets nearing end-of-life status.</p>
        </div>
          <button type="button" className={ui.expiryExportBtn} onClick={exportLog}>
            {t('app.clerk.expiryDownloadExcel')}
          </button>
        </div>
        <div className={ui.expiryToolbar} role="search">
          <div className={ui.expiryFilterGroup}>
            <button
              type="button"
              className={filter === 'all' ? `${ui.expiryFilterBtn} ${ui.expiryFilterBtnActive}` : ui.expiryFilterBtn}
              onClick={() => setFilter('all')}
            >
              All Items
            </button>
            <button
              type="button"
              className={filter === 'critical' ? `${ui.expiryFilterBtn} ${ui.expiryFilterBtnActive}` : ui.expiryFilterBtn}
              onClick={() => setFilter('critical')}
            >
              Filter by Status
            </button>
            <button
              type="button"
              className={filter === 'upcoming' ? `${ui.expiryFilterBtn} ${ui.expiryFilterBtnActive}` : ui.expiryFilterBtn}
              onClick={() => setFilter('upcoming')}
            >
              30 Days
            </button>
          </div>
          <div className={ui.expiryToolbarField}>
            <InventoryFilterSelect
              value={expCat}
              onChange={setExpCat}
              options={[{ value: 'all', label: 'All categories' }, ...expCategories.map(c => ({ value: c, label: c }))]}
            />
          </div>
          <div className={`${ui.expiryToolbarField} ${ui.expiryToolbarSearch}`}>
          <input
            className={ui.portalFilterSearch}
              placeholder={t('app.clerk.expirySearchPlaceholder')}
            value={expQ}
            onChange={(e) => setExpQ(e.target.value)}
              aria-label={t('app.clerk.expirySearchAria')}
            />
          </div>
          <ClearFiltersIconButton
            title={t('common.clearFiltersAria')}
          onClick={() => {
            setExpCat('all');
            setExpQ('');
          }}
          />
      </div>
      </header>

      <div className={ui.expirySummaryRow}>
        <article className={`${ui.expirySummaryCard} ${ui.expirySummaryCritical}`}>
          <p className={ui.expirySummaryLabel}>Critical alert</p>
          <p className={ui.expirySummaryValue}>{criticalItems.length} Items</p>
          <span className={ui.expirySummaryMeta}>Expiring within the next 48 hours</span>
        </article>

        <article className={`${ui.expirySummaryCard} ${ui.expirySummaryUpcoming}`}>
          <p className={ui.expirySummaryLabel}>Upcoming expiry</p>
          <p className={ui.expirySummaryValue}>{items.filter((item) => item.daysLeft <= 30).length} Items</p>
          <span className={ui.expirySummaryMeta}>Nearing threshold (30 days left)</span>
        </article>

        <article className={ui.expirySummaryCard}>
          <p className={ui.expirySummaryLabel}>Under minimum</p>
          <p className={ui.expirySummaryValue}>{underMinItems.length} Items</p>
          <span className={ui.expirySummaryMeta}>Qty at or below minimum threshold</span>
        </article>

        <article className={ui.expirySummaryCard}>
          <p className={ui.expirySummaryLabel}>Total monitored</p>
          <p className={ui.expirySummaryValue}>{items.length} SKUs</p>
          <span className={ui.expirySummaryMeta}>Active items with shelf-life tracking</span>
        </article>

        <article className={ui.expiryAssistantCard}>
          <p className={ui.expirySummaryLabel}>Curation assistant</p>
          <p className={ui.expiryAssistantText}>
            AI suggests marking <strong>{assistantFocus?.name || 'critical reagents'}</strong> for salvage based on
            historical low demand periods.
          </p>
          <button type="button" className={ui.expiryAssistantLink} onClick={() => navigate('/app/clerk/documents')}>
            Review Suggestions →
          </button>
        </article>
      </div>

      <div className={ui.expiryContentGrid}>
        <section className={ui.expiryQueueSection}>
          <div className={ui.expirySectionHead}>
            <h2 className={ui.expirySectionTitle}>Urgent Queue</h2>
            <div className={ui.expiryLegend}>
              <span>
                <i className={ui.expiryLegendCritical} />
                Critical
              </span>
              <span>
                <i className={ui.expiryLegendWarn} />
                Warning
              </span>
            </div>
          </div>

          <div className={ui.expiryTableWrap}>
            {queueItems.length ? (
              <table className={ui.expiryTable}>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>SKU</th>
                    <th>Status</th>
                    <th>Produced</th>
                    <th>Expiry</th>
                    <th>Stock</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {expiryQueuePager.pageSlice.map((item) => {
                    const critical = item.daysLeft <= 2;
                    const low = Number(item.quantity || 0) <= Number(item.minThreshold || 0);
                    const progress = Math.max(
                      10,
                      Math.min(100, Math.round((Number(item.quantity || 0) / Math.max(1, Number(item.maxThreshold || 100))) * 100))
                    );
                    return (
                      <tr key={item.id} className={critical ? ui.expiryTableRowCritical : ui.expiryTableRow}>
                        <td className={ui.expiryTableName}>{item.name}</td>
                        <td className={ui.expiryTableSku}>{item.sku || '—'}</td>
                        <td>
                          <span className={critical ? `${ui.expiryTag} ${ui.expiryTagCritical}` : `${ui.expiryTag} ${ui.expiryTagUpcoming}`}>
                            {critical ? '< 48 hrs' : `${item.daysLeft}d`}
                          </span>
                        </td>
                        <td className={ui.expiryTableDate}>{shortMonthDay(new Date(Date.now() - Math.max(30, item.daysLeft * 8) * 86400000))}</td>
                        <td className={ui.expiryTableDateExpiry}>{shortMonthDay(item.expiryDate)}</td>
                        <td className={ui.expiryTableStockCell}>
                          <div className={ui.expiryTableStockBar}>
                            <div
                              className={critical ? `${ui.expiryTableStockFill} ${ui.expiryTableStockFillCritical}` : ui.expiryTableStockFill}
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                          <span className={ui.expiryTableStockPct}>
                            {progress}% · {Number(item.quantity || 0)}/{Number(item.minThreshold || 0)}
                            {low ? ' · LOW' : ''}
                          </span>
                        </td>
                        <td className={ui.expiryTableActions}>
                          <button type="button" className={ui.expiryPrimaryBtn} onClick={() => window.dispatchEvent(new CustomEvent('ecunga-open-bill-item-modal'))}>
                            Record Usage
                          </button>
                          <button type="button" className={ui.expirySecondaryBtn} onClick={() => toggleSalvage(item.id)}>
                            {salvageMarked.includes(item.id) ? <><CheckIcon size={14} /> Salvage</> : 'Mark Salvage'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className={ui.empty} style={{ padding: '1.5rem', textAlign: 'center' }}>No expiring inventory items match this filter.</p>
            )}
          </div>
          <ListPageControls
            variant="feed"
            rangeFrom={expiryQueuePager.rangeFrom}
            rangeTo={expiryQueuePager.rangeTo}
            total={expiryQueuePager.total}
            page={expiryQueuePager.page}
            pageCount={expiryQueuePager.pageCount}
            pagerNums={expiryQueuePager.pagerNums}
            onPrev={expiryQueuePager.goPrev}
            onNext={expiryQueuePager.goNext}
            onSelectPage={expiryQueuePager.setPage}
            canPrev={expiryQueuePager.canPrev}
            canNext={expiryQueuePager.canNext}
          />
        </section>

        <aside className={ui.expiryRail}>
          <section className={ui.expiryRoadmapCard}>
            <div className={ui.expirySectionHead}>
              <h2 className={ui.expirySectionTitle}>Expiry Roadmap</h2>
            </div>
            {/* Simple bar chart for days-left overview */}
            {(() => {
              const chartData = [
                { label: 'Critical', days: roadmapCritical?.daysLeft ?? 1, color: '#d14343', cap: 2 },
                { label: 'Upcoming', days: roadmapNext?.daysLeft ?? 14, color: 'var(--ec-primary-light)', cap: 30 },
                { label: 'Stable', days: roadmapFuture?.daysLeft ?? 60, color: '#c8d8ea', cap: 90 },
              ];
              const maxDays = Math.max(...chartData.map((d) => Math.min(d.days, d.cap)), 1);
              return (
                <div className={ui.expiryRoadmapChart}>
                  {chartData.map((bar) => {
                    const pct = Math.round((Math.min(bar.days, bar.cap) / maxDays) * 100);
                    return (
                      <div key={bar.label} className={ui.expiryRoadmapChartRow}>
                        <span className={ui.expiryRoadmapChartLabel}>{bar.label}</span>
                        <div className={ui.expiryRoadmapChartTrack}>
                          <div
                            className={ui.expiryRoadmapChartFill}
                            style={{ width: `${pct}%`, background: bar.color }}
                          />
                        </div>
                        <span className={ui.expiryRoadmapChartVal}>
                          {bar.days != null ? `${bar.days}d` : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
            <div className={ui.expiryTimeline}>
              <div className={ui.expiryTimelineItem}>
                <span className={`${ui.expiryTimelineDot} ${ui.expiryTimelineDotCritical}`} />
                <div>
                  <p className={ui.expiryTimelineLabel}>Critical (48H)</p>
                  <strong>{shortMonthDay(roadmapCritical?.expiryDate)}</strong>
                  <span>{roadmapCritical?.name || 'Critical stock batch'} requires immediate disposal protocol.</span>
                </div>
              </div>
              <div className={ui.expiryTimelineItem}>
                <span className={`${ui.expiryTimelineDot} ${ui.expiryTimelineDotUpcoming}`} />
                <div>
                  <p className={ui.expiryTimelineLabel}>Next Week</p>
                  <strong>{shortMonthDay(roadmapNext?.expiryDate)}</strong>
                  <span>Cluster of medical supplies nearing shelf-life limit. Total volume: {upcomingItems.length || 1} units.</span>
                </div>
              </div>
              <div className={ui.expiryTimelineItem}>
                <span className={ui.expiryTimelineDot} />
                <div>
                  <p className={ui.expiryTimelineLabel}>Future Threshold</p>
                  <strong>{shortMonthDay(roadmapFuture?.expiryDate)}</strong>
                  <span>Inventory levels remain stable for the next replenishment cycle.</span>
                </div>
              </div>
            </div>
          </section>

          <section className={ui.expiryEfficiencyCard}>
            <p className={ui.expiryEfficiencyTitle}>Efficiency Report</p>
            <div className={ui.expiryKpiGrid}>
              <div className={ui.expiryKpiItem}>
                <span className={ui.expiryKpiVal}>+{wasteDrop}%</span>
                <span className={ui.expiryKpiLabel}>Waste reduction</span>
              </div>
              <div className={ui.expiryKpiItem}>
                <span className={ui.expiryKpiVal}>{items.length}</span>
                <span className={ui.expiryKpiLabel}>Total tracked</span>
              </div>
              <div className={ui.expiryKpiItem}>
                <span className={`${ui.expiryKpiVal} ${ui.expiryKpiValCritical}`}>{criticalItems.length}</span>
                <span className={ui.expiryKpiLabel}>Critical</span>
              </div>
              <div className={ui.expiryKpiItem}>
                <span className={`${ui.expiryKpiVal} ${ui.expiryKpiValWarn}`}>{upcomingItems.length}</span>
                <span className={ui.expiryKpiLabel}>Upcoming</span>
              </div>
            </div>
            <div className={ui.expiryHealthBar}>
              <p className={ui.expiryHealthLabel}>Stock health</p>
              <div className={ui.expiryHealthTrack}>
                <div
                  className={ui.expiryHealthFill}
                  style={{ width: `${items.length ? Math.round((stableItems.length / items.length) * 100) : 0}%` }}
                />
              </div>
              <span className={ui.expiryHealthPct}>
                {items.length ? Math.round((stableItems.length / items.length) * 100) : 0}% stable
              </span>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

interface AnomalyRow {
  id: string;
  time: string;
  code: string;
  location: string;
  delta: string;
  status: string;
  tone: 'bad' | 'warn' | 'ok';
}

export function ClerkReports() {
  const { t } = useI18n();
  const chartGradId = useId().replace(/:/g, '');
  const navigate = useNavigate();
  const { state } = usePortalData();
  const { user } = useAuth();
  const actor = useClerkActor(state, user);
  const [range, setRange] = useState('all');
  const [granularity, setGranularity] = useState('day');
  const [analyticsCategory, setAnalyticsCategory] = useState('all');
  const [analyticsSubcategory, setAnalyticsSubcategory] = useState('all');
  const [anomTone, setAnomTone] = useState('all');
  const [consumedQ, setConsumedQ] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [showProductList, setShowProductList] = useState(false);
  const [showExpiredItems, setShowExpiredItems] = useState(false);
  const [showConsumptionHistory, setShowConsumptionHistory] = useState(false);
  const [showTopItems, setShowTopItems] = useState(false);
  const [showMovementSection, setShowMovementSection] = useState(false);
  const [movementSearch, setMovementSearch] = useState('');
  const [movementSelectedProduct, setMovementSelectedProduct] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [customDateStart, setCustomDateStart] = useState('');
  const [customDateEnd, setCustomDateEnd] = useState('');
  const [purposeFilter, setPurposeFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');

  const items = useMemo(
    () => clerkVisibleStockItems(state, actor),
    [state.stockItems, state.users, actor?.id, actor?.location, actor?.department, actor?.team]
  );
  const bounds = useMemo(() => {
    // Use custom date range if provided
    if (customDateStart && customDateEnd) {
      return {
        start: new Date(customDateStart).getTime(),
        end: new Date(customDateEnd).getTime(),
      };
    }
    const b = getClerkRangeBounds(range);
    if (b) return b;
    // For 'all', find the earliest activity in the system
    const all: readonly (ClerkConsumption | StockItem)[] = [...state.consumptions, ...items];
    const first = all.reduce((acc, c) => {
      const t = new Date(c.createdAt || c.updatedAt || Date.now()).getTime();
      return (t > 0 && t < acc) ? t : acc;
    }, Date.now());
    return { start: first, end: Date.now() };
  }, [range, state.consumptions, items, customDateStart, customDateEnd]);
  const consumptionsMine = useMemo(
    () => state.consumptions.filter((entry) => entry.clerkId === actor?.id && isRealUsageConsumption(entry) && !isBillConsumption(entry)),
    [state.consumptions, actor?.id]
  );
  const itemById = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);
  const analyticsCategories = useMemo(
    () => [...new Set(items.map((i) => i.category).filter(Boolean))].sort(),
    [items]
  );
  const analyticsSubcategories = useMemo(() => {
    if (analyticsCategory === 'all') return [];
    const subs = items
      .filter((i) => i.category === analyticsCategory)
      .map((i) => String(i.subcategory || '').trim())
      .filter(Boolean);
    return [...new Set(subs)].sort();
  }, [items, analyticsCategory]);

  useEffect(() => {
    setAnalyticsSubcategory('all');
  }, [analyticsCategory]);

  const consumptionsScoped = useMemo(() => {
    return consumptionsMine.filter((c) => {
      if (!isoInRange(c.createdAt, bounds.start, bounds.end)) return false;
      const item = itemById[c.itemId];
      if (analyticsCategory !== 'all' && item?.category !== analyticsCategory) return false;
      if (analyticsSubcategory !== 'all') {
        const sub = String(item?.subcategory || '').trim();
        if (sub !== analyticsSubcategory) return false;
      }
      if (purposeFilter !== 'all' && c.purpose !== purposeFilter) return false;
      if (locationFilter !== 'all' && item?.location !== locationFilter) return false;
      return true;
    });
  }, [consumptionsMine, bounds, analyticsCategory, analyticsSubcategory, itemById, purposeFilter, locationFilter]);
  const itemsScoped = useMemo(() => {
    let list = analyticsCategory === 'all' ? items : items.filter((i) => i.category === analyticsCategory);
    if (analyticsSubcategory !== 'all') {
      list = list.filter((i) => String(i.subcategory || '').trim() === analyticsSubcategory);
    }
    return list;
  }, [items, analyticsCategory, analyticsSubcategory]);

  const usageByItem = usageRows(consumptionsScoped);
  const totalUsage = consumptionsScoped.reduce((sum, entry) => sum + Math.abs(Number(entry.quantity || 0)), 0);

  // ── Inventory movement (product search + period) ──────────────────────────
  const { events: movementEvents, summary: movementSummary, matchedItems: movementMatchedItems } = useMemo(
    () => buildInventoryMovement({
      consumptions: state.consumptions,
      requisitions: state.requisitions,
      stockItems: items,
      productSearch: movementSearch,
      startMs: bounds.start,
      endMs: bounds.end,
      clerkId: actor?.id,
    }),
    [state.consumptions, state.requisitions, items, movementSearch, bounds, actor?.id]
  );

  const movementDisplayEvents = movementSelectedProduct
    ? movementEvents.filter((e) => e.productName === movementSelectedProduct)
    : movementEvents;
  const movementProductNames = useMemo(
    () => [...new Set(movementEvents.map((e) => e.productName))].sort(),
    [movementEvents]
  );
  // Real time-series data from consumptions
  const trendSlots = useMemo(() => {
    const rangeKey = range === 'all' ? 'all' : range;
    const maxSlots = granularity === 'week' ? 12 : (range === '7' ? 7 : range === '90' ? 18 : range === 'all' ? 16 : 14);
    return chartSeriesFromConsumptions(consumptionsMine, rangeKey, maxSlots, itemsScoped);
  }, [consumptionsMine, range, granularity, itemsScoped]);

  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const trendSvgRef = useRef<SVGSVGElement | null>(null);

  // Real anomaly rows derived from actual data:
  // - Items with quantity at or below zero (stockout)
  // - Items expiring within 14 days
  // - Consumptions with unusually high qty (> 3x the item average in the period)
  const anomalyRows = useMemo(() => {
    const rows: AnomalyRow[] = [];

    // 1. Stockout / critically low items visible to this clerk
    items.forEach((item) => {
      const qty = Number(item.quantity || 0);
      const min = Number(item.minThreshold || 0);
      if (qty <= 0) {
        rows.push({
          id: `stockout_${item.id}`,
          time: new Date(item.updatedAt || item.createdAt).toLocaleString(),
          code: item.sku || item.id,
          location: item.location || 'Stock',
          delta: `${qty} ${item.unit || 'units'}`,
          status: 'Stockout',
          tone: 'bad',
        });
      } else if (min > 0 && qty <= min) {
        rows.push({
          id: `low_${item.id}`,
          time: new Date(item.updatedAt || item.createdAt).toLocaleString(),
          code: item.sku || item.id,
          location: item.location || 'Stock',
          delta: `${qty}/${min} ${item.unit || 'units'}`,
          status: 'Low Stock',
          tone: 'warn',
        });
      }
    });

    // 2. Items expiring within 14 days
    const fourteenDays = Date.now() + 14 * 86400000;
    items.forEach((item) => {
      if (!item.expiryDate) return;
      const exp = new Date(item.expiryDate).getTime();
      if (exp <= Date.now()) {
        rows.push({
          id: `expired_${item.id}`,
          time: new Date(item.expiryDate).toLocaleDateString(),
          code: item.sku || item.id,
          location: item.location || 'Stock',
          delta: item.expiryDate,
          status: 'Expired',
          tone: 'bad',
        });
      } else if (exp <= fourteenDays) {
        rows.push({
          id: `expiring_${item.id}`,
          time: new Date(item.expiryDate).toLocaleDateString(),
          code: item.sku || item.id,
          location: item.location || 'Stock',
          delta: `Exp ${item.expiryDate}`,
          status: 'Expiring Soon',
          tone: 'warn',
        });
      }
    });

    // 3. High-consumption anomalies: usage > 3× that item's average per consumption
    const itemAvgMap = new Map<string, number[]>();
    consumptionsMine.forEach((c) => {
      const vals = itemAvgMap.get(c.itemId) ?? [];
      vals.push(Number(c.quantity || 0));
      itemAvgMap.set(c.itemId, vals);
    });
    consumptionsMine.forEach((c) => {
      const vals = itemAvgMap.get(c.itemId) || [];
      if (vals.length < 2) return;
      const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
      const qty = Number(c.quantity || 0);
      if (qty > avg * 3 && qty > 0) {
        const item = items.find((i) => i.id === c.itemId);
        rows.push({
          id: `highuse_${c.id}`,
          time: new Date(c.createdAt).toLocaleString(),
          code: item?.sku || c.itemId,
          location: item?.location || 'Usage',
          delta: `+${qty} vs avg ${Math.round(avg)}`,
          status: 'High Usage',
          tone: 'warn',
        });
      }
    });

    // Sort: bad first, then warn, then ok; within each group by most recent
    const toneOrder: Record<AnomalyRow['tone'], number> = { bad: 0, warn: 1, ok: 2 };
    return rows
      .sort((a, b) => (toneOrder[a.tone] ?? 3) - (toneOrder[b.tone] ?? 3))
      .slice(0, 50); // cap for performance
  }, [items, consumptionsMine]);

  const filteredAnomalies = useMemo(() => anomalyRows.filter((row) => {
    if (anomTone !== 'all' && row.tone !== anomTone) return false;
    return true;
  }), [anomalyRows, anomTone]);
  const anomalyPager = usePagedList(filteredAnomalies, { resetKey: String(anomTone) });
  const qCons = consumedQ.trim().toLowerCase();
  const consumedListFull = useMemo(
    () => (qCons ? usageByItem.filter(([name]) => name.toLowerCase().includes(qCons)) : usageByItem),
    [qCons, usageByItem]
  );

  // Stock filtering logic
  const filteredStockItems = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return items.filter((item) => {
      const qty = Number(item.quantity || 0);
      const min = Number(item.minThreshold || 0);
      const max = Number(item.maxThreshold || 0);
      
      if (stockFilter === 'low') return qty <= min && qty > 0;
      if (stockFilter === 'overstock') return qty > max && max > 0;
      if (stockFilter === 'in_stock') return qty > min;
      if (q && !`${item.name} ${item.sku || ''}`.toLowerCase().includes(q)) return false;
      return true; // 'all'
    });
  }, [items, stockFilter, productSearch]);

  // Expired items (last 7 days)
  const expiredItems = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return items.filter((item) => {
      if (!item.expiryDate) return false;
      const expiryDate = new Date(item.expiryDate).getTime();
      return expiryDate >= sevenDaysAgo && expiryDate <= Date.now();
    });
  }, [items]);

  // Requisition stats for cards
  const myRequisitions = useMemo(() => {
    return state.requisitions.filter((r) => r.clerkId === actor?.id);
  }, [state.requisitions, actor?.id]);

  const requisitionStats = useMemo(() => {
    const inRange = myRequisitions.filter((r) => isoInRange(r.requestedAt, bounds.start, bounds.end));
    const approved = inRange.filter((r) => REQUISITION_AFTER_SUPERVISOR_APPROVAL.includes(r.status)).length;
    const rejected = inRange.filter((r) => r.status === 'rejected').length;
    const pending = inRange.filter((r) => r.status === 'submitted').length;
    return {
      total: inRange.length,
      approved,
      rejected,
      pending,
      approvalRate: inRange.length > 0 ? Math.round((approved / inRange.length) * 100) : 0,
    };
  }, [myRequisitions, bounds]);

  // Personal performance metrics
  const personalPerformance = useMemo(() => {
    const myConsumptions = state.consumptions.filter((c) => c.clerkId === actor?.id && isRealUsageConsumption(c));
    const totalConsumed = myConsumptions.reduce((sum, c) => sum + Math.abs(Number(c.quantity || 0)), 0);
    const uniqueItems = new Set(myConsumptions.map((c) => c.itemId)).size;
    const avgDailyConsumption = totalConsumed / Math.max(1, 30); // Assuming 30-day period

    // Calculate efficiency (consumptions that had clear purpose)
    const withPurpose = myConsumptions.filter((c) => c.purpose && c.purpose.trim() !== '').length;
    const purposeRate = myConsumptions.length > 0 ? Math.round((withPurpose / myConsumptions.length) * 100) : 0;

    return {
      totalConsumptions: myConsumptions.length,
      totalConsumed,
      uniqueItems,
      avgDailyConsumption: Math.round(avgDailyConsumption),
      purposeRate,
    };
  }, [state.consumptions, actor?.id]);

  // 20 most used items by month
  const monthlyUsageData = useMemo(() => {
    const monthMap = new Map();
    consumptionsMine.forEach((c) => {
      const date = new Date(c.createdAt);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      if (!monthMap.has(monthKey)) {
        monthMap.set(monthKey, new Map());
      }
      const itemMap = monthMap.get(monthKey);
      itemMap.set(c.itemId, (itemMap.get(c.itemId) || 0) + Math.abs(Number(c.quantity || 0)));
    });

    const months = [...monthMap.keys()].sort().reverse();
    const topItemsByMonth = months.map((month) => {
      const itemMap = monthMap.get(month);
      const sorted = [...itemMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
      return {
        month,
        items: sorted.map(([itemId, qty]) => ({
          itemId,
          name: itemById[itemId]?.name || 'Unknown',
          quantity: qty,
        })),
      };
    });

    return { months, topItemsByMonth };
  }, [consumptionsMine, itemById]);

  const filteredTopItems = useMemo(() => {
    if (selectedMonth === 'all') return monthlyUsageData.topItemsByMonth;
    return monthlyUsageData.topItemsByMonth.filter((m) => m.month === selectedMonth);
  }, [monthlyUsageData, selectedMonth]);

  // Stock prediction logic
  const stockPredictionData = useMemo(() => {
    const last30Days = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recentConsumptions = consumptionsMine.filter((c) => new Date(c.createdAt).getTime() >= last30Days);
    
    const consumptionByItem = new Map();
    recentConsumptions.forEach((c) => {
      consumptionByItem.set(c.itemId, (consumptionByItem.get(c.itemId) || 0) + Math.abs(Number(c.quantity || 0)));
    });

    const predictions = items.slice(0, 10).map((item) => {
      const avgDailyConsumption = (consumptionByItem.get(item.id) || 0) / 30;
      const currentStock = Number(item.quantity || 0);
      const daysUntilEmpty = avgDailyConsumption > 0 ? Math.floor(currentStock / avgDailyConsumption) : 999;
      
      return {
        itemId: item.id,
        name: item.name,
        currentStock,
        avgDailyConsumption,
        daysUntilEmpty,
        predictedEmptyDate: daysUntilEmpty < 999 ? new Date(Date.now() + daysUntilEmpty * 24 * 60 * 60 * 1000).toLocaleDateString() : 'N/A',
      };
    });

    return predictions;
  }, [consumptionsMine, items]);

  // Download functions
  function downloadProductList() {
    const hdr = buildExcelHeader({ title: 'Product / Inventory List', companyName: state.company?.name });
    const aoa = [
      ...hdr,
      ['Item ID', 'Name', 'Quantity in Stock', 'Unit', 'Min Threshold', 'Max Threshold', 'Expiry Date', 'Category', 'Location'],
      ...filteredStockItems.map((item) => [
        item.id,
        item.name,
        item.quantity,
        item.unit,
        item.minThreshold,
        item.maxThreshold,
        item.expiryDate || 'N/A',
        item.category,
        item.location,
      ]),
    ];
    downloadAoAAsXlsx(`product-list-${stockFilter}-${new Date().toISOString().slice(0, 10)}`, aoa, 'Product List');
  }

  function downloadExpiredItems() {
    const hdr = buildExcelHeader({ title: 'Expired / Near-Expiry Items', companyName: state.company?.name });
    const aoa = [
      ...hdr,
      ['Item ID', 'Name', 'Quantity in Stock', 'Unit', 'Expiry Date', 'Category', 'Location'],
      ...expiredItems.map((item) => [
        item.id,
        item.name,
        item.quantity,
        item.unit,
        item.expiryDate,
        item.category,
        item.location,
      ]),
    ];
    downloadAoAAsXlsx(`expired-items-${new Date().toISOString().slice(0, 10)}`, aoa, 'Expired Items');
  }

  function downloadConsumptionHistory() {
    const companyName = state.company?.name || 'Company';
    const generatedDate = new Date().toLocaleDateString();
    const periodText = range === 'custom' && customDateStart && customDateEnd
      ? `${customDateStart} to ${customDateEnd}`
      : `${range} days`;
    const clerkName = actor?.fullName || 'Unknown Clerk';

    const sorted = [...consumptionsScoped].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const aoa = [
      ['e-Cunga Clerk Consumption History Report'],
      [''],
      ['Company', companyName],
      ['Generated Date', generatedDate],
      ['Report Period', periodText],
      ['Clerk', clerkName],
      [''],
      ['Summary'],
      ['Total Consumption Records', sorted.length],
      ['Total Quantity Consumed', totalUsage],
      [''],
      ['Consumption Details'],
      ['Item ID', 'Name', 'Date Consumed', 'Quantity Consumed', 'Unit', 'Remained in Stock', 'Name of Clerk', 'Purpose'],
      ...sorted.map((c) => {
        const item = itemById[c.itemId];
        return [
          c.itemId,
          c.itemName,
          formatDate(c.createdAt),
          c.quantity,
          c.unit || item?.unit || 'N/A',
          item?.quantity || 'N/A',
          state.users.find((u) => u.id === c.clerkId)?.fullName || 'Unknown',
          c.purpose || 'N/A',
        ];
      }),
    ];
    downloadAoAAsXlsx(`consumption-history-${range}d-${new Date().toISOString().slice(0, 10)}`, aoa, 'Consumption History');
  }

  function downloadMovementReport() {
    const periodText = customDateStart && customDateEnd
      ? `${customDateStart} – ${customDateEnd}`
      : range === 'all' ? 'All time' : `Last ${range} days`;
    const productLabel = movementSelectedProduct || movementSearch || 'All products';
    const aoa = [
      ['e-Cunga Inventory Movement Report'],
      ['Period', periodText],
      ['Product filter', productLabel],
      ['Generated', new Date().toLocaleDateString()],
      [],
      ['── MOVEMENT EVENTS ──'],
      ['Date', 'Type', 'Subtype', 'Product', 'SKU', 'Category', 'Qty', 'Unit', 'Location', 'Purpose', 'Reference'],
      ...movementDisplayEvents.map((ev) => [
        new Date(ev.date).toLocaleString(),
        ev.type,
        ev.subtype,
        ev.productName,
        ev.productSku || '—',
        ev.category || '—',
        ev.quantity,
        ev.unit,
        ev.location || '—',
        ev.purpose || '—',
        ev.reference || '—',
      ]),
      [],
      ['── PER-PRODUCT SUMMARY ──'],
      ['Product', 'SKU', 'Category', 'Total IN', 'Total OUT', 'Net Movement', 'Unit', 'Events', 'Last Movement'],
      ...movementSummary.map((s) => [
        s.productName,
        s.productSku || '—',
        s.category || '—',
        s.totalIn,
        s.totalOut,
        s.netMovement,
        s.unit,
        s.eventCount,
        new Date(s.lastMovement).toLocaleDateString(),
      ]),
    ];
    downloadAoAAsXlsx(`inventory-movement-${new Date().toISOString().slice(0, 10)}`, aoa, 'Inventory Movement');
  }

  function downloadTopItems() {
    const companyName = state.company?.name || 'Company';
    const generatedDate = new Date().toLocaleDateString();
    const periodText = range === 'custom' && customDateStart && customDateEnd
      ? `${customDateStart} to ${customDateEnd}`
      : `${range} days`;
    const clerkName = actor?.fullName || 'Unknown Clerk';

    const aoa = [
      ['e-Cunga Clerk Top Items Report'],
      [''],
      ['Company', companyName],
      ['Generated Date', generatedDate],
      ['Report Period', periodText],
      ['Clerk', clerkName],
      [''],
      ['Top Consumed Items'],
      ['Month', 'Item ID', 'Name', 'Quantity Consumed'],
      ...filteredTopItems.flatMap((monthData) =>
        monthData.items.map((item) => [monthData.month, item.itemId, item.name, item.quantity])
      ),
    ];
    downloadAoAAsXlsx(`top-items-${new Date().toISOString().slice(0, 10)}`, aoa, 'Top Items');
  }

  function downloadAnalyticsPdf() {
    const companyName = state.company?.name || 'Company';
    const logoUrl     = state.company?.logoUrl || '';
    const periodText  = range === 'custom' && customDateStart && customDateEnd
      ? `${customDateStart} – ${customDateEnd}`
      : `${range} days`;
    const clerkName = actor?.fullName || 'Unknown Clerk';

    createPdf({
      title: 'Clerk Analytics Report',
      companyName,
      logoUrl,
      subtitle: `Consumption & requisition analytics for ${clerkName}`,
      period: periodText,
    }).then((pdf) => {
      // ── KPI Cards ────────────────────────────────────────────────────────
      pdf.kpiRow([
        { label: 'Total Consumptions', value: String(personalPerformance.totalConsumptions), bg: '#dbeafe', color: '#2563eb' },
        { label: 'Qty Consumed',        value: String(personalPerformance.totalConsumed),     bg: '#f3e8ee', color: '#692751' },
        { label: 'Unique Items',        value: String(personalPerformance.uniqueItems),        bg: '#dcfce7', color: '#16a34a' },
        { label: 'Purpose Doc Rate',    value: `${personalPerformance.purposeRate}%`,          bg: personalPerformance.purposeRate < 50 ? '#fee2e2' : '#dcfce7', color: personalPerformance.purposeRate < 50 ? '#dc2626' : '#16a34a' },
      ]);
      pdf.kpiRow([
        { label: 'Avg Daily Usage',   value: String(personalPerformance.avgDailyConsumption), bg: '#f3e8ee', color: '#692751' },
        { label: 'Reqs Total',        value: String(requisitionStats.total),                   bg: '#dbeafe', color: '#2563eb' },
        { label: 'Approval Rate',     value: `${requisitionStats.approvalRate}%`,              bg: requisitionStats.approvalRate >= 70 ? '#dcfce7' : '#fef3c7', color: requisitionStats.approvalRate >= 70 ? '#16a34a' : '#d97706' },
        { label: 'Items in Scope',    value: String(itemsScoped.length),                       bg: '#f3e8ee', color: '#692751' },
      ]);

      // ── Requisition Summary ─────────────────────────────────────────────
      pdf.section('Requisition Summary', { count: requisitionStats.total });
      pdf.table(
        ['Status', 'Count', 'Rate'],
        [
          ['Total',         String(requisitionStats.total),    '100%'],
          ['Approved',      String(requisitionStats.approved), requisitionStats.total ? `${Math.round(requisitionStats.approved/requisitionStats.total*100)}%` : '—'],
          ['Rejected',      String(requisitionStats.rejected), requisitionStats.total ? `${Math.round(requisitionStats.rejected/requisitionStats.total*100)}%` : '—'],
          ['Pending',       String(requisitionStats.pending),  requisitionStats.total ? `${Math.round(requisitionStats.pending/requisitionStats.total*100)}%` : '—'],
        ],
        { colWidths: [90, 36, 56] }
      );

      // ── Top Consumed Items ──────────────────────────────────────────────
      if (usageByItem.length) {
        pdf.section('Top Consumed Items', { count: usageByItem.length });
        pdf.table(
          ['Item', 'Qty Used'],
          usageByItem.slice(0, 15).map(([name, qty]) => [name, String(qty)]),
          { colWidths: [148, 34] }
        );
      }

      // ── Category Distribution ───────────────────────────────────────────
      if (categoryPieSlices.length) {
        pdf.section('Category Distribution');
        pdf.table(
          ['Category', 'Qty', 'Share'],
          categoryPieSlices.map((c) => [c.name, String(c.value), `${c.pct}%`]),
          { colWidths: [100, 42, 40] }
        );
      }

      // ── Stock Alerts ────────────────────────────────────────────────────
      if (anomalyRows.length) {
        if (anomalyRows.filter((r) => r.tone === 'bad').length > 0) {
          pdf.callout(`${anomalyRows.filter((r) => r.tone === 'bad').length} critical stock alert(s) require immediate attention.`, 'danger');
        }
        pdf.section('Stock Alerts & Anomalies', { count: anomalyRows.length });
        pdf.table(
          ['Severity', 'Code', 'Status', 'Delta', 'Location'],
          anomalyRows.slice(0, 20).map((r) => [r.tone.toUpperCase(), r.code, r.status, String(r.delta), r.location]),
          { colWidths: [22, 35, 35, 25, 65] }
        );
      }

      // ── Expired Items ───────────────────────────────────────────────────
      if (expiredItems.length) {
        pdf.callout(`${expiredItems.length} item(s) are expired or near expiry — review and action required.`, 'warn');
        pdf.section('Expired / Near-Expiry Items', { count: expiredItems.length });
        pdf.table(
          ['Item', 'SKU', 'Expiry Date', 'Qty', 'Unit'],
          expiredItems.slice(0, 15).map((item) => [
            item.name, item.sku || '—', String(item.expiryDate || '—'), String(item.quantity), item.unit || '',
          ]),
          { colWidths: [65, 28, 32, 18, 18] }
        );
      }

      // ── Recent Consumption History ──────────────────────────────────────
      pdf.section('Recent Consumption History (last 20)');
      const sortedC = [...consumptionsScoped]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 20);
      pdf.table(
        ['Date', 'Item', 'Qty', 'Unit', 'Purpose'],
        sortedC.map((c) => {
          const item = itemById[c.itemId];
          return [
            formatDate(c.createdAt),
            c.itemName || item?.name || '—',
            String(c.quantity),
            item?.unit || '',
            String(c.purpose || '').slice(0, 40),
          ];
        }),
        { colWidths: [28, 58, 14, 16, 66] }
      );

      pdf.save(`clerk-analytics-report-${new Date().toISOString().slice(0, 10)}`);
    });
  }

  const itemPieSlices = useMemo(() => {
    const rows = consumedListFull.slice(0, 5);
    const denom = totalUsage || rows.reduce((s, [, q]) => s + Number(q || 0), 0) || 1;
    return rows.map(([name, value], i) => ({
      name,
      value: Number(value) || 0,
      pct: Math.round(((Number(value) || 0) / denom) * 100),
      color: ANALYTICS_SLICE_COLORS[i % ANALYTICS_SLICE_COLORS.length],
    }));
  }, [consumedListFull, totalUsage]);

  const categoryPieSlices = useMemo(() => {
    const m = new Map();
    for (const c of consumptionsScoped) {
      const cat = itemById[c.itemId]?.category || 'Other';
      m.set(cat, (m.get(cat) || 0) + Number(c.quantity || 0));
    }
    const arr = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (!arr.length) return [];
    const tot = arr.reduce((s, [, v]) => s + v, 0) || 1;
    return arr.map(([name, value], i) => ({
      name,
      value,
      pct: Math.round((value / tot) * 100),
      color: ANALYTICS_SLICE_COLORS[i % ANALYTICS_SLICE_COLORS.length],
    }));
  }, [consumptionsScoped, itemById]);

  let anBad = 0;
  let anWarn = 0;
  let anOk = 0;
  for (const r of filteredAnomalies) {
    if (r.tone === 'bad') anBad += 1;
    else if (r.tone === 'ok') anOk += 1;
    else anWarn += 1;
  }
  const anTotal = anBad + anWarn + anOk || 1;
  const anomalySlices = [
    { name: 'Critical', value: anBad, pct: Math.round((anBad / anTotal) * 100), color: '#dc2626' },
    { name: 'Review', value: anWarn, pct: Math.round((anWarn / anTotal) * 100), color: '#ca8a04' },
    { name: 'Resolved', value: anOk, pct: Math.round((anOk / anTotal) * 100), color: '#16a34a' },
  ];

  const topShareSlices = useMemo(() => {
    const first = usageByItem[0];
    if (!first || !totalUsage) return [];
    const top = Number(first[1]) || 0;
    const rest = Math.max(0, totalUsage - top);
    return [
      {
        name: first[0],
        value: top,
        pct: Math.round((top / totalUsage) * 100),
        color: ANALYTICS_SLICE_COLORS[0],
      },
      {
        name: 'Other',
        value: rest,
        pct: Math.round((rest / totalUsage) * 100),
        color: 'rgb(148 163 184 / 0.95)',
      },
    ];
  }, [usageByItem, totalUsage]);

  const topItem = usageByItem[0]?.[0] || itemsScoped[0]?.name || '—';
  const totalWaste = `${Math.max(0, Math.min(12.5, (itemsScoped.filter((item) => item.expiryDate).length / Math.max(itemsScoped.length, 1)) * 14)).toFixed(1)}%`;
  const turnRate = `${Math.max(0, Math.min(24, totalUsage / Math.max(itemsScoped.length, 1))).toFixed(1)}x`;

  // Real chart geometry from trendSlots
  const TREND_VB_W = 500;
  const TREND_VB_H = 200;
  const TREND_PAD_L = 44;
  const TREND_PAD_R = 12;
  const TREND_PAD_T = 18;
  const TREND_PAD_B = 32;
  const TREND_PLOT_W = TREND_VB_W - TREND_PAD_L - TREND_PAD_R;
  const TREND_PLOT_H = TREND_VB_H - TREND_PAD_T - TREND_PAD_B;

  const trendMaxVal = useMemo(() => {
    const maxUsage = Math.max(...trendSlots.map((s) => s.usage + s.billed), 0);
    return maxUsage > 0 ? maxUsage : 1;
  }, [trendSlots]);

  const trendYTicks = useMemo(() => {
    const raw = trendMaxVal;
    const magnitude = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const step = raw <= magnitude * 2 ? magnitude / 2 : raw <= magnitude * 5 ? magnitude : magnitude * 2;
    const niceMax = Math.ceil(raw / step) * step || step;
    const ticks = [];
    for (let v = 0; v <= niceMax + step / 2; v += step) {
      ticks.push(v);
    }
    return { ticks, niceMax: niceMax || step };
  }, [trendMaxVal]);

  const trendTxPoints = useMemo(() => {
    const n = trendSlots.length;
    if (n === 0) return [];
    if (n === 1) return [TREND_PAD_L + TREND_PLOT_W / 2];
    return trendSlots.map((_, i) => TREND_PAD_L + (i / (n - 1)) * TREND_PLOT_W);
  }, [trendSlots]);

  const trendTyPoints = useMemo(() => {
    const { niceMax } = trendYTicks;
    return trendSlots.map((s) => {
      const v = s.usage + s.billed;
      return TREND_PAD_T + TREND_PLOT_H - (v / niceMax) * TREND_PLOT_H;
    });
  }, [trendSlots, trendYTicks]);

  const trendLineD = useMemo(() => {
    if (trendTxPoints.length === 0) return '';
    return trendTxPoints.map((x, i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${trendTyPoints[i].toFixed(2)}`).join(' ');
  }, [trendTxPoints, trendTyPoints]);

  const trendAreaD = useMemo(() => {
    if (!trendLineD || trendTxPoints.length === 0) return '';
    const baseY = TREND_PAD_T + TREND_PLOT_H;
    return `${trendLineD} L ${trendTxPoints[trendTxPoints.length - 1].toFixed(2)} ${baseY} L ${trendTxPoints[0].toFixed(2)} ${baseY} Z`;
  }, [trendLineD, trendTxPoints]);

  // Label every Nth slot to avoid crowding
  const trendLabelStep = useMemo(() => {
    const n = trendSlots.length;
    if (n <= 7) return 1;
    if (n <= 14) return 2;
    if (n <= 20) return 3;
    return Math.ceil(n / 6);
  }, [trendSlots]);

  function downloadAnalyticsExcel() {
    const catLabel = analyticsCategory === 'all' ? t('app.clerk.analyticsAllCategories') : analyticsCategory;
    const subLabel =
      analyticsSubcategory === 'all' ? t('app.clerk.analyticsSubcategoryAll') : analyticsSubcategory;
    const periodFrom = formatDate(new Date(bounds.start).toISOString());
    const periodTo = formatDate(new Date(bounds.end).toISOString());
    const sorted = [...consumptionsScoped].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const aoa = [
      [t('app.clerk.analyticsTitle')],
      [''],
      [t('app.clerk.analyticsExportRange'), `${range} ${t('app.clerk.analyticsExportDaysSuffix')}`],
      [t('app.clerk.analyticsExportGranularity'), granularity],
      [t('app.clerk.analyticsFilterCategoryAria'), catLabel],
      [t('app.clerk.analyticsSubcategoryLabel'), subLabel],
      [t('app.clerk.analyticsExportPeriod'), `${periodFrom} – ${periodTo}`],
      [''],
      [t('app.clerk.analyticsExportSummaryUnits'), totalUsage],
      [''],
      [t('app.clerk.analyticsExportByItem')],
      [t('app.clerk.billingColItem'), t('app.clerk.analyticsExportQty')],
      ...usageByItem.map(([name, qty]) => [name, qty]),
      [''],
      [t('app.clerk.analyticsExportDetail')],
      [
        t('app.clerk.analyticsExportColDate'),
        t('app.clerk.billingColItem'),
        t('app.clerk.analyticsFilterCategoryAria'),
        t('app.clerk.analyticsSubcategoryLabel'),
        t('app.clerk.analyticsExportQty'),
        t('app.clerk.requisitionColUnit'),
        t('app.clerk.analyticsExportPurpose'),
      ],
      ...sorted.map((c) => {
        const it = itemById[c.itemId];
        return [
          formatDate(c.createdAt),
          c.itemName || '—',
          it?.category || '—',
          String(it?.subcategory || '').trim() || '—',
          c.quantity,
          c.unit || it?.unit || '—',
          String(c.purpose || '').slice(0, 500),
        ];
      }),
    ];
    downloadAoAAsXlsx(`usage-analytics-${range}d-${new Date().toISOString().slice(0, 10)}`, aoa, 'Analytics');
  }

  return (
    <div className={ui.analyticsBoard}>
      <div className={ui.analyticsHeader}>
        <div>
          <h1 className={ui.analyticsTitle}>Reports</h1>
          <div className={ui.analyticsKpiStrip} role="group" aria-label="Usage summary">
            <span className={ui.analyticsKpiChip}>
              <strong>{totalUsage.toLocaleString()}</strong>
              <span className={ui.analyticsKpiChipLabel}>units</span>
            </span>
            <span className={ui.analyticsKpiChip}>
              <strong>{itemsScoped.length}</strong>
              <span className={ui.analyticsKpiChipLabel}>SKUs</span>
            </span>
            <span className={ui.analyticsKpiChip}>
              <strong>{consumptionsScoped.length}</strong>
              <span className={ui.analyticsKpiChipLabel}>events</span>
            </span>
            <span className={ui.analyticsKpiChip}>
              <strong>{totalWaste}</strong>
              <span className={ui.analyticsKpiChipLabel}>waste</span>
            </span>
            <span className={ui.analyticsKpiChip}>
              <strong>{turnRate}</strong>
              <span className={ui.analyticsKpiChipLabel}>turn</span>
            </span>
        </div>
        </div>
        <div className={ui.analyticsTimeToolbar} role="group" aria-label={t('app.clerk.analyticsTimeRangeAria')}>
            <button
              type="button"
              className={granularity === 'day' ? `${ui.analyticsRangeBtn} ${ui.analyticsRangeBtnActive}` : ui.analyticsRangeBtn}
              onClick={() => setGranularity('day')}
            >
            {t('app.clerk.analyticsGranularityDay')}
            </button>
            <button
              type="button"
              className={granularity === 'week' ? `${ui.analyticsRangeBtn} ${ui.analyticsRangeBtnActive}` : ui.analyticsRangeBtn}
              onClick={() => setGranularity('week')}
            >
            {t('app.clerk.analyticsGranularityWeek')}
            </button>
          <button
            type="button"
            className={range === '7' ? `${ui.analyticsRangeBtn} ${ui.analyticsRangeBtnActive}` : ui.analyticsRangeBtn}
            onClick={() => setRange('7')}
          >
            {t('app.clerk.analyticsRange7')}
          </button>
          <button
            type="button"
            className={range === '30' ? `${ui.analyticsRangeBtn} ${ui.analyticsRangeBtnActive}` : ui.analyticsRangeBtn}
            onClick={() => setRange('30')}
          >
            {t('app.clerk.analyticsRange30')}
          </button>
          <button
            type="button"
            className={range === '90' ? `${ui.analyticsRangeBtn} ${ui.analyticsRangeBtnActive}` : ui.analyticsRangeBtn}
            onClick={() => setRange('90')}
          >
            {t('app.clerk.analyticsRange90')}
          </button>
          <button
            type="button"
            className={range === 'all' ? `${ui.analyticsRangeBtn} ${ui.analyticsRangeBtnActive}` : ui.analyticsRangeBtn}
            onClick={() => setRange('all')}
          >
            {t('app.clerk.analyticsRangeAll')}
          </button>
          <button
            type="button"
            className={range === 'custom' ? `${ui.analyticsRangeBtn} ${ui.analyticsRangeBtnActive}` : ui.analyticsRangeBtn}
            onClick={() => setRange('custom')}
          >
            Custom
          </button>
        </div>
        {range === 'custom' && (
          <div className={ui.reportCustomDateRow}>
            <label className={ui.reportCustomDateLabel}>
              From
              <input
                type="date"
                className={ui.reportCustomDateInput}
                value={customDateStart}
                onChange={(e) => setCustomDateStart(e.target.value)}
              />
            </label>
            <span className={ui.reportCustomDateSep}>–</span>
            <label className={ui.reportCustomDateLabel}>
              To
              <input
                type="date"
                className={ui.reportCustomDateInput}
                value={customDateEnd}
                onChange={(e) => setCustomDateEnd(e.target.value)}
              />
            </label>
            <span className={`${ui.reportCustomDateHint} ${customDateStart && customDateEnd ? ui.reportCustomDateHintActive : ''}`}>
              {customDateStart && customDateEnd ? 'Custom range active' : 'Select start and end date'}
            </span>
          </div>
        )}
      </div>

      <div className={ui.analyticsFilterToolbar} role="search">
        <InventoryFilterSelect
          value={analyticsCategory}
          onChange={setAnalyticsCategory}
          options={[
            { value: 'all', label: t('app.clerk.analyticsAllCategories') },
            ...analyticsCategories.map((c) => ({ value: c, label: c })),
          ]}
        />
        {analyticsSubcategories.length ? (
          <InventoryFilterSelect
            value={analyticsSubcategory}
            onChange={setAnalyticsSubcategory}
            options={[
              { value: 'all', label: t('app.clerk.analyticsSubcategoryAll') },
              ...analyticsSubcategories.map((s) => ({ value: s, label: s })),
            ]}
          />
        ) : null}
        <InventoryFilterSelect
          value={anomTone}
          onChange={setAnomTone}
          options={[
            { value: 'all', label: t('app.clerk.analyticsSeverityAll') },
            { value: 'bad', label: t('app.clerk.analyticsSeverityCritical') },
            { value: 'warn', label: t('app.clerk.analyticsSeverityWarning') },
            { value: 'ok', label: t('app.clerk.analyticsSeverityResolved') },
          ]}
        />
        <InventoryFilterSelect
          value={purposeFilter}
          onChange={setPurposeFilter}
          options={[
            { value: 'all', label: 'All Purposes' },
            { value: 'patient_care', label: 'Patient Care' },
            { value: 'maintenance', label: 'Maintenance' },
            { value: 'emergency', label: 'Emergency' },
            { value: 'routine', label: 'Routine' },
            { value: 'other', label: 'Other' },
          ]}
        />
        <InventoryFilterSelect
          value={locationFilter}
          onChange={setLocationFilter}
          options={[
            { value: 'all', label: 'All Locations' },
            ...[...new Set(items.map((i) => i.location).filter(Boolean))].sort().map((l) => ({ value: l, label: l })),
          ]}
        />
          <input
            className={ui.portalFilterSearch}
          placeholder={t('app.clerk.analyticsConsumedPlaceholder')}
            value={consumedQ}
            onChange={(e) => setConsumedQ(e.target.value)}
          aria-label={t('app.clerk.analyticsFilterConsumedAria')}
        />
        <ClearFiltersIconButton
          title={t('app.clerk.analyticsClearFilters')}
          onClick={() => {
            setAnomTone('all');
            setConsumedQ('');
            setAnalyticsCategory('all');
            setAnalyticsSubcategory('all');
            setPurposeFilter('all');
            setLocationFilter('all');
          }}
        />
        <button type="button" className={ui.analyticsDownloadBtn} onClick={downloadAnalyticsExcel}>
          {t('app.clerk.analyticsDownloadExcel')}
        </button>
      </div>

      {/* Requisition Stats Cards */}
      <div className={ui.analyticsMiddleGrid}>
        <article className={ui.analyticsMetricCard}>
          <p className={ui.analyticsMetricLabel}>Requisitions</p>
          <div className={ui.analyticsMetricDonutRow}>
            <div
              className={`${ui.analyticsDonut} ${ui.analyticsDonutXs}`}
              style={{
                background: `conic-gradient(rgb(34 197 94 / 0.9) 0% ${requisitionStats.approved / Math.max(requisitionStats.total, 1) * 100}%, rgb(220 38 38 / 0.9) ${requisitionStats.approved / Math.max(requisitionStats.total, 1) * 100}% ${ (requisitionStats.approved + requisitionStats.rejected) / Math.max(requisitionStats.total, 1) * 100}%, rgb(234 179 8 / 0.9) ${(requisitionStats.approved + requisitionStats.rejected) / Math.max(requisitionStats.total, 1) * 100}% 100%)`,
              }}
              role="presentation"
            />
            <div className={ui.analyticsDonutLabel}>
              <strong className={ui.analyticsDonutHoleSm}>{requisitionStats.total}</strong>
            </div>
            <div className={ui.analyticsMetricAside}>
              <strong className={ui.analyticsMetricValue}>{requisitionStats.total}</strong>
              <span className={ui.analyticsMetricMeta}>total requisitions</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', fontSize: '0.75rem' }}>
            <span style={{ color: 'rgb(34 197 94)' }}>{requisitionStats.approved} approved</span>
            <span style={{ color: 'rgb(220 38 38)' }}>{requisitionStats.rejected} rejected</span>
            <span style={{ color: 'rgb(234 179 8)' }}>{requisitionStats.pending} pending</span>
          </div>
        </article>
      </div>

      {/* Product List Download Section */}
      <section className={ui.analyticsLogCard}>
        <div className={ui.analyticsSectionHead}>
          <h2 className={ui.analyticsSectionTitle}>Product List Download</h2>
          <button type="button" className={ui.analyticsLinkBtn} onClick={() => setShowProductList(!showProductList)}>
            {showProductList ? 'Hide' : 'Show'}
          </button>
        </div>
        {showProductList && (
          <div style={{ marginTop: '1rem' }}>
            <div className={ui.analyticsFilterToolbar}>
              <InventoryFilterSelect
                value={stockFilter}
                onChange={setStockFilter}
                options={[
                  { value: 'all', label: 'All Items' },
                  { value: 'low', label: 'Low Stock' },
                  { value: 'overstock', label: 'Overstock' },
                  { value: 'in_stock', label: 'In Stock' },
                ]}
              />
              <input
                className={ui.portalFilterSearch}
                placeholder="Search products..."
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
              />
              <button type="button" className={ui.analyticsDownloadBtn} onClick={downloadProductList}>
                Download Product List
              </button>
            </div>
            <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--ec-muted)' }}>
              {filteredStockItems.length} items match filter
            </p>
            <div style={{ marginTop: '1rem', maxHeight: '300px', overflowY: 'auto', border: '1px solid var(--ec-border)', borderRadius: '0.375rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead style={{ position: 'sticky', top: 0, background: 'var(--ec-bg)' }}>
                  <tr>
                    <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Item ID</th>
                    <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Name</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Quantity</th>
                    <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Unit</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Min</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Max</th>
                    <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Expiry Date</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStockItems.slice(0, 50).map((item) => (
                    <tr key={item.id} style={{ borderBottom: '1px solid var(--ec-border)' }}>
                      <td style={{ padding: '0.5rem' }}>{item.id}</td>
                      <td style={{ padding: '0.5rem' }}>{item.name}</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right' }}>{item.quantity}</td>
                      <td style={{ padding: '0.5rem' }}>{item.unit}</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right' }}>{item.minThreshold}</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right' }}>{item.maxThreshold}</td>
                      <td style={{ padding: '0.5rem' }}>{item.expiryDate || 'N/A'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredStockItems.length > 50 && (
                <p style={{ padding: '0.5rem', fontSize: '0.75rem', color: 'var(--ec-muted)', textAlign: 'center' }}>
                  Showing first 50 of {filteredStockItems.length} items
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Expired Items Section */}
      <section className={ui.analyticsLogCard}>
        <div className={ui.analyticsSectionHead}>
          <h2 className={ui.analyticsSectionTitle}>Expired Items (Last 7 Days)</h2>
          <button type="button" className={ui.analyticsLinkBtn} onClick={() => setShowExpiredItems(!showExpiredItems)}>
            {showExpiredItems ? 'Hide' : 'Show'}
          </button>
        </div>
        {showExpiredItems && (
          <div style={{ marginTop: '1rem' }}>
            <button type="button" className={ui.analyticsDownloadBtn} onClick={downloadExpiredItems}>
              Download Expired Items
            </button>
            <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--ec-muted)' }}>
              {expiredItems.length} items expired in the last 7 days
            </p>
            {expiredItems.length > 0 && (
              <div style={{ marginTop: '1rem', maxHeight: '300px', overflowY: 'auto', border: '1px solid var(--ec-border)', borderRadius: '0.375rem' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                  <thead style={{ position: 'sticky', top: 0, background: 'var(--ec-bg)' }}>
                    <tr>
                      <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Item ID</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Name</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Quantity</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Expiry Date</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Category</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expiredItems.map((item) => (
                      <tr key={item.id} style={{ borderBottom: '1px solid var(--ec-border)', backgroundColor: 'rgba(220, 38, 38, 0.05)' }}>
                        <td style={{ padding: '0.5rem' }}>{item.id}</td>
                        <td style={{ padding: '0.5rem' }}>{item.name}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'right' }}>{item.quantity}</td>
                        <td style={{ padding: '0.5rem', color: 'rgb(220 38 38)' }}>{item.expiryDate}</td>
                        <td style={{ padding: '0.5rem' }}>{item.category}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Inventory Movement Section */}
      <section className={ui.analyticsLogCard}>
        <div className={ui.analyticsSectionHead}>
          <h2 className={ui.analyticsSectionTitle}>Inventory Movement</h2>
          <button type="button" className={ui.analyticsLinkBtn} onClick={() => setShowMovementSection(!showMovementSection)}>
            {showMovementSection ? 'Hide' : 'Show'}
          </button>
        </div>
        {showMovementSection && (
          <div style={{ marginTop: '1rem' }}>
            {/* Search + product picker + export */}
            <div className={ui.analyticsFilterToolbar} style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <input
                className={ui.portalFilterSearch}
                placeholder="Search by product name or SKU…"
                value={movementSearch}
                onChange={(e) => { setMovementSearch(e.target.value); setMovementSelectedProduct(''); }}
                style={{ minWidth: '200px' }}
              />
              {movementProductNames.length > 0 && (
                <select
                  className={ui.portalFilterSelect}
                  value={movementSelectedProduct}
                  onChange={(e) => setMovementSelectedProduct(e.target.value)}
                >
                  <option value="">All matching products ({movementProductNames.length})</option>
                  {movementProductNames.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              )}
              <button type="button" className={ui.analyticsDownloadBtn} onClick={downloadMovementReport}>
                Export Excel
              </button>
            </div>

            {/* Product summary chips removed — use the dropdown or search above to filter by product */}

            <p style={{ fontSize: '0.8rem', color: 'var(--ec-muted)', margin: '0.25rem 0 0.75rem' }}>
              {movementDisplayEvents.length} movement events
              {movementSelectedProduct ? ` for "${movementSelectedProduct}"` : movementSearch ? ` matching "${movementSearch}"` : ''}
              {' '}in period
            </p>

            {/* Movement events table */}
            {movementDisplayEvents.length > 0 ? (
              <div style={{ maxHeight: '400px', overflowY: 'auto', border: '1px solid var(--ec-border)', borderRadius: '0.375rem' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                  <thead style={{ position: 'sticky', top: 0, background: 'var(--ec-bg)', zIndex: 1 }}>
                    <tr>
                      {['Date', 'Type', 'Product', 'SKU', 'Movement', 'Location', 'Purpose / Ref'].map((h) => (
                        <th key={h} style={{ padding: '0.45rem 0.65rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)', whiteSpace: 'nowrap', fontWeight: 700, fontSize: '0.75rem' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {movementDisplayEvents.slice(0, 100).map((ev) => (
                      <tr key={ev.id} style={{ borderBottom: '1px solid var(--ec-border)' }}>
                        <td style={{ padding: '0.4rem 0.65rem', whiteSpace: 'nowrap', fontSize: '0.78rem', color: 'var(--ec-muted)' }}>
                          {new Date(ev.date).toLocaleDateString()}<br />
                          <span style={{ fontSize: '0.7rem' }}>{new Date(ev.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </td>
                        <td style={{ padding: '0.4rem 0.65rem' }}>
                          <span style={{
                            display: 'inline-block', padding: '0.15rem 0.4rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700,
                            background: ev.type === 'IN' ? 'rgba(22,163,74,0.1)' : 'rgba(220,38,38,0.1)',
                            color: ev.type === 'IN' ? '#16a34a' : '#dc2626',
                          }}>
                            {ev.type}
                          </span>
                          <span style={{ fontSize: '0.7rem', color: 'var(--ec-muted)', marginLeft: '0.3rem' }}>{ev.subtype}</span>
                        </td>
                        <td style={{ padding: '0.4rem 0.65rem', fontWeight: 600, maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={ev.productName}>
                          {ev.productName}
                        </td>
                        <td style={{ padding: '0.4rem 0.65rem', fontSize: '0.75rem', color: 'var(--ec-muted)' }}>{ev.productSku || '—'}</td>
                        <td style={{ padding: '0.4rem 0.65rem', fontWeight: 700, color: ev.type === 'IN' ? '#16a34a' : '#dc2626', whiteSpace: 'nowrap' }}>
                          {formatMovementQty(ev.type, ev.quantity, ev.unit)}
                        </td>
                        <td style={{ padding: '0.4rem 0.65rem', fontSize: '0.75rem' }}>{ev.location || '—'}</td>
                        <td style={{ padding: '0.4rem 0.65rem', fontSize: '0.75rem', color: 'var(--ec-muted)', maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={ev.purpose}>
                          {ev.purpose || ev.reference || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {movementDisplayEvents.length > 100 && (
                  <p style={{ padding: '0.5rem', textAlign: 'center', fontSize: '0.75rem', color: 'var(--ec-muted)' }}>
                    Showing first 100 of {movementDisplayEvents.length} events — export Excel for full data
                  </p>
                )}
              </div>
            ) : (
              <p style={{ fontSize: '0.85rem', color: 'var(--ec-muted)', fontStyle: 'italic' }}>
                {movementSearch || movementSelectedProduct ? 'No movement found for this product in the selected period.' : 'No movement data in the selected period.'}
              </p>
            )}

            {/* Per-product net movement summary table */}
            {movementSummary.length > 1 && !movementSelectedProduct && (
              <div style={{ marginTop: '1.25rem' }}>
                <h3 style={{ margin: '0 0 0.5rem', fontSize: '0.85rem', fontWeight: 700 }}>Net movement by product</h3>
                <div style={{ maxHeight: '260px', overflowY: 'auto', border: '1px solid var(--ec-border)', borderRadius: '0.375rem' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                    <thead style={{ position: 'sticky', top: 0, background: 'var(--ec-bg)' }}>
                      <tr>
                        {['Product', 'Category', 'Total IN', 'Total OUT', 'Net', 'Unit', 'Current Stock'].map((h) => (
                          <th key={h} style={{ padding: '0.4rem 0.6rem', textAlign: h === 'Product' || h === 'Category' ? 'left' : 'right', borderBottom: '1px solid var(--ec-border)', fontWeight: 700, fontSize: '0.72rem' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {movementSummary.map((s) => {
                        const currentItem = movementMatchedItems.find((i) => i.name === s.productName || i.sku === s.productSku);
                        const net = s.netMovement;
                        return (
                          <tr key={s.productName} style={{ borderBottom: '1px solid var(--ec-border)' }}>
                            <td style={{ padding: '0.4rem 0.6rem', fontWeight: 600, maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.productName}>{s.productName}</td>
                            <td style={{ padding: '0.4rem 0.6rem', color: 'var(--ec-muted)', fontSize: '0.75rem' }}>{s.category || '—'}</td>
                            <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: '#16a34a', fontWeight: 600 }}>{s.totalIn}</td>
                            <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: '#dc2626', fontWeight: 600 }}>{s.totalOut}</td>
                            <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', fontWeight: 700, color: net >= 0 ? '#16a34a' : '#dc2626' }}>{net >= 0 ? `+${net}` : net}</td>
                            <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', color: 'var(--ec-muted)', fontSize: '0.75rem' }}>{s.unit}</td>
                            <td style={{ padding: '0.4rem 0.6rem', textAlign: 'right', fontWeight: 600 }}>{currentItem?.quantity ?? '—'}</td>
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

      {/* Consumption History Section */}
      <section className={ui.analyticsLogCard}>
        <div className={ui.analyticsSectionHead}>
          <h2 className={ui.analyticsSectionTitle}>Consumption History</h2>
          <button type="button" className={ui.analyticsLinkBtn} onClick={() => setShowConsumptionHistory(!showConsumptionHistory)}>
            {showConsumptionHistory ? 'Hide' : 'Show'}
          </button>
        </div>
        {showConsumptionHistory && (
          <div style={{ marginTop: '1rem' }}>
            <div className={ui.analyticsFilterToolbar}>
              <button type="button" className={ui.analyticsDownloadBtn} onClick={downloadConsumptionHistory}>
                Download Consumption History
              </button>
            </div>
            <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--ec-muted)' }}>
              {consumptionsScoped.length} consumption records in selected range
            </p>
            {consumptionsScoped.length > 0 && (
              <div style={{ marginTop: '1rem', maxHeight: '300px', overflowY: 'auto', border: '1px solid var(--ec-border)', borderRadius: '0.375rem' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                  <thead style={{ position: 'sticky', top: 0, background: 'var(--ec-bg)' }}>
                    <tr>
                      <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Item ID</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Name</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Date Consumed</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Quantity</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Unit</th>
                      <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Remained</th>
                      <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Clerk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {consumptionsScoped.slice(0, 50).map((c) => {
                      const item = itemById[c.itemId];
                      return (
                        <tr key={c.id} style={{ borderBottom: '1px solid var(--ec-border)' }}>
                          <td style={{ padding: '0.5rem' }}>{c.itemId}</td>
                          <td style={{ padding: '0.5rem' }}>{c.itemName}</td>
                          <td style={{ padding: '0.5rem' }}>{formatDate(c.createdAt)}</td>
                          <td style={{ padding: '0.5rem', textAlign: 'right' }}>{c.quantity}</td>
                          <td style={{ padding: '0.5rem' }}>{c.unit || item?.unit || 'N/A'}</td>
                          <td style={{ padding: '0.5rem', textAlign: 'right' }}>{item?.quantity || 'N/A'}</td>
                          <td style={{ padding: '0.5rem' }}>{state.users.find((u) => u.id === c.clerkId)?.fullName || 'Unknown'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {consumptionsScoped.length > 50 && (
                  <p style={{ padding: '0.5rem', fontSize: '0.75rem', color: 'var(--ec-muted)', textAlign: 'center' }}>
                    Showing first 50 of {consumptionsScoped.length} records
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Top 20 Most Used Items Section */}
      <section className={ui.analyticsLogCard}>
        <div className={ui.analyticsSectionHead}>
          <h2 className={ui.analyticsSectionTitle}>20 Most Used Items by Month</h2>
          <button type="button" className={ui.analyticsLinkBtn} onClick={() => setShowTopItems(!showTopItems)}>
            {showTopItems ? 'Hide' : 'Show'}
          </button>
        </div>
        {showTopItems && (
          <div style={{ marginTop: '1rem' }}>
            <div className={ui.analyticsFilterToolbar}>
              <InventoryFilterSelect
                value={selectedMonth}
                onChange={setSelectedMonth}
                options={[
                  { value: 'all', label: 'All Months' },
                  ...monthlyUsageData.months.map((m) => ({ value: m, label: m })),
                ]}
              />
              <button type="button" className={ui.analyticsDownloadBtn} onClick={downloadTopItems}>
                Download Top Items
              </button>
              <button type="button" className={ui.analyticsDownloadBtn} onClick={downloadAnalyticsPdf}>
                Download PDF Report
              </button>
            </div>
            <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--ec-muted)' }}>
              {filteredTopItems.reduce((sum, m) => sum + m.items.length, 0)} items across {filteredTopItems.length} months
            </p>
            <div style={{ marginTop: '1rem', maxHeight: '400px', overflowY: 'auto', border: '1px solid var(--ec-border)', borderRadius: '0.375rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead style={{ position: 'sticky', top: 0, background: 'var(--ec-bg)' }}>
                  <tr>
                    <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Month</th>
                    <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Item ID</th>
                    <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Name</th>
                    <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Quantity Consumed</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTopItems.flatMap((monthData) =>
                    monthData.items.map((item, idx) => (
                      <tr key={`${monthData.month}-${item.itemId}`} style={{ borderBottom: '1px solid var(--ec-border)' }}>
                        <td style={{ padding: '0.5rem', backgroundColor: idx === 0 ? 'rgba(34, 197, 94, 0.1)' : '' }}>{monthData.month}</td>
                        <td style={{ padding: '0.5rem', backgroundColor: idx === 0 ? 'rgba(34, 197, 94, 0.1)' : '' }}>{item.itemId}</td>
                        <td style={{ padding: '0.5rem', backgroundColor: idx === 0 ? 'rgba(34, 197, 94, 0.1)' : '' }}>{item.name}</td>
                        <td style={{ padding: '0.5rem', textAlign: 'right', backgroundColor: idx === 0 ? 'rgba(34, 197, 94, 0.1)' : '', fontWeight: idx === 0 ? 600 : 400 }}>{item.quantity.toLocaleString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Stock Prediction Section */}
      <section className={ui.analyticsLogCard}>
        <div className={ui.analyticsSectionHead}>
          <h2 className={ui.analyticsSectionTitle}>Stock Prediction (Based on Last 30 Days)</h2>
          <span style={{ fontSize: '0.75rem', color: 'var(--ec-muted)' }}>Top 10 items by current stock</span>
        </div>
        <div style={{ marginTop: '1rem' }}>
          <div style={{ maxHeight: '400px', overflowY: 'auto', border: '1px solid var(--ec-border)', borderRadius: '0.375rem' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead style={{ position: 'sticky', top: 0, background: 'var(--ec-bg)' }}>
                <tr>
                  <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Item</th>
                  <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Current Stock</th>
                  <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Avg Daily Consumption</th>
                  <th style={{ padding: '0.5rem', textAlign: 'right', borderBottom: '1px solid var(--ec-border)' }}>Days Until Empty</th>
                  <th style={{ padding: '0.5rem', textAlign: 'left', borderBottom: '1px solid var(--ec-border)' }}>Predicted Empty Date</th>
                  <th style={{ padding: '0.5rem', textAlign: 'center', borderBottom: '1px solid var(--ec-border)' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {stockPredictionData.map((item) => {
                  const isCritical = item.daysUntilEmpty < 30 && item.daysUntilEmpty < 999;
                  const isWarning = item.daysUntilEmpty >= 30 && item.daysUntilEmpty < 60 && item.daysUntilEmpty < 999;
                  return (
                    <tr key={item.itemId} style={{ borderBottom: '1px solid var(--ec-border)', backgroundColor: isCritical ? 'rgba(220, 38, 38, 0.05)' : isWarning ? 'rgba(234, 179, 8, 0.05)' : '' }}>
                      <td style={{ padding: '0.5rem' }}>{item.name}</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right' }}>{item.currentStock.toLocaleString()}</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right' }}>{item.avgDailyConsumption.toFixed(2)}</td>
                      <td style={{ padding: '0.5rem', textAlign: 'right', color: isCritical ? 'rgb(220 38 38)' : isWarning ? 'rgb(234 179 8)' : 'inherit', fontWeight: isCritical ? 600 : 400 }}>
                        {item.daysUntilEmpty < 999 ? item.daysUntilEmpty : 'N/A'}
                      </td>
                      <td style={{ padding: '0.5rem', color: isCritical ? 'rgb(220 38 38)' : isWarning ? 'rgb(234 179 8)' : 'inherit' }}>
                        {item.predictedEmptyDate}
                      </td>
                      <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                        {isCritical ? (
                          <span style={{ padding: '0.25rem 0.5rem', borderRadius: '0.25rem', backgroundColor: 'rgb(220 38 38)', color: 'white', fontSize: '0.7rem', fontWeight: 600 }}>CRITICAL</span>
                        ) : isWarning ? (
                          <span style={{ padding: '0.25rem 0.5rem', borderRadius: '0.25rem', backgroundColor: 'rgb(234 179 8)', color: 'white', fontSize: '0.7rem', fontWeight: 600 }}>WARNING</span>
                        ) : (
                          <span style={{ padding: '0.25rem 0.5rem', borderRadius: '0.25rem', backgroundColor: 'rgb(34 197 94)', color: 'white', fontSize: '0.7rem', fontWeight: 600 }}>OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className={ui.analyticsTopGrid}>
        <section className={ui.analyticsTrendCard}>
          <div className={ui.analyticsSectionHead}>
            <h2 className={ui.analyticsSectionTitle}>Usage trend</h2>
            <div className={ui.analyticsTrendValue}>
              <strong>{totalUsage.toLocaleString()}</strong>
              <span>units · {range}d · {granularity}</span>
            </div>
          </div>

          <div className={ui.analyticsChart}>
            <div className={`${ui.analyticsChartGrid} ${ui.analyticsChartGridTall}`} style={{ position: 'relative', overflow: 'visible' }}>
              <svg
                ref={trendSvgRef}
                viewBox={`0 0 ${TREND_VB_W} ${TREND_VB_H}`}
                className={`${ui.analyticsChartSvg} ${ui.analyticsChartSvgTall}`}
                preserveAspectRatio="none"
                role="img"
                aria-label="Daily usage trend from real consumption data"
                style={{ display: 'block', width: '100%', cursor: 'crosshair' }}
                onMouseMove={(e) => {
                  if (!trendSvgRef.current || trendTxPoints.length === 0) return;
                  const rect = trendSvgRef.current.getBoundingClientRect();
                  const px = e.clientX - rect.left;
                  const svgX = (px / rect.width) * TREND_VB_W;
                  let best = 0;
                  let bestDist = Infinity;
                  trendTxPoints.forEach((x, i) => {
                    const d = Math.abs(x - svgX);
                    if (d < bestDist) { bestDist = d; best = i; }
                  });
                  setHoveredTrendIdx(best);
                }}
                onMouseLeave={() => setHoveredTrendIdx(null)}
              >
                <defs>
                  <linearGradient id={`${chartGradId}-trend`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgb(120 11 35 / 0.28)" />
                    <stop offset="85%" stopColor="rgb(120 11 35 / 0.04)" />
                    <stop offset="100%" stopColor="rgb(120 11 35 / 0)" />
                  </linearGradient>
                  <linearGradient id={`${chartGradId}-line`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="rgb(120 11 35 / 0.6)" />
                    <stop offset="50%" stopColor="rgb(120 11 35 / 1)" />
                    <stop offset="100%" stopColor="rgb(120 11 35 / 0.7)" />
                  </linearGradient>
                </defs>

                {/* Y-axis grid lines and labels */}
                {trendYTicks.ticks.map((v) => {
                  const y = TREND_PAD_T + TREND_PLOT_H - (v / trendYTicks.niceMax) * TREND_PLOT_H;
                  const label = v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v);
                  return (
                    <g key={v}>
                      <line
                        x1={TREND_PAD_L} y1={y.toFixed(1)}
                        x2={TREND_VB_W - TREND_PAD_R} y2={y.toFixed(1)}
                        stroke="var(--ec-border)"
                        strokeWidth="0.6"
                        strokeDasharray={v === 0 ? 'none' : '3 3'}
                        opacity={v === 0 ? 0.7 : 0.45}
                        vectorEffect="non-scaling-stroke"
                      />
                      <text
                        x={TREND_PAD_L - 5} y={y.toFixed(1)}
                        textAnchor="end"
                        dominantBaseline="middle"
                        fontSize="9"
                        fill="var(--ec-muted)"
                        style={{ fontFamily: 'var(--ec-font-sans)', fontWeight: 400 }}
                      >
                        {label}
                      </text>
                    </g>
                  );
                })}

                {/* Area fill */}
                {trendAreaD ? (
                  <path d={trendAreaD} fill={`url(#${chartGradId}-trend)`} />
                ) : null}

                {/* Hover vertical line */}
                {hoveredTrendIdx !== null && trendTxPoints[hoveredTrendIdx] !== undefined ? (
                  <line
                    x1={trendTxPoints[hoveredTrendIdx].toFixed(2)}
                    y1={TREND_PAD_T}
                    x2={trendTxPoints[hoveredTrendIdx].toFixed(2)}
                    y2={TREND_PAD_T + TREND_PLOT_H}
                    stroke="var(--ec-primary)"
                    strokeWidth="0.8"
                    strokeDasharray="3 2"
                    opacity="0.5"
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null}

                {/* Main line */}
                {trendLineD ? (
                  <path
                    d={trendLineD}
                    fill="none"
                    stroke={`url(#${chartGradId}-line)`}
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ) : null}

                {/* Data points */}
                {trendTxPoints.map((x, i) => {
                  const slot = trendSlots[i];
                  const isHovered = hoveredTrendIdx === i;
                  return (
                    <circle
                      key={slot.id || i}
                      cx={x.toFixed(2)}
                      cy={trendTyPoints[i].toFixed(2)}
                      r={isHovered ? 4 : 2}
                      fill={isHovered ? 'var(--ec-primary)' : 'var(--ec-white)'}
                      stroke="var(--ec-primary)"
                      strokeWidth={isHovered ? 0 : 1.5}
                      vectorEffect="non-scaling-stroke"
                      style={{ transition: 'r 0.15s ease, fill 0.15s ease' }}
                    />
                  );
                })}

                {/* X-axis date labels */}
                {trendSlots.map((slot, i) => {
                  if (i % trendLabelStep !== 0 && i !== trendSlots.length - 1) return null;
                  const x = trendTxPoints[i];
                  if (x === undefined) return null;
                  const shortLabel = slot.label.split('–')[0].trim();
                  return (
                    <text
                      key={`lbl-${i}`}
                      x={x.toFixed(2)}
                      y={TREND_PAD_T + TREND_PLOT_H + 14}
                      textAnchor="middle"
                      fontSize="8.5"
                      fill="var(--ec-muted)"
                      style={{ fontFamily: 'var(--ec-font-sans)', fontWeight: 400 }}
                    >
                      {shortLabel}
                    </text>
                  );
                })}

                {/* Empty state */}
                {trendSlots.length === 0 || trendSlots.every((s) => s.usage + s.billed === 0) ? (
                  <text
                    x={TREND_VB_W / 2} y={TREND_VB_H / 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="11"
                    fill="var(--ec-muted)"
                    style={{ fontFamily: 'var(--ec-font-sans)', fontWeight: 400 }}
                  >
                    No consumption data in this range
                  </text>
                ) : null}
              </svg>

              {/* Hover tooltip */}
              {hoveredTrendIdx !== null && trendSlots[hoveredTrendIdx] && trendSvgRef.current ? (() => {
                const slot = trendSlots[hoveredTrendIdx];
                const pctX = (trendTxPoints[hoveredTrendIdx] / TREND_VB_W) * 100;
                const pctY = (trendTyPoints[hoveredTrendIdx] / TREND_VB_H) * 100;
                return (
                  <div
                    className={ui.clerkChartTooltip}
                    style={{
                      left: `${pctX}%`,
                      top: `${pctY}%`,
                      transform: 'translate(-50%, -110%)',
                      pointerEvents: 'none',
                      position: 'absolute',
                    }}
                  >
                    <span className={ui.clerkChartTooltipLabel}>{slot.label}</span>
                    <span className={ui.clerkChartTooltipValue}>{(slot.usage + slot.billed).toLocaleString()} units</span>
                    {slot.usage > 0 ? <span className={ui.clerkChartTooltipLabel}>Usage: {slot.usage.toLocaleString()}</span> : null}
                    {slot.billed > 0 ? <span className={ui.clerkChartTooltipLabel}>Billed: {slot.billed.toLocaleString()}</span> : null}
                  </div>
                );
              })() : null}
            </div>

            {/* Legend */}
            <div style={{ display: 'flex', gap: '1rem', marginTop: '0.6rem', fontSize: '0.68rem', color: 'var(--ec-muted)', alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ width: '1.8rem', height: '2px', background: 'var(--ec-primary)', display: 'inline-block', borderRadius: '2px' }} />
                Usage + Billed
              </span>
              <span style={{ marginLeft: 'auto', fontSize: '0.62rem' }}>
                {trendSlots.length} data points · {range === 'all' ? 'All time' : `Last ${range} days`}
              </span>
            </div>
          </div>
        </section>

        <aside className={ui.analyticsSideStack}>
          <section className={ui.analyticsPredictCard}>
            <p className={ui.analyticsPredictLabel}>Consumption by category</p>
            <div className={ui.analyticsDonutRow}>
              <div
                className={`${ui.analyticsDonut} ${ui.analyticsDonutOnDark}`}
                style={{
                  background: categoryPieSlices.length
                    ? `conic-gradient(${analyticsConicStops(categoryPieSlices)})`
                    : 'rgb(255 255 255 / 0.22)',
                }}
                role="img"
                aria-label="Category mix"
              />
              <div className={ui.analyticsDonutLabel}>
                <strong>{categoryPieSlices.length ? `${categoryPieSlices[0].pct}%` : '—'}</strong>
                <span>top</span>
              </div>
              <ul className={ui.analyticsLegend}>
                {categoryPieSlices.length ? (
                  categoryPieSlices.map((s) => (
                    <li key={s.name} className={ui.analyticsLegendRow}>
                      <span className={ui.analyticsLegendSwatch} style={{ background: s.color }} />
                      <span className={ui.analyticsLegendName}>{s.name}</span>
                      <span className={ui.analyticsLegendPct}>{s.pct}%</span>
                    </li>
                  ))
                ) : (
                  <li className={ui.analyticsLegendRowMuted}>No category data in this range.</li>
                )}
              </ul>
            </div>
          </section>

          <section className={ui.analyticsNoteCard}>
            <p className={ui.analyticsNoteTitle}>Top item vs rest</p>
            <div className={ui.analyticsDonutRow}>
              <div
                className={ui.analyticsDonut}
                style={{
                  background: topShareSlices.length
                    ? `conic-gradient(${analyticsConicStops(topShareSlices)})`
                    : 'rgb(226 232 240)',
                }}
                role="img"
                aria-label={`Share of ${topItem}`}
              />
              <div className={ui.analyticsDonutLabel}>
                <strong>{topShareSlices[0]?.pct ?? 0}%</strong>
                <span>{topItem}</span>
              </div>
              <ul className={ui.analyticsLegend}>
                {topShareSlices.length ? (
                  topShareSlices.map((s) => (
                    <li key={s.name} className={ui.analyticsLegendRow}>
                      <span className={ui.analyticsLegendSwatch} style={{ background: s.color }} />
                      <span className={ui.analyticsLegendName}>{s.name}</span>
                      <span className={ui.analyticsLegendPct}>{s.pct}%</span>
                    </li>
                  ))
                ) : (
                  <li className={ui.analyticsLegendRowMuted}>No usage yet.</li>
                )}
              </ul>
            </div>
            <div className={ui.analyticsMicroBars} aria-hidden>
              {trendSlots.slice(0, 4).map((slot, i) => {
                const maxV = Math.max(...trendSlots.map((s) => s.usage + s.billed), 1);
                const pct = Math.round(((slot.usage + slot.billed) / maxV) * 100);
                return (
                  <div key={slot.id || i} className={ui.analyticsMicroBar} style={{ height: `${Math.max(8, pct)}%` }} />
                );
              })}
            </div>
          </section>
        </aside>
      </div>

      <div className={ui.analyticsMiddleGrid}>
        <section className={ui.analyticsConsumedCard}>
          <div className={ui.analyticsSectionHead}>
            <h2 className={ui.analyticsSectionTitle}>Most consumed</h2>
            <button type="button" className={ui.analyticsLinkBtn} onClick={() => navigate('/app/clerk/inventory')}>
              Inventory →
            </button>
          </div>

          <div className={ui.analyticsDonutRow}>
            <div
              className={`${ui.analyticsDonut} ${ui.analyticsDonutLg}`}
              style={{
                background: itemPieSlices.length
                  ? `conic-gradient(${analyticsConicStops(itemPieSlices)})`
                  : 'rgb(226 232 240)',
              }}
              role="img"
              aria-label="Top items by quantity"
            />
            <div className={ui.analyticsDonutLabel}>
              <strong>{itemPieSlices[0]?.pct ?? 0}%</strong>
              <span>lead</span>
            </div>
            <ul className={ui.analyticsLegend}>
              {itemPieSlices.length ? (
                itemPieSlices.map((s) => (
                  <li key={s.name} className={ui.analyticsLegendRow}>
                    <span className={ui.analyticsLegendSwatch} style={{ background: s.color }} />
                    <span className={ui.analyticsLegendName}>{s.name}</span>
                    <span className={ui.analyticsLegendQty}>{s.value.toLocaleString()} u</span>
                    <span className={ui.analyticsLegendPct}>{s.pct}%</span>
                  </li>
              ))
            ) : (
                <li className={ui.analyticsLegendRowMuted}>No consumed lines match this search.</li>
            )}
            </ul>
          </div>
        </section>

        <div className={ui.analyticsMiniStack}>
          <article className={ui.analyticsMetricCard}>
            <p className={ui.analyticsMetricLabel}>Total waste</p>
            <div className={ui.analyticsMetricDonutRow}>
              <div
                className={`${ui.analyticsDonut} ${ui.analyticsDonutXs}`}
                style={{
                  background: `conic-gradient(rgb(220 38 38 / 0.9) 0% ${parseFloat(totalWaste)}%, rgb(34 197 94 / 0.35) ${parseFloat(totalWaste)}% 100%)`,
                }}
                role="presentation"
              />
              <div className={ui.analyticsDonutLabel}>
                <strong className={ui.analyticsDonutHoleSm}>{totalWaste}</strong>
              </div>
              <div className={ui.analyticsMetricAside}>
            <strong className={ui.analyticsMetricValue}>{totalWaste}</strong>
                <span className={ui.analyticsMetricMeta}>of SKUs near expiry</span>
              </div>
            </div>
          </article>
          <article className={ui.analyticsMetricCard}>
            <p className={ui.analyticsMetricLabel}>Inventory turn</p>
            <div className={ui.analyticsMetricDonutRow}>
              <div
                className={`${ui.analyticsDonut} ${ui.analyticsDonutXs}`}
                style={{
                  background: `conic-gradient(var(--ec-primary) 0% ${Math.min(100, parseFloat(turnRate) * 12)}%, rgb(226 232 240) ${Math.min(100, parseFloat(turnRate) * 12)}% 100%)`,
                }}
                role="presentation"
              />
              <div className={ui.analyticsDonutLabel}>
                <strong className={ui.analyticsDonutHoleSm}>{turnRate}</strong>
              </div>
              <div className={ui.analyticsMetricAside}>
            <strong className={ui.analyticsMetricValue}>{turnRate}</strong>
                <span className={ui.analyticsMetricMeta}>units / SKU</span>
              </div>
            </div>
          </article>
          <article className={`${ui.analyticsMetricCard} ${ui.analyticsSyncCard}`}>
            <p className={ui.analyticsSyncTitle}>Bucket mix</p>
            <div className={ui.analyticsStackBar} role="img" aria-label="Relative bucket heights">
              {(() => {
                const maxV = Math.max(...trendSlots.map((s) => s.usage + s.billed), 1);
                const sample = trendSlots.length <= 4 ? trendSlots : trendSlots.filter((_, i) => i % Math.ceil(trendSlots.length / 4) === 0).slice(0, 4);
                return sample.map((slot, i) => {
                  const p = Math.round(((slot.usage + slot.billed) / maxV) * 100);
                  return (
                    <div
                      key={slot.id || i}
                      className={ui.analyticsStackSeg}
                      style={{ flex: Math.max(1, p), background: ANALYTICS_SLICE_COLORS[i % ANALYTICS_SLICE_COLORS.length] }}
                      title={`${slot.label}: ${slot.usage + slot.billed} units`}
                    />
                  );
                });
              })()}
            </div>
          </article>
        </div>
      </div>

      <section className={ui.analyticsLogCard}>
        <div className={ui.analyticsSectionHead}>
          <h2 className={ui.analyticsSectionTitle}>Anomaly mix</h2>
          <span className={ui.analyticsFlagPill}>
            {filteredAnomalies.length} {filteredAnomalies.length === 1 ? 'flag' : 'flags'}
          </span>
        </div>

        <div className={ui.analyticsAnomalyVisual}>
          <div className={ui.analyticsStackBarWide} role="img" aria-label="Severity distribution">
            {anomalySlices.map((s) => (
              <div
                key={s.name}
                className={ui.analyticsStackSeg}
                style={{
                  flex: Math.max(1, s.value),
                  background: s.color,
                }}
                title={`${s.name} ${s.pct}%`}
              />
            ))}
          </div>
          <ul className={ui.analyticsLegendInline}>
            {anomalySlices.map((s) => (
              <li key={s.name} className={ui.analyticsLegendRow}>
                <span className={ui.analyticsLegendSwatch} style={{ background: s.color }} />
                <span className={ui.analyticsLegendName}>{s.name}</span>
                <span className={ui.analyticsLegendPct}>{s.pct}%</span>
              </li>
            ))}
          </ul>
        </div>

        <div className={ui.analyticsLogRowsCompact}>
          {anomalyPager.pageSlice.length ? (
            anomalyPager.pageSlice.map((row) => (
              <article key={row.id} className={ui.analyticsLogRowCompact}>
                <span
                  className={ui.analyticsToneDot}
                  style={{
                    background:
                      row.tone === 'bad' ? '#dc2626' : row.tone === 'ok' ? '#16a34a' : '#ca8a04',
                  }}
                  title={row.status}
                />
                <strong className={ui.analyticsLogCode}>{row.code}</strong>
                <span className={ui.analyticsLogTime}>{row.time}</span>
                <strong
                  className={
                    row.tone === 'bad' ? ui.analyticsDeltaBad : row.tone === 'ok' ? ui.analyticsDeltaOk : ui.analyticsDeltaWarn
                  }
                >
                  {row.delta}
                </strong>
              </article>
            ))
          ) : (
            <p className={ui.empty}>No anomalies match these filters.</p>
          )}
        </div>
        <ListPageControls
          variant="table"
          rangeFrom={anomalyPager.rangeFrom}
          rangeTo={anomalyPager.rangeTo}
          total={anomalyPager.total}
          page={anomalyPager.page}
          pageCount={anomalyPager.pageCount}
          pagerNums={anomalyPager.pagerNums}
          onPrev={anomalyPager.goPrev}
          onNext={anomalyPager.goNext}
          onSelectPage={anomalyPager.setPage}
          canPrev={anomalyPager.canPrev}
          canNext={anomalyPager.canNext}
        />
      </section>
    </div>
  );
}

function billConsumptionInPeriod(row: Pick<Consumption, 'createdAt'>, periodKey: string) {
  if (periodKey === 'all') return true;
  const days = Number(periodKey);
  if (!Number.isFinite(days) || days <= 0) return true;
  const t = new Date(row.createdAt).getTime();
  if (Number.isNaN(t)) return false;
  return t >= Date.now() - days * 86400000;
}

interface ClerkBillingRailExportProps {
  t: Translate;
  billHistory: readonly Consumption[];
  stockItems: readonly StockItem[];
  company: PortalWorkspaceState['company'];
  billExportPeriod: string;
  setBillExportPeriod: (value: string) => void;
  billExportCategory: string;
  setBillExportCategory: (value: string) => void;
}

function ClerkBillingRailExport({
  t,
  billHistory,
  stockItems,
  company,
  billExportPeriod,
  setBillExportPeriod,
  billExportCategory,
  setBillExportCategory,
}: ClerkBillingRailExportProps) {
  const categories = useMemo(() => {
    if (isHealthcareCompany(company)) return HEALTHCARE_STOCK_CATEGORIES;
    return [...new Set(stockItems.map((i) => i.category).filter(Boolean))].sort();
  }, [company, stockItems]);

  function categoryForBillRow(row: Pick<Consumption, 'itemId'>) {
    const item = stockItems.find((s) => s.id === row.itemId);
    return item?.category || '';
  }

  function downloadBilledExcel() {
    const rows = billHistory.filter((row) => {
      if (!billConsumptionInPeriod(row, billExportPeriod)) return false;
      const cat = categoryForBillRow(row);
      if (billExportCategory === 'all') return true;
      if (isHealthcareCompany(company)) {
        if (normalizeToHealthcareCategory(cat) !== billExportCategory) return false;
      } else if (cat !== billExportCategory) return false;
      return true;
    });
    const aoa: XlsxCell[][] = [
      [
        t('app.clerk.billingColDateValue'),
        t('app.clerk.billingExportColRecorded'),
        t('app.clerk.billingColItem'),
        t('app.clerk.materialsExportColCategory'),
        t('app.clerk.billingColQty'),
        t('app.clerk.requisitionColUnit'),
        t('app.clerk.billingColRecipient'),
        t('app.clerk.billingColRequisition'),
        t('app.clerk.billingColNotes'),
      ],
    ];
    for (const row of rows) {
      const { recipient: rec, detail } = parseBillPurpose(row.purpose);
      const cat = categoryForBillRow(row);
      aoa.push([
        formatIsoDateOnly(row.createdAt) || '—',
        formatDateTime(row.createdAt),
        row.itemName || '—',
        cat || '—',
        row.quantity,
        row.unit || 'units',
        rec,
        row.relatedRequisitionId || '—',
        detail,
      ]);
    }
    if (aoa.length < 2) {
      aoa.push([t('app.clerk.billingExportEmpty')]);
    }
    downloadAoAAsXlsx(
      `billed-items-${billExportPeriod === 'all' ? 'all' : billExportPeriod + 'd'}-${new Date().toISOString().slice(0, 10)}`,
      aoa,
      'Billed'
    );
  }

  return (
    <div className={ui.clerkMaterialsRailExport}>
      <p className={ui.clerkMaterialsRailExportEyebrow}>{t('app.clerk.billingExportEyebrow')}</p>
      <p className={ui.clerkMaterialsRailExportTitle}>{t('app.clerk.billingExportTitle')}</p>
      <label className={ui.clerkMaterialsRailExportField}>
        <span>{t('app.clerk.billingExportPeriod')}</span>
        <InventoryFilterSelect
          value={billExportPeriod}
          onChange={setBillExportPeriod}
          options={[
            { value: '7', label: t('app.clerk.billingExportDays7') },
            { value: '30', label: t('app.clerk.billingExportDays30') },
            { value: '90', label: t('app.clerk.billingExportDays90') },
            { value: 'all', label: t('app.clerk.billingExportAllTime') },
          ]}
        />
      </label>
      <label className={ui.clerkMaterialsRailExportField}>
        <span>{t('app.clerk.materialsExportCategory')}</span>
        <InventoryFilterSelect
          value={billExportCategory}
          onChange={setBillExportCategory}
          options={[
            { value: 'all', label: t('app.clerk.materialsExportAllCategories') },
            ...categories.map((c) => ({
              value: c,
              label: categoryFilterOptionLabel(c, company),
            })),
          ]}
        />
      </label>
      <button type="button" className={ui.clerkMaterialsRailExportBtn} onClick={downloadBilledExcel}>
        {t('app.clerk.billingExportDownload')}
      </button>
    </div>
  );
}

export function ClerkDocuments({ setRailSlot }: RailSlotProps) {
  const { t } = useI18n();
  const { state, consumeStockItem } = usePortalData();
  const { user } = useAuth();
  const actor = useClerkActor(state, user);
  const stockItems = useMemo(
    () => clerkVisibleStockItems(state, actor).sort((a, b) => a.name.localeCompare(b.name)),
    [state.stockItems, state.users, actor?.id, actor?.location, actor?.department, actor?.team]
  );
  const [stockSearch, setStockSearch] = useState('');
  const [lineQtys, setLineQtys] = useState<Record<string, string>>({});
  const [, setSessionRecorded] = useState<{ key: string; itemName: string; quantity: number; unit: string }[]>([]);
  const [recordingItemId, setRecordingItemId] = useState<string | null>(null);
  const [recipient] = useState('');
  const [notes] = useState('');
  const [relatedRequisitionId] = useState('');
  const [formErr, setFormErr] = useState('');
  const [formOk, setFormOk] = useState(false);
  const [histSearch, setHistSearch] = useState('');
  const [billExportPeriod, setBillExportPeriod] = useState('30');
  const [billExportCategory, setBillExportCategory] = useState('all');
  const sessionBillKeyRef = useRef(0);

  const filteredStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return stockItems;
    return stockItems.filter((s) => {
      const label = inventoryCategoryLabel(s, state.company);
      const hay = `${s.name} ${s.sku || ''} ${s.category || ''} ${label}`.toLowerCase();
      return hay.includes(q);
    });
  }, [stockItems, stockSearch]);

  const billHistory = useMemo(() => {
    return clerkVisibleRecords(state.consumptions || [], actor)
      .filter((c) => isBillConsumption(c))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [state.consumptions, actor?.id, actor?.location, actor?.department, actor?.team]);

  useEffect(() => {
    if (typeof setRailSlot !== 'function') return undefined;
    setRailSlot(
      <ClerkBillingRailExport
        t={t}
        billHistory={billHistory}
        stockItems={stockItems}
        company={state.company}
        billExportPeriod={billExportPeriod}
        setBillExportPeriod={setBillExportPeriod}
        billExportCategory={billExportCategory}
        setBillExportCategory={setBillExportCategory}
      />
    );
    return () => setRailSlot(null);
  }, [
    setRailSlot,
    t,
    billHistory,
    stockItems,
    state.company,
    billExportPeriod,
    billExportCategory,
  ]);

  const filteredHistory = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    if (!q) return billHistory;
    return billHistory.filter(
      (c) =>
        String(c.itemName || '')
          .toLowerCase()
          .includes(q) || String(c.purpose || '').toLowerCase().includes(q)
    );
  }, [billHistory, histSearch]);

  const historyPager = usePagedList(filteredHistory, { resetKey: histSearch, pageSize: 8 });

  async function recordBillForItem(item: StockItem) {
    setFormErr('');
    setFormOk(false);
    const raw = lineQtys[item.id];
    const q = raw === undefined || raw === '' ? 1 : Number(raw);
    if (!actor?.id) {
      setFormErr(t('app.clerk.billingErrorActor'));
      return;
    }
    if (!item) {
      setFormErr(t('app.clerk.billingErrorNoStock'));
      return;
    }
    if (!Number.isFinite(q) || q < 1) {
      setFormErr(t('app.clerk.billingErrorQty'));
      return;
    }
    if (q > Number(item.quantity || 0)) {
      setFormErr(t('app.clerk.billingErrorOverage'));
      return;
    }
    const rec = String(recipient || '').trim() || 'General';
    const note = String(notes || '').trim();
    const purpose = note ? `${BILL_PURPOSE_PREFIX} ${rec} — ${note}` : `${BILL_PURPOSE_PREFIX} ${rec}`;
    setRecordingItemId(item.id);
    try {
      await consumeStockItem(
        {
          itemId: item.id,
          quantity: q,
          purpose,
          consumptionKind: 'bill',
          relatedRequisitionId,
        },
        actor.id
      );
      setFormOk(true);
      setLineQtys((prev) => ({ ...prev, [item.id]: '1' }));
      setSessionRecorded((prev) =>
        [
          {
            key: `s-${sessionBillKeyRef.current++}`,
            itemName: item.name,
            quantity: q,
            unit: item.unit || '',
          },
          ...prev,
        ].slice(0, 25)
      );
    } catch (ex) {
      setFormErr((ex instanceof Error && ex.message) || t('app.clerk.billingErrorGeneric'));
    } finally {
      setRecordingItemId(null);
    }
  }

  return (
    <div className={ui.billingBoard}>
      <header className={ui.billingHeader}>
        <div>
          <h1 className={ui.billingTitle}>{t('app.clerk.billingTitle')}</h1>
        </div>
      </header>

      <div className={ui.billingFormLayout}>
        <div className={ui.billingFormMain}>
          <h2 className={ui.billingHistoryTitle}>{t('app.clerk.billingHistoryTitle')}</h2>
          <div className={ui.billingCompactToolbar} role="search">
            <span className={ui.billingToolbarInlineLabel}>{t('app.clerk.billingHistorySearch')}</span>
            <input
              type="search"
              className={ui.billingToolbarSearch}
              placeholder={t('app.clerk.billingHistoryPlaceholder')}
              value={histSearch}
              onChange={(e) => setHistSearch(e.target.value)}
              aria-label={t('app.clerk.billingHistorySearch')}
            />
            <button type="button" className={ui.billingToolbarClear} onClick={() => setHistSearch('')}>
              {t('app.clerk.billingHistoryClear')}
            </button>
          </div>

          <div className={ui.billingHistoryTableWrap}>
            <div className={ui.billingHistoryTableInner}>
              <div className={ui.billingHistoryHead}>
                <span>{t('app.clerk.billingColDate')}</span>
                <span>{t('app.clerk.billingColItem')}</span>
                <span>{t('app.clerk.billingColQty')}</span>
                <span>{t('app.clerk.billingColRecipient')}</span>
                <span>{t('app.clerk.billingColRequisition')}</span>
                <span>{t('app.clerk.billingColNotes')}</span>
              </div>
              {historyPager.pageSlice.length ? (
                historyPager.pageSlice.map((row) => {
                  const { recipient: rec, detail } = parseBillPurpose(row.purpose);
                  return (
                    <div key={row.id} className={ui.billingHistoryRow}>
                      <span className={ui.billingHistoryDateValue}>{formatDate(row.createdAt)}</span>
                      <span className={ui.billingHistoryItemCell}>{row.itemName}</span>
                      <span>
                        {row.quantity} {row.unit || ''}
                      </span>
                      <span className={ui.billingHistoryRecipientCell}>{rec}</span>
                      <span className={ui.billingHistoryReqCell}>{row.relatedRequisitionId || '—'}</span>
                      <span className={ui.billingHistoryNoteCell}>{detail || '—'}</span>
                    </div>
                  );
                })
              ) : (
                <p className={ui.billingHistoryEmpty}>{t('app.clerk.billingHistoryEmpty')}</p>
              )}
            </div>
          </div>
          {filteredHistory.length ? (
            <ListPageControls
              variant="minimal"
              rangeFrom={historyPager.rangeFrom}
              rangeTo={historyPager.rangeTo}
              total={historyPager.total}
              page={historyPager.page}
              pageCount={historyPager.pageCount}
              pagerNums={historyPager.pagerNums}
              onPrev={historyPager.goPrev}
              onNext={historyPager.goNext}
              onSelectPage={historyPager.setPage}
              canPrev={historyPager.canPrev}
              canNext={historyPager.canNext}
            />
          ) : null}

          <section className={ui.billingStockPanel} aria-labelledby="billing-stock-heading">
            {formErr ? <p className={ui.err}>{formErr}</p> : null}
            {formOk ? <p className={ui.billingFormSuccess}>{t('app.clerk.billingSuccess')}</p> : null}

            <label className={ui.billingStockSearchWrap}>
              <span className={ui.visuallyHidden}>{t('app.clerk.billingSearchPlaceholder')}</span>
          <input
                type="search"
                className={ui.billingStockSearch}
                value={stockSearch}
                onChange={(e) => {
                  setStockSearch(e.target.value);
                  setFormOk(false);
                }}
                placeholder={t('app.clerk.billingSearchPlaceholder')}
                autoComplete="off"
          />
        </label>

            <h2 id="billing-stock-heading" className={ui.billingItemsSectionTitle}>
              {t('app.clerk.billingItemsSectionTitle')}
            </h2>

            {!stockItems.length ? (
              <p className={ui.muted}>{t('app.clerk.billingNoSkus')}</p>
            ) : filteredStock.length ? (
              <>
                <div className={ui.billingStockTableScroll}>
                  <div className={ui.billingStockListHead} aria-hidden>
                    <span>{t('app.clerk.billingColItem')}</span>
                    <span>{t('app.clerk.billingColInStock')}</span>
                    <span>{t('app.clerk.billingFieldQty')}</span>
                    <span>{t('app.clerk.billingColExpiry')}</span>
                    <span className={ui.billingStockHeadRecord}>{t('app.clerk.billingRecord')}</span>
                  </div>
                  <div className={ui.billingStockList} role="list">
                  {filteredStock.map((item) => {
                    const onHand = Number(item.quantity || 0);
                    const busy = recordingItemId === item.id;
                    const qtyStr = lineQtys[item.id] ?? '1';
                    return (
                      <div key={item.id} className={ui.billingStockRow} role="listitem">
                        <div className={ui.billingStockRowMain}>
                          <p className={ui.billingStockRowName}>{item.name}</p>
                          <p className={ui.billingStockRowMeta}>
                            SKU: {item.sku || '—'} · {inventoryCategoryLabel(item, state.company)}
                          </p>
                        </div>
                        <div className={ui.billingStockInStock}>
                          {onHand.toLocaleString()} {item.unit || ''}
                        </div>
                        <input
                          className={ui.billingStockQtyInput}
                          type="number"
                          min={1}
                          max={onHand > 0 ? onHand : undefined}
                          value={qtyStr}
                          disabled={onHand < 1 || busy}
                          onChange={(e) => {
                            setLineQtys((prev) => ({ ...prev, [item.id]: e.target.value }));
                            setFormOk(false);
                          }}
                          aria-label={t('app.clerk.billingFieldQty')}
                        />
                        <div className={ui.billingStockExpiry}>
                          {item.expiryDate ? formatIsoDateOnly(item.expiryDate) : '—'}
                        </div>
                        <button
                          type="button"
                          className={ui.billingRecordBtn}
                          disabled={onHand < 1 || busy || !stockItems.length}
                          onClick={() => recordBillForItem(item)}
                          aria-label={t('app.clerk.billingRecordAria', { name: item.name })}
                        >
                          {busy ? t('app.clerk.billingRecording') : t('app.clerk.billingRecord')}
                        </button>
                      </div>
                    );
                  })}
                  </div>
                </div>
              </>
            ) : (
              <p className={ui.muted}>{t('app.clerk.billingStockNoMatch')}</p>
            )}
          </section>
            </div>


      </div>
    </div>
  );
}

export function ClerkMessages() {
  return <PortalMessagingHub role="clerk" />;
}

export function ClerkPlaceholder({ title, body }: { title: ReactNode; body: ReactNode }) {
  return (
    <div className={ui.panel}>
      <h2 className={ui.panelTitle}>{title}</h2>
      <p className={ui.muted}>{body}</p>
    </div>
  );
}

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
      <div className={ui.modalCard} style={{ maxWidth: '580px', marginLeft: '2rem', marginRight: '2rem' }} onClick={(e) => e.stopPropagation()}>
        <div className={ui.modalHead}>
          <div>
            <h2 className={ui.modalTitle}>{item.name}</h2>
            <p className={ui.modalSubtitle}>SKU: {item.sku || 'N/A'} · {item.category}</p>
          </div>
          <button type="button" className={ui.modalClose} onClick={onClose}>×</button>
        </div>
        <div className={ui.modalBody} style={{ padding: '1.5rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
            <section>
              <h3 style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--ec-muted)', marginBottom: '0.5rem', fontWeight: 800 }}>Current Level</h3>
              <div style={{ fontSize: '2.4rem', fontWeight: '900', color: isLow ? '#ef4444' : 'var(--ec-text)' }}>
                {item.quantity} <span style={{ fontSize: '1rem', fontWeight: '600', color: 'var(--ec-muted)' }}>{item.unit || 'units'}</span>
              </div>
              <div style={{ height: '10px', background: '#f1f5f9', borderRadius: '5px', marginTop: '1.2rem', overflow: 'hidden' }}>
                <div style={{ width: `${levelPct}%`, height: '100%', background: isLow ? 'linear-gradient(90deg, #ef4444, #f87171)' : 'linear-gradient(90deg, #22c55e, #4ade80)', borderRadius: '5px' }} />
              </div>
            </section>
            <section style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <h4 style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'var(--ec-muted)', margin: 0, fontWeight: 800 }}>Shelf Location</h4>
                <p style={{ margin: '0.35rem 0 0', fontWeight: '700' }}>{item.location || 'Store Alpha'}</p>
              </div>
              <div>
                <h4 style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: 'var(--ec-muted)', margin: 0, fontWeight: 800 }}>Saftey Limits</h4>
                <p style={{ margin: '0.25rem 0 0', fontWeight: '700' }}>{item.minThreshold} (min) / {item.maxThreshold} (max)</p>
              </div>
            </section>
          </div>
        </div>
        <div className={ui.modalActions}>
          <button type="button" className={ui.modalSecondaryBtn} onClick={onClose}>Close</button>
          <button type="button" className={ui.modalPrimaryBtn} onClick={() => {
            onClose();
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('ecunga-open-add-item-modal', { detail: { item } }));
            }, 50);
          }}>
            Edit SKU
          </button>
        </div>
      </div>
    </div>
  );
}

/** A type alias (not an interface) so it stays assignable to the action's plain-object payload. */
export type ExternalDocumentUpload = {
  reference: string;
  amount: number;
  currency: string;
  notes: string;
  attachmentUrl: string;
  type: 'proforma' | 'final';
};

interface ClerkUploadExternalProformaModalProps {
  isOpen: boolean;
  requisition: ExternalUploadTarget | null;
  onClose: () => void;
  onUpload: (requisitionId: string, payload: ExternalDocumentUpload) => Promise<void>;
}

export function ClerkUploadExternalProformaModal({ isOpen, requisition, onClose, onUpload }: ClerkUploadExternalProformaModalProps) {
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('RWF');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const uploadType = requisition?.uploadType || 'proforma';

  useEffect(() => {
    if (isOpen) {
      setReference(`EXT-${Date.now()}`);
      setAmount('');
      setCurrency('RWF');
      setNotes('');
      setFile(null);
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!requisition) return; // the modal only opens with a requisition
    if (!file) {
      setError('Please select a proforma/invoice PDF file.');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setError('Please enter a valid amount.');
      return;
    }
    setError('');
    setUploading(true);

    try {
      const okType = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!okType) {
        throw new Error('Please choose a PDF file.');
      }
      const resp = await apiUploadMedia(file);
      const url = resp?.secure_url || resp?.url;
      if (!url) throw new Error('Upload did not return a file URL.');

      await onUpload(requisition.id, {
        reference,
        amount: Number(amount),
        currency,
        notes,
        attachmentUrl: url,
        type: uploadType,
      });
      onClose();
    } catch (err) {
      setError((err instanceof Error && err.message) || 'Failed to upload document.');
    } finally {
      setUploading(false);
    }
  }

  const title = uploadType === 'final' ? 'Upload Final Invoice' : 'Upload External Supplier Proforma';
  const submitText = uploadType === 'final' ? 'Submit Final Invoice' : 'Submit Proforma';

  return (
    <div className={ui.modalOverlay} role="dialog" aria-modal="true" style={{ zIndex: 5000 }}>
      <div className={ui.modalCard} style={{ maxWidth: '500px', marginLeft: '2rem', marginRight: '2rem' }}>
        <div className={ui.modalHead}>
          <h2 className={ui.modalTitle}>{title}</h2>
          <button type="button" className={ui.modalClose} onClick={onClose}>×</button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '1.25rem 1.5rem 1.5rem' }}>
          {error && (
            <div style={{ padding: '0.75rem', borderRadius: '4px', background: '#fee2e2', color: '#b91c1c', fontSize: '0.875rem', fontWeight: 500 }}>
              {error}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--ec-muted)' }}>Requisition</label>
            <input type="text" className={ui.portalFilterSearch} style={{ background: '#f1f5f9', cursor: 'not-allowed' }} value={`${requisition?.id || ''} - ${requisition?.title || ''}`} disabled />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--ec-muted)' }}>Proforma/Invoice Reference</label>
            <input type="text" className={ui.portalFilterSearch} value={reference} onChange={e => setReference(e.target.value)} required />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--ec-muted)' }}>Amount</label>
              <input type="number" min="0" step="any" className={ui.portalFilterSearch} value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" required />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--ec-muted)' }}>Currency</label>
              <InventoryFilterSelect
                value={currency}
                onChange={setCurrency}
                options={[
                  { value: 'RWF', label: 'RWF' },
                  { value: 'USD', label: 'USD' },
                  { value: 'EUR', label: 'EUR' },
                ]}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--ec-muted)' }}>Notes / Comments Label</label>
            <textarea className={ui.portalFilterSearch} style={{ minHeight: '80px', resize: 'vertical' }} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Any notes from the proforma invoice..." />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--ec-muted)' }}>PDF Document</label>
            <input type="file" accept=".pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} required style={{ fontSize: '0.875rem' }} />
          </div>

          <div className={ui.modalActions} style={{ marginTop: '1rem' }}>
            <button type="button" className={ui.modalSecondaryBtn} onClick={onClose} disabled={uploading}>Cancel</button>
            <button type="submit" className={ui.modalPrimaryBtn} disabled={uploading}>
              {uploading ? 'Uploading...' : submitText}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

