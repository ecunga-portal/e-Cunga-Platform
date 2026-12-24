import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { createPdf } from '../../../utils/buildPdf.ts';
import { buildExcelHeader, downloadAoAAsXlsx } from '../../../utils/downloadXlsx.ts';
import { buildInventoryMovement } from '../../../utils/inventoryMovement.ts';
import { ActionButton, Delta, EmptyState, FilterSelect, Icon, PageHeader, Pagination, Pill, RowActions, Tabs, cx, styles as s, toneClass, usePaged } from '../workspace/ui.tsx';
import MovementChart, { type MovementPoint } from './MovementChart.tsx';
import {
  EXPIRY_WARNING_DAYS,
  PERIOD_OPTIONS,
  STAGE_META,
  compactMoney,
  dateTime,
  daysToExpiry,
  daysWaiting,
  departmentKey,
  fillBuckets,
  inRange,
  listNames,
  makeBuckets,
  money,
  periodRange,
  plural,
  previousRange,
  shortDate,
  stockLevel,
  toInputDate,
  type PeriodKey,
  type Purchase,
  type PurchaseStage,
} from './supervisorModel.ts';
import { usePurchaseWindow } from './usePurchaseWindow.tsx';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

type ReportTab = 'movement' | 'purchases' | 'team' | 'suppliers';

const TABS: { key: ReportTab; label: string }[] = [
  { key: 'movement', label: 'Stock movement' },
  { key: 'purchases', label: 'Purchases' },
  { key: 'team', label: 'Team' },
  { key: 'suppliers', label: 'Suppliers' },
];

/* ── Stock movement: kinds in plain words ────────────────────────────────── */

type Kind = 'added' | 'delivered' | 'opening' | 'used' | 'billed' | 'corrected';

const KIND_LABEL: Record<Kind, string> = {
  added: 'Stock added',
  delivered: 'Delivered',
  opening: 'Opening stock',
  used: 'Used',
  billed: 'Billed',
  corrected: 'Count corrected',
};

function kindOf(subtype: string): Kind {
  if (subtype === 'Initial Stock') return 'opening';
  if (subtype.startsWith('Stock Adjustment')) return 'corrected';
  if (subtype === 'Billed') return 'billed';
  if (subtype === 'Usage' || subtype === 'Consumption') return 'used';
  if (subtype.startsWith('Requisition')) return 'delivered';
  return 'added';
}

type Direction = 'all' | 'in' | 'out';

interface MoveRow {
  id: string;
  at: string;
  ms: number;
  item: string;
  itemKey: string;
  unit: string;
  qty: number;
  dir: 'in' | 'out';
  kind: Kind;
  department: string;
  byId: string;
  by: string;
  note: string;
  ref: string;
}

/* ── Other reports ───────────────────────────────────────────────────────── */

interface Kpi {
  label: string;
  value: string;
  sub?: ReactNode;
  subText?: string;
}

interface ExportTable {
  title: string;
  headers: string[];
  rows: (string | number)[][];
  widths: number[];
}

interface ClerkStat {
  id: string;
  name: string;
  total: number;
  approved: number;
  rejected: number;
  waiting: number;
  value: number;
}

interface SupplierStat {
  name: string;
  orders: number;
  value: number;
  paid: number;
  balance: number;
}

function isReportTab(v: string | null): v is ReportTab {
  return !!v && TABS.some((t) => t.key === v);
}

const isApproved = (p: Purchase) => p.stage !== 'review' && p.stage !== 'rejected' && p.stage !== 'cancelled';
const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '—');
const IN_PROGRESS: PurchaseStage[] = ['quoting', 'quoted', 'invoicing', 'payment'];
/** A purchase that has not moved for this many days is flagged as stuck. */
const STUCK_AFTER_DAYS = 7;

export default function SupervisorReports() {
  const { purchases, state, stock, departments, currency, companyName, user, people } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const { openPurchase, purchaseWindow } = usePurchaseWindow();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: ReportTab = isReportTab(tabParam) ? tabParam : 'movement';
  const [period, setPeriod] = useState<PeriodKey>('month');
  const today = new Date();
  const [from, setFrom] = useState(toInputDate(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(toInputDate(today));
  const [exporting, setExporting] = useState(false);

  const [itemF, setItemF] = useState('all');
  const [deptF, setDeptF] = useState('all');
  const [dirF, setDirF] = useState<Direction>('all');
  const [kindF, setKindF] = useState<'all' | Kind>('all');
  const [personF, setPersonF] = useState('all');

  const range = useMemo(() => periodRange(period, from, to), [period, from, to]);
  const prev = useMemo(() => previousRange(range), [range]);

  function setTab(next: ReportTab) {
    const p = new URLSearchParams(params);
    if (next === 'movement') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  const nameOf = useMemo(() => {
    const m = new Map<string, string>();
    people.forEach((u) => m.set(String(u.id), String(u.fullName || u.email || '')));
    return (id: string) => m.get(String(id)) || 'Not recorded';
  }, [people]);

  /* ── Stock movement ── */
  const allMoves = useMemo((): MoveRow[] => {
    const consById = new Map((state.consumptions || []).map((c) => [String(c.id), c]));
    const reqById = new Map((state.requisitions || []).map((r) => [String(r.id), r]));
    const itemByName = new Map(stock.map((i) => [i.name.trim().toLowerCase(), i]));
    const { events } = buildInventoryMovement({
      consumptions: state.consumptions || [],
      requisitions: state.requisitions || [],
      stockItems: stock,
      startMs: 0,
      endMs: Date.now() + 86400000,
    });
    return events.map((e) => {
      const item = itemByName.get(e.productName.trim().toLowerCase());
      const cons = e.id.startsWith('cons_') ? consById.get(e.id.slice(5)) : undefined;
      const req = e.id.startsWith('req_') ? reqById.get(e.reference) : undefined;
      return {
        id: e.id,
        at: e.date,
        ms: e.dateMs,
        item: e.productName,
        itemKey: item?.id || `name:${e.productName.trim().toLowerCase()}`,
        unit: e.unit,
        qty: e.quantity,
        dir: e.type === 'IN' ? 'in' : 'out',
        kind: kindOf(e.subtype),
        department: cons?.department || req?.requestingDepartment || item?.department || '',
        byId: e.clerkId,
        by: e.clerkId ? nameOf(e.clerkId) : 'Not recorded',
        note: e.purpose && e.purpose !== e.subtype ? e.purpose : '',
        ref: e.reference,
      };
    });
  }, [state.consumptions, state.requisitions, stock, nameOf]);

  /* Item and department decide which stock is counted; direction, type and person only narrow the records. */
  const scoped = useMemo(
    () => allMoves.filter((m) => (itemF === 'all' || m.itemKey === itemF) && (deptF === 'all' || departmentKey(m.department) === deptF)),
    [allMoves, itemF, deptF]
  );
  const inPeriod = useMemo(() => scoped.filter((m) => m.ms >= range.start.getTime() && m.ms <= range.end.getTime()), [scoped, range]);
  const moves = useMemo(
    () => inPeriod.filter((m) => (dirF === 'all' || m.dir === dirF) && (kindF === 'all' || m.kind === kindF) && (personF === 'all' || m.byId === personF)),
    [inPeriod, dirF, kindF, personF]
  );
  const scopedStock = useMemo(
    () => stock.filter((i) => (itemF === 'all' || i.id === itemF) && (deptF === 'all' || departmentKey(i.department) === deptF)),
    [stock, itemF, deptF]
  );
  const chartUnit = itemF !== 'all' ? scopedStock[0]?.unit || 'units' : 'units';

  const chart = useMemo((): MovementPoint[] => {
    const buckets = makeBuckets(range, period).filter((b) => b.start <= range.end.getTime());
    const now = Date.now();
    const onHand = scopedStock.reduce((a, i) => a + (Number(i.quantity) || 0), 0);
    return buckets.map((b) => {
      const inside = moves.filter((m) => m.ms >= b.start && m.ms <= b.end);
      /* Walk back from what is on hand today: undo everything that moved after this step. */
      const later = scoped.filter((m) => m.ms > b.end);
      const balance = b.start > now ? null : onHand - later.reduce((a, m) => a + (m.dir === 'in' ? m.qty : -m.qty), 0);
      const start = new Date(b.start);
      return {
        label: b.label,
        title:
          period === 'today'
            ? `${b.label}`
            : period === 'year' || buckets.length > 46
              ? start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
              : start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
        balance: balance == null ? null : Math.max(0, Math.round(balance)),
        added: inside.filter((m) => m.dir === 'in').reduce((a, m) => a + m.qty, 0),
        used: inside.filter((m) => m.dir === 'out').reduce((a, m) => a + m.qty, 0),
      };
    });
  }, [range, period, moves, scoped, scopedStock]);

  const itemOptions = useMemo(
    () => [{ value: 'all', label: 'All items' }, ...[...stock].sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ value: i.id, label: i.name }))],
    [stock]
  );
  const personOptions = useMemo(() => {
    const ids = [...new Set(inPeriod.map((m) => m.byId).filter(Boolean))];
    return [{ value: 'all', label: 'Everyone' }, ...ids.map((id) => ({ value: id, label: nameOf(id) })).sort((a, b) => a.label.localeCompare(b.label))];
  }, [inPeriod, nameOf]);
  const deptOptions = [{ value: 'all', label: 'All departments' }, ...departments.map((d) => ({ value: departmentKey(d.name), label: d.name }))];

  const filterParts = [
    itemF !== 'all' ? itemOptions.find((o) => o.value === itemF)?.label : '',
    deptF !== 'all' ? deptOptions.find((o) => o.value === deptF)?.label : '',
    dirF === 'in' ? 'Stock in' : dirF === 'out' ? 'Stock out' : '',
    kindF !== 'all' ? KIND_LABEL[kindF] : '',
    personF !== 'all' ? nameOf(personF) : '',
  ].filter(Boolean) as string[];
  const filtered = filterParts.length > 0;
  function clearFilters() {
    setItemF('all');
    setDeptF('all');
    setDirF('all');
    setKindF('all');
    setPersonF('all');
  }

  /* ── Purchases ── */
  const periodPurchases = useMemo(() => purchases.filter((p) => inRange(p.requestedAt, range)), [purchases, range]);
  const prevCount = useMemo(() => purchases.filter((p) => inRange(p.requestedAt, prev)).length, [purchases, prev]);
  const buckets = useMemo(() => fillBuckets(makeBuckets(range, period), periodPurchases, (p) => p.requestedAt), [range, period, periodPurchases]);

  /* ── Team ── */
  const clerks = useMemo((): ClerkStat[] => {
    const m = new Map<string, ClerkStat>();
    people.filter((u) => u.role === 'clerk').forEach((u) => m.set(String(u.id), { id: String(u.id), name: String(u.fullName || u.email), total: 0, approved: 0, rejected: 0, waiting: 0, value: 0 }));
    periodPurchases.forEach((p) => {
      const key = String(p.clerkId);
      const row = m.get(key) || { id: key, name: p.clerkName || 'Unknown', total: 0, approved: 0, rejected: 0, waiting: 0, value: 0 };
      row.total += 1;
      if (p.stage === 'review') row.waiting += 1;
      else if (p.stage === 'rejected') row.rejected += 1;
      else if (isApproved(p)) {
        row.approved += 1;
        row.value += p.amount;
      }
      m.set(key, row);
    });
    return [...m.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [people, periodPurchases]);

  /* ── Suppliers ── */
  const supplierStats = useMemo((): SupplierStat[] => {
    const m = new Map<string, SupplierStat>();
    periodPurchases
      .filter((p) => isApproved(p))
      .forEach((p) => {
        const name = p.supplierName || (p.external ? 'Bought outside' : 'Not assigned');
        const row = m.get(name) || { name, orders: 0, value: 0, paid: 0, balance: 0 };
        row.orders += 1;
        if (p.invoice) {
          row.value += p.amount;
          row.paid += p.amountPaid;
          row.balance += p.balance;
        }
        m.set(name, row);
      });
    return [...m.values()].sort((a, b) => b.value - a.value);
  }, [periodPurchases]);

  const report = useMemo((): { kpis: Kpi[]; tables: ExportTable[] } => {
    if (tab === 'movement') {
      const ins = moves.filter((m) => m.dir === 'in');
      const outs = moves.filter((m) => m.dir === 'out');
      const sum = (rows: MoveRow[]) => rows.reduce((a, m) => a + m.qty, 0);
      const byItem = new Map<string, { item: string; unit: string; in: number; out: number; times: number }>();
      moves.forEach((m) => {
        const row = byItem.get(m.itemKey) || { item: m.item, unit: m.unit, in: 0, out: 0, times: 0 };
        if (m.dir === 'in') row.in += m.qty;
        else row.out += m.qty;
        row.times += 1;
        byItem.set(m.itemKey, row);
      });
      const items = [...byItem.values()].sort((a, b) => b.out + b.in - (a.out + a.in));
      const movers = new Set(moves.map((m) => m.byId).filter(Boolean));
      return {
        kpis: [
          { label: 'Stock in', value: sum(ins).toLocaleString(), subText: plural(ins.length, 'record') },
          { label: 'Stock out', value: sum(outs).toLocaleString(), subText: plural(outs.length, 'record') },
          { label: 'Items moved', value: String(items.length), subText: items[0] ? `Most: ${items[0].item}` : 'Nothing moved' },
          { label: 'People', value: String(movers.size), subText: movers.size ? listNames([...movers].map(nameOf), 1) : 'Nobody yet' },
        ],
        tables: [
          {
            title: 'Stock movement',
            headers: ['Date & time', 'Item', 'In', 'Out', 'Unit', 'Type', 'Department', 'By', 'Note'],
            rows: moves.map((m) => [
              dateTime(m.at),
              m.item,
              m.dir === 'in' ? m.qty : '',
              m.dir === 'out' ? m.qty : '',
              m.unit,
              KIND_LABEL[m.kind],
              m.department || '—',
              m.by,
              [m.note, m.ref].filter(Boolean).join(' · ') || '—',
            ]),
            widths: [26, 34, 12, 12, 14, 22, 22, 24, 34],
          },
          {
            title: 'By item',
            headers: ['Item', 'Stock in', 'Stock out', 'Net', 'Records'],
            rows: items.map((r) => [r.item, `${r.in.toLocaleString()} ${r.unit}`, `${r.out.toLocaleString()} ${r.unit}`, `${(r.in - r.out).toLocaleString()} ${r.unit}`, r.times]),
            widths: [60, 30, 30, 30, 20],
          },
        ],
      };
    }
    if (tab === 'purchases') {
      const approved = periodPurchases.filter(isApproved);
      const rejected = periodPurchases.filter((p) => p.stage === 'rejected');
      const invoiced = periodPurchases.filter((p) => p.invoice && isApproved(p));
      const value = invoiced.reduce((a, p) => a + p.amount, 0);
      const paid = invoiced.reduce((a, p) => a + p.amountPaid, 0);
      const due = invoiced.reduce((a, p) => a + p.balance, 0);
      return {
        kpis: [
          {
            label: 'Requests',
            value: String(periodPurchases.length),
            sub: <Delta current={periodPurchases.length} previous={prevCount} />,
            subText: `${prevCount} in the previous period`,
          },
          { label: 'Approved', value: String(approved.length), subText: `${rejected.length} rejected` },
          { label: 'Quoted value', value: compactMoney(value, currency), subText: `${invoiced.length} with a quotation` },
          { label: 'Paid', value: compactMoney(paid, currency), subText: `${compactMoney(due, currency)} still due` },
        ],
        tables: [
          {
            title: 'Purchase requests',
            headers: ['Requested', 'Request', 'Clerk', 'Supplier', 'Stage', 'Value', 'Paid'],
            rows: periodPurchases.map((p) => [
              shortDate(p.requestedAt),
              `${p.ref} · ${p.title}`,
              p.clerkName || '—',
              p.supplierName || (p.external ? 'Bought outside' : '—'),
              STAGE_META[p.stage].short,
              money(p.amount, p.currency),
              money(p.amountPaid, p.currency),
            ]),
            widths: [22, 48, 28, 30, 22, 26, 26],
          },
        ],
      };
    }
    if (tab === 'team') {
      const active = clerks.filter((c) => c.total > 0);
      const decided = clerks.reduce((a, c) => a + c.approved + c.rejected, 0);
      const approvedAll = clerks.reduce((a, c) => a + c.approved, 0);
      const waiting = clerks.reduce((a, c) => a + c.waiting, 0);
      return {
        kpis: [
          { label: 'Clerks requesting', value: String(active.length), subText: `Of ${plural(clerks.length, 'clerk')}` },
          { label: 'Requests', value: String(periodPurchases.length) },
          { label: 'Approval rate', value: pct(approvedAll, decided), subText: `${approvedAll} of ${decided} decided` },
          { label: 'Waiting for you', value: String(waiting) },
        ],
        tables: [
          {
            title: 'Requests by clerk',
            headers: ['Clerk', 'Requests', 'Approved', 'Rejected', 'Waiting', 'Approval rate', 'Approved value'],
            rows: clerks.map((c) => [c.name, c.total, c.approved, c.rejected, c.waiting, pct(c.approved, c.approved + c.rejected), money(c.value, currency)]),
            widths: [44, 20, 20, 20, 20, 24, 34],
          },
        ],
      };
    }
    const value = supplierStats.reduce((a, r) => a + r.value, 0);
    const paid = supplierStats.reduce((a, r) => a + r.paid, 0);
    const due = supplierStats.reduce((a, r) => a + r.balance, 0);
    return {
      kpis: [
        { label: 'Suppliers used', value: String(supplierStats.length), subText: 'With an approved request' },
        { label: 'Quoted value', value: compactMoney(value, currency) },
        { label: 'Paid', value: compactMoney(paid, currency), subText: pct(paid, value) === '—' ? 'Nothing quoted yet' : `${pct(paid, value)} of quoted` },
        { label: 'Still due', value: compactMoney(due, currency), subText: 'On invoices received' },
      ],
      tables: [
        {
          title: 'Spend by supplier',
          headers: ['Supplier', 'Requests', 'Quoted value', 'Paid', 'Still due', 'Share of spend'],
          rows: supplierStats.map((r) => [r.name, r.orders, money(r.value, currency), money(r.paid, currency), money(r.balance, currency), pct(r.value, value)]),
          widths: [50, 20, 32, 30, 30, 26],
        },
      ],
    };
  }, [tab, moves, periodPurchases, prevCount, clerks, supplierStats, currency, nameOf]);

  const tabTitle = TABS.find((t) => t.key === tab)?.label || 'Report';
  const fileName = `${tab === 'movement' ? 'stock-movement' : `${tab}-report`}-${toInputDate(new Date())}`;
  const filterText = tab === 'movement' && filtered ? filterParts.join(' · ') : '';

  function exportExcel() {
    const aoa: (string | number)[][] = [...buildExcelHeader({ title: `${tabTitle} report`, companyName, period: range.label })];
    if (filterText) aoa.splice(aoa.length - 1, 0, ['Filters', filterText]);
    aoa.push(['Summary']);
    report.kpis.forEach((k) => aoa.push([k.label, k.value, k.subText || '']));
    report.tables.forEach((t) => aoa.push([], [t.title], t.headers, ...t.rows));
    downloadAoAAsXlsx(fileName, aoa, tabTitle.slice(0, 30));
  }

  async function exportPdf() {
    setExporting(true);
    try {
      const pdf = await createPdf({ title: `${tabTitle} report`, companyName, logoUrl: user?.logoUrl || state.company?.logoUrl, period: range.label, subtitle: filterText });
      pdf.kpiRow(report.kpis.map((k) => ({ label: k.label, value: k.value, sub: k.subText })));
      report.tables.forEach((t) => {
        pdf.section(t.title, { count: t.rows.length });
        if (t.rows.length) pdf.table(t.headers, t.rows, { colWidths: t.widths });
        else pdf.para('No records in this period.');
      });
      pdf.save(fileName);
    } catch {
      showFlash('Could not make the PDF. Try again.', 'error');
    } finally {
      setExporting(false);
    }
  }

  const maxBucket = Math.max(1, ...buckets.map((b) => b.count));
  const nowTs = Date.now();
  const currentIdx = buckets.findIndex((b) => nowTs >= b.start && nowTs <= b.end);
  /* The accent goes on a bar with data: the current one if it has any, else the latest busy one. */
  const focusIdx = currentIdx >= 0 && buckets[currentIdx].count > 0 ? currentIdx : buckets.map((b) => b.count > 0).lastIndexOf(true);
  const supplierTotal = supplierStats.reduce((a, r) => a + r.value, 0);

  return (
    <div className={s.page}>
      <PageHeader
        title="Reports"
        subtitle={range.label}
        actions={
          <>
            <button type="button" className={s.btn} onClick={exportExcel}>
              <Icon name="download" size={16} /> Excel
            </button>
            <button type="button" className={s.btn} onClick={exportPdf} disabled={exporting}>
              <Icon name="printer" size={16} /> {exporting ? 'Preparing…' : 'PDF'}
            </button>
          </>
        }
      />

      <Attention onOpenPurchase={openPurchase} />

      <div className={s.rptBar}>
        <Tabs<ReportTab> items={TABS} value={tab} onChange={setTab} label="Report type" />
        <div className={s.rptPeriod}>
          {period === 'custom' ? (
            <div className={s.rptDates}>
              <input type="date" className={s.input} value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
              <span className={s.prdDim}>–</span>
              <input type="date" className={s.input} value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
            </div>
          ) : null}
          <FilterSelect label="Period" value={period} onChange={setPeriod} options={PERIOD_OPTIONS.map((p) => ({ value: p.key, label: p.label }))} />
        </div>
      </div>

      {tab === 'movement' ? (
        <div className={s.mvFilters} role="group" aria-label="Filter stock movement">
          <FilterSelect label="Item" value={itemF} onChange={setItemF} options={itemOptions} />
          <FilterSelect label="Department" value={deptF} onChange={setDeptF} options={deptOptions} />
          <FilterSelect
            label="Direction"
            value={dirF}
            onChange={setDirF}
            options={[
              { value: 'all', label: 'In and out' },
              { value: 'in', label: 'Stock in' },
              { value: 'out', label: 'Stock out' },
            ]}
          />
          <FilterSelect
            label="Type"
            value={kindF}
            onChange={setKindF}
            options={[{ value: 'all' as const, label: 'All types' }, ...(Object.keys(KIND_LABEL) as Kind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))]}
          />
          <FilterSelect label="By" value={personF} onChange={setPersonF} options={personOptions} />
          {filtered ? (
            <button type="button" className={s.ordClear} onClick={clearFilters}>
              Clear filters
            </button>
          ) : null}
        </div>
      ) : null}

      <dl className={s.rptStats} aria-label={`${tabTitle} summary`}>
        {report.kpis.map((k) => (
          <div key={k.label} className={s.rptStat}>
            <dt className={s.rptStatLabel}>{k.label}</dt>
            <dd className={s.rptStatValue}>{k.value}</dd>
            {k.sub || k.subText ? <dd className={s.rptStatSub}>{k.sub ?? k.subText}</dd> : null}
          </div>
        ))}
      </dl>

      {tab === 'movement' ? (
        <>
          <ReportPanel title="Stock over time" meta={itemF !== 'all' ? `In ${chartUnit}` : 'Choose an item to see its own lines'}>
            {scoped.length || scopedStock.length ? (
              <MovementChart points={chart} unit={chartUnit} />
            ) : (
              <EmptyState icon="chart" title="No stock movement yet" body="Try another item or department" />
            )}
          </ReportPanel>
          <SimpleTable
            title="Movement records"
            empty="No stock moved in this period."
            headers={['Date & time', 'Item', 'Change', 'Type', 'Department', 'By']}
            alignRight={[2]}
            rows={moves.map((m) => [
              <span key="d" className={s.num}>
                {dateTime(m.at)}
              </span>,
              <span key="n" className={s.mvItemCell}>
                <span className={s.cellTitle}>{m.item}</span>
                {m.note ? <span className={s.cellSub}>{m.note}</span> : null}
              </span>,
              <span key="q" className={cx(s.mvQty, m.dir === 'in' ? s.mvQtyIn : s.mvQtyOut)}>
                {m.dir === 'in' ? '+' : '−'}
                {m.qty.toLocaleString()} {m.unit}
              </span>,
              KIND_LABEL[m.kind],
              m.department || <Muted key="dp">Not set</Muted>,
              m.by,
            ])}
          />
        </>
      ) : null}

      {tab === 'purchases' ? (
        <>
          <ReportPanel title="Requests over time" meta={range.label}>
            {periodPurchases.length ? (
              <div className={s.rptChart}>
                <div className={s.bars} role="img" aria-label={`Requests per ${period === 'today' ? 'two hours' : period === 'year' ? 'month' : 'day'}`}>
                  {buckets.map((b, i) => (
                    <div
                      key={`${b.label}-${i}`}
                      className={cx(s.barCol, i === focusIdx && s.barFocus, b.start > nowTs && s.barFuture)}
                      title={`${b.label}: ${b.count} request${b.count === 1 ? '' : 's'}`}
                    >
                      <div className={s.barTrack}>
                        {b.count ? <span className={s.barValue}>{b.count}</span> : null}
                        <div className={s.bar} style={{ height: `${(b.count / maxBucket) * 85}%` }} />
                      </div>
                      <span className={s.barLabel}>{buckets.length > 16 && i % 2 ? '\u00a0' : b.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState icon="chart" title="No requests in this period" body="Try a longer period" />
            )}
          </ReportPanel>
          <SimpleTable
            title="Purchase requests"
            empty="No purchase requests in this period."
            headers={['Requested', 'Request', 'Clerk', 'Supplier', 'Stage', 'Value']}
            alignRight={[5]}
            rows={periodPurchases.map((p) => [
              shortDate(p.requestedAt),
              <span key="r">
                <span className={s.cellTitle}>{p.title}</span>
                <span className={cx(s.cellSub, s.ref)}>{p.ref}</span>
              </span>,
              p.clerkName || '—',
              p.supplierName || (p.external ? 'Bought outside' : <Muted key="m">Not assigned</Muted>),
              <Pill key="s" tone={STAGE_META[p.stage].tone}>
                {STAGE_META[p.stage].short}
              </Pill>,
              money(p.amount, p.currency),
            ])}
            actions={periodPurchases.map((p) => (
              <RowActions key={p.id}>
                <ActionButton icon="eye" label="View" onClick={() => openPurchase(p)} />
              </RowActions>
            ))}
          />
        </>
      ) : null}

      {tab === 'team' ? (
        <SimpleTable
          title="Requests by clerk"
          empty="No clerks in this workspace yet."
          headers={['Clerk', 'Requests', 'Approved', 'Rejected', 'Waiting', 'Approval rate', 'Approved value']}
          alignRight={[1, 2, 3, 4, 5, 6]}
          rows={clerks.map((c) => [
            <Strong key="n">{c.name}</Strong>,
            c.total,
            c.approved,
            c.rejected,
            c.waiting,
            pct(c.approved, c.approved + c.rejected),
            money(c.value, currency),
          ])}
        />
      ) : null}

      {tab === 'suppliers' ? (
        <>
          {supplierStats.length ? (
            <ReportPanel title="Share of spend" meta={money(supplierTotal, currency)}>
              <ul className={s.pipeline}>
                {supplierStats.slice(0, 8).map((r, i) => (
                  <li key={r.name} className={cx(s.pipeRow, i === 0 && s.pipeLead)}>
                    <span className={s.pipeLabel}>{r.name}</span>
                    <span className={s.pipeCount}>{compactMoney(r.value, currency)}</span>
                    <span className={s.pipeTrack}>
                      <span className={s.pipeFill} style={{ width: `${supplierTotal ? (r.value / supplierTotal) * 100 : 0}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </ReportPanel>
          ) : null}
          <SimpleTable
            title="Spend by supplier"
            empty="No approved requests in this period."
            headers={['Supplier', 'Requests', 'Quoted value', 'Paid', 'Still due']}
            alignRight={[1, 2, 3, 4]}
            rows={supplierStats.map((r) => [<Strong key="n">{r.name}</Strong>, r.orders, money(r.value, currency), money(r.paid, currency), money(r.balance, currency)])}
          />
        </>
      ) : null}

      {purchaseWindow}
    </div>
  );
}

/* ── What needs the supervisor's attention (moved here from the dashboard) ── */

function Attention({ onOpenPurchase }: { onOpenPurchase: (p: Purchase) => void }) {
  const { purchases, stock } = useSupervisorWorkspace();
  const navigate = useNavigate();
  const low = stock.filter((i) => stockLevel(i) !== 'ok');
  const expiring = stock.filter((i) => {
    const days = daysToExpiry(i);
    return days != null && days <= EXPIRY_WARNING_DAYS;
  });
  const stuck = purchases
    .filter((p) => IN_PROGRESS.includes(p.stage) && daysWaiting(p) >= STUCK_AFTER_DAYS)
    .sort((a, b) => daysWaiting(b) - daysWaiting(a));

  const cards: { key: string; tone: 'bad' | 'warn'; icon: 'box' | 'clock' | 'calendar'; title: string; text: string; action: string; onClick: () => void }[] = [];
  if (low.length)
    cards.push({
      key: 'low',
      tone: 'bad',
      icon: 'box',
      title: `${plural(low.length, 'item')} low or out`,
      text: listNames(low.map((i) => i.name), 1),
      action: 'See stock',
      onClick: () => navigate(`${BASE}/inventory?level=low`),
    });
  if (stuck.length)
    cards.push({
      key: 'stuck',
      tone: 'warn',
      icon: 'clock',
      title: `${plural(stuck.length, 'purchase')} not moving`,
      text: `${stuck[0].title}, ${plural(daysWaiting(stuck[0]), 'day')}`,
      action: 'Open it',
      onClick: () => onOpenPurchase(stuck[0]),
    });
  if (expiring.length)
    cards.push({
      key: 'exp',
      tone: 'warn',
      icon: 'calendar',
      title: `${plural(expiring.length, 'item')} expiring soon`,
      text: listNames(expiring.map((i) => i.name), 1),
      action: 'See dates',
      onClick: () => navigate(`${BASE}/inventory?level=expiring`),
    });

  if (!cards.length) return null;
  return (
    <section className={s.rptAttn} aria-label="Needs your attention">
      {cards.map((c) => (
        <div key={c.key} className={cx(s.rptAttnCard, toneClass[c.tone])}>
          <span className={s.attnIcon}>
            <Icon name={c.icon} size={18} />
          </span>
          <span className={s.rptAttnBody}>
            <span className={s.attnTitle}>{c.title}</span>
            <span className={s.rptAttnText}>{c.text}</span>
          </span>
          <button type="button" className={s.rvLink} onClick={c.onClick}>
            {c.action}
          </button>
        </div>
      ))}
    </section>
  );
}

function ReportPanel({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <section className={cx(s.ordPanel, s.rptPanel)}>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>{title}</h2>
        {meta ? <span className={s.ordPanelMeta}>{meta}</span> : null}
      </div>
      {children}
    </section>
  );
}

function Strong({ children }: { children: ReactNode }) {
  return <span className={s.cellTitle}>{children}</span>;
}

function Muted({ children }: { children: ReactNode }) {
  return <span className={s.muted}>{children}</span>;
}

function SimpleTable({
  title,
  empty,
  headers,
  rows,
  alignRight = [],
  actions,
}: {
  title: string;
  empty: string;
  headers: string[];
  rows: ReactNode[][];
  alignRight?: number[];
  actions?: ReactNode[];
}) {
  const indexes = useMemo(() => rows.map((_, i) => i), [rows]);
  const paged = usePaged(indexes, 15, [title, rows.length]);
  return (
    <ReportPanel title={title} meta={plural(rows.length, 'record')}>
      {rows.length ? (
        <>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  {headers.map((h, i) => (
                    <th key={h} className={alignRight.includes(i) ? s.alignRight : undefined}>
                      {h}
                    </th>
                  ))}
                  {actions ? <th className={s.actionsHead}>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {paged.items.map((ri) => (
                  <tr key={ri}>
                    {rows[ri].map((c, ci) => (
                      <td key={ci} className={alignRight.includes(ci) ? cx(s.alignRight, s.num) : undefined}>
                        {c}
                      </td>
                    ))}
                    {actions ? <td className={s.actionsCell}>{actions[ri]}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination {...paged} noun="record" />
        </>
      ) : (
        <EmptyState icon="file" title={empty} />
      )}
    </ReportPanel>
  );
}
