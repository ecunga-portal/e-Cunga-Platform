/* The clerk's reports: stock movement, usage, how long stock will last, and requests, each exportable. */
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { createPdf } from '../../../utils/buildPdf.ts';
import { buildExcelHeader, downloadAoAAsXlsx } from '../../../utils/downloadXlsx.ts';
import { buildInventoryMovement, isRealUsageConsumption } from '../../../utils/inventoryMovement.ts';
import { ActionButton, EmptyState, FilterSelect, Icon, PageHeader, Pagination, Pill, RowActions, Tabs, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import { ShareRing } from '../workspace/charts.tsx';
import MovementChart, { type MovementPoint } from '../supervisor/MovementChart.tsx';
import {
  PERIOD_OPTIONS,
  REQUEST_STAGE_META,
  dateTime,
  listNames,
  makeBuckets,
  money,
  periodRange,
  plural,
  quantityLabel,
  shortDate,
  toInputDate,
  usageFor,
  type PeriodKey,
  type ClerkRequest,
} from './clerkModel.ts';
import { useRequestWindow } from './ClerkRequestDetail.tsx';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

type ReportTab = 'movement' | 'usage' | 'forecast' | 'requests';

const TABS: { key: ReportTab; label: string }[] = [
  { key: 'movement', label: 'Stock movement' },
  { key: 'usage', label: 'Usage' },
  { key: 'forecast', label: 'Stock forecast' },
  { key: 'requests', label: 'Requests' },
];

function isReportTab(v: string | null): v is ReportTab {
  return !!v && TABS.some((t) => t.key === v);
}

type Kind = 'added' | 'delivered' | 'opening' | 'used' | 'corrected';

const KIND_LABEL: Record<Kind, string> = {
  added: 'Restocked',
  delivered: 'Delivered',
  opening: 'Opening stock',
  used: 'Used',
  corrected: 'Count corrected',
};

function kindOf(subtype: string): Kind {
  if (subtype === 'Initial Stock') return 'opening';
  if (subtype.startsWith('Stock Adjustment')) return 'corrected';
  if (subtype === 'Billed' || subtype === 'Usage' || subtype === 'Consumption') return 'used';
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
  byId: string;
  by: string;
  note: string;
}

interface Kpi {
  label: string;
  value: string;
  subText?: string;
}

interface ExportTable {
  title: string;
  headers: string[];
  rows: (string | number)[][];
  widths: number[];
}

const DAY = 86_400_000;

/** How soon an item runs out at the last 30 days' rate. */
type Outlook = 'out' | 'soon' | 'month' | 'ok' | 'idle';

const OUTLOOK_META: Record<Outlook, { label: string; tone: 'bad' | 'warn' | 'info' | 'ok' | 'neutral' }> = {
  out: { label: 'Out now', tone: 'bad' },
  soon: { label: 'Within 14 days', tone: 'bad' },
  month: { label: 'Within 30 days', tone: 'warn' },
  ok: { label: 'Lasts longer', tone: 'ok' },
  idle: { label: 'No recent usage', tone: 'neutral' },
};

export default function ClerkReports() {
  const { stock, consumptions, requisitions, requests, companyName, storeName, categoryLabel, nameOf, user, state } = useClerkWorkspace();
  const { showFlash } = useFlash();
  const { openRequest, requestWindow } = useRequestWindow();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: ReportTab = isReportTab(tabParam) ? tabParam : 'movement';
  const [period, setPeriod] = useState<PeriodKey>('month');
  const today = new Date();
  const [from, setFrom] = useState(toInputDate(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(toInputDate(today));
  const [exporting, setExporting] = useState(false);
  const [itemF, setItemF] = useState('all');
  const [dirF, setDirF] = useState<Direction>('all');
  const [kindF, setKindF] = useState<'all' | Kind>('all');
  const [personF, setPersonF] = useState('all');
  const [categoryF, setCategoryF] = useState('all');

  const range = useMemo(() => periodRange(period, from, to), [period, from, to]);
  const inRangeMs = (ms: number) => ms >= range.start.getTime() && ms <= range.end.getTime();

  function setTab(next: ReportTab) {
    const p = new URLSearchParams(params);
    if (next === 'movement') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  /* ── Stock movement ── */
  const allMoves = useMemo((): MoveRow[] => {
    const itemByName = new Map(stock.map((i) => [i.name.trim().toLowerCase(), i]));
    const { events } = buildInventoryMovement({ consumptions, requisitions, stockItems: stock, startMs: 0, endMs: Date.now() + DAY });
    return events.map((e) => {
      const item = itemByName.get(e.productName.trim().toLowerCase());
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
        byId: e.clerkId,
        by: e.clerkId ? nameOf(e.clerkId) || 'Not recorded' : 'Not recorded',
        note: e.purpose && e.purpose !== e.subtype ? e.purpose.replace(/^Bill:\s*/, '') : '',
      };
    });
  }, [consumptions, requisitions, stock, nameOf]);

  const scoped = useMemo(() => allMoves.filter((m) => itemF === 'all' || m.itemKey === itemF), [allMoves, itemF]);
  const inPeriod = useMemo(() => scoped.filter((m) => inRangeMs(m.ms)), [scoped, range]); // eslint-disable-line react-hooks/exhaustive-deps
  const moves = useMemo(
    () => inPeriod.filter((m) => (dirF === 'all' || m.dir === dirF) && (kindF === 'all' || m.kind === kindF) && (personF === 'all' || m.byId === personF)),
    [inPeriod, dirF, kindF, personF]
  );
  const scopedStock = useMemo(() => stock.filter((i) => itemF === 'all' || i.id === itemF), [stock, itemF]);
  const chartUnit = itemF !== 'all' ? scopedStock[0]?.unit || 'units' : 'units';

  const chart = useMemo((): MovementPoint[] => {
    const buckets = makeBuckets(range, period).filter((b) => b.start <= range.end.getTime());
    const now = Date.now();
    const onHand = scopedStock.reduce((a, i) => a + (Number(i.quantity) || 0), 0);
    return buckets.map((b) => {
      const inside = moves.filter((m) => m.ms >= b.start && m.ms <= b.end);
      const later = scoped.filter((m) => m.ms > b.end);
      const balance = b.start > now ? null : onHand - later.reduce((a, m) => a + (m.dir === 'in' ? m.qty : -m.qty), 0);
      const start = new Date(b.start);
      return {
        label: b.label,
        title:
          period === 'today'
            ? b.label
            : period === 'year' || buckets.length > 46
              ? start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
              : start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
        balance: balance == null ? null : Math.max(0, Math.round(balance)),
        added: inside.filter((m) => m.dir === 'in').reduce((a, m) => a + m.qty, 0),
        used: inside.filter((m) => m.dir === 'out').reduce((a, m) => a + m.qty, 0),
      };
    });
  }, [range, period, moves, scoped, scopedStock]);

  const itemOptions = useMemo(() => [{ value: 'all', label: 'All items' }, ...stock.map((i) => ({ value: i.id, label: i.name }))], [stock]);
  const personOptions = useMemo(() => {
    const ids = [...new Set(inPeriod.map((m) => m.byId).filter(Boolean))];
    return [{ value: 'all', label: 'Everyone' }, ...ids.map((id) => ({ value: id, label: nameOf(id) || 'Not recorded' })).sort((a, b) => a.label.localeCompare(b.label))];
  }, [inPeriod, nameOf]);
  const categories = useMemo(() => [...new Set(stock.map((i) => categoryLabel(i.category)))].sort(), [stock]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Usage ── */
  const itemOf = useMemo(() => new Map(stock.map((i) => [i.id, i])), [stock]);
  const usage = useMemo(
    () =>
      consumptions
        .filter((c) => isRealUsageConsumption(c) && inRangeMs(new Date(c.createdAt).getTime()))
        .filter((c) => {
          if (categoryF === 'all') return true;
          const item = itemOf.get(c.itemId);
          return !!item && categoryLabel(item.category) === categoryF;
        }),
    [consumptions, range, categoryF, itemOf] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const usageByItem = useMemo(() => {
    const m = new Map<string, { name: string; unit: string; qty: number; times: number; category: string }>();
    for (const c of usage) {
      const key = c.itemId || c.itemName;
      const item = itemOf.get(c.itemId);
      const row = m.get(key) || { name: c.itemName, unit: c.unit || item?.unit || 'units', qty: 0, times: 0, category: item ? categoryLabel(item.category) : 'Not in stock' };
      row.qty += Math.abs(Number(c.quantity) || 0);
      row.times += 1;
      m.set(key, row);
    }
    return [...m.values()].sort((a, b) => b.qty - a.qty);
  }, [usage, itemOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const usageByCategory = useMemo(() => {
    const m = new Map<string, number>();
    usageByItem.forEach((r) => m.set(r.category, (m.get(r.category) || 0) + r.qty));
    return [...m.entries()].map(([name, value]) => ({ key: name, name, value })).sort((a, b) => b.value - a.value);
  }, [usageByItem]);
  const periodDays = Math.max(1, Math.round((Math.min(range.end.getTime(), Date.now()) - range.start.getTime()) / DAY));

  /* ── Forecast: at the last 30 days' rate ── */
  const forecast = useMemo(() => {
    const since = Date.now() - 30 * DAY;
    const used30 = new Map<string, number>();
    consumptions
      .filter((c) => isRealUsageConsumption(c) && new Date(c.createdAt).getTime() >= since)
      .forEach((c) => used30.set(c.itemId, (used30.get(c.itemId) || 0) + Math.abs(Number(c.quantity) || 0)));
    return stock
      .map((i) => {
        const qty = Number(i.quantity) || 0;
        const perDay = (used30.get(i.id) || 0) / 30;
        const days = perDay > 0 ? Math.floor(qty / perDay) : null;
        const outlook: Outlook = qty <= 0 ? 'out' : days == null ? 'idle' : days <= 14 ? 'soon' : days <= 30 ? 'month' : 'ok';
        return { item: i, qty, perDay, days, outlook, emptyOn: days == null ? null : new Date(Date.now() + days * DAY).toISOString() };
      })
      .sort((a, b) => {
        const rank: Record<Outlook, number> = { out: 0, soon: 1, month: 2, ok: 3, idle: 4 };
        return rank[a.outlook] - rank[b.outlook] || (a.days ?? 1e9) - (b.days ?? 1e9);
      });
  }, [stock, consumptions]);

  /* ── Requests ── */
  const periodRequests = useMemo(() => requests.filter((r) => r.stage !== 'draft' && inRangeMs(new Date(r.requestedAt).getTime())), [requests, range]); // eslint-disable-line react-hooks/exhaustive-deps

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
          { label: 'People', value: String(movers.size), subText: movers.size ? listNames([...movers].map((id) => nameOf(id) || 'Not recorded'), 1) : 'Nobody yet' },
        ],
        tables: [
          {
            title: 'Stock movement',
            headers: ['Date & time', 'Item', 'In', 'Out', 'Unit', 'Type', 'By', 'Note'],
            rows: moves.map((m) => [dateTime(m.at), m.item, m.dir === 'in' ? m.qty : '', m.dir === 'out' ? m.qty : '', m.unit, KIND_LABEL[m.kind], m.by, m.note]),
            widths: [28, 40, 14, 14, 16, 24, 28, 40],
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
    if (tab === 'usage') {
      const total = usageByItem.reduce((a, r) => a + r.qty, 0);
      const top = usageByItem[0];
      return {
        kpis: [
          { label: 'Units used', value: total.toLocaleString(), subText: `About ${Math.round(total / periodDays).toLocaleString()} a day` },
          { label: 'Records', value: String(usage.length) },
          { label: 'Items used', value: String(usageByItem.length), subText: `Of ${plural(stock.length, 'item')}` },
          { label: 'Most used', value: top ? quantityLabel(top.qty, top.unit) : 'Nothing yet', subText: top?.name },
        ],
        tables: [
          {
            title: 'Most used items',
            headers: ['Item', 'Category', 'Used', 'Records', 'Share', 'Per day'],
            rows: usageByItem.map((r) => [r.name, r.category, quantityLabel(r.qty, r.unit), r.times, total ? `${Math.round((r.qty / total) * 100)}%` : '', (r.qty / periodDays).toFixed(1)]),
            widths: [56, 34, 28, 18, 18, 18],
          },
          {
            title: 'Usage records',
            headers: ['Date & time', 'Item', 'Quantity', 'Used for', 'By'],
            rows: usage.map((c) => [dateTime(c.createdAt), c.itemName, quantityLabel(Math.abs(Number(c.quantity) || 0), c.unit || 'units'), usageFor(c), nameOf(c.clerkId) || 'Not recorded']),
            widths: [28, 48, 26, 48, 30],
          },
        ],
      };
    }
    if (tab === 'forecast') {
      const count = (o: Outlook) => forecast.filter((f) => f.outlook === o).length;
      return {
        kpis: [
          { label: 'Out now', value: String(count('out')) },
          { label: 'Runs out within 14 days', value: String(count('soon')) },
          { label: 'Within 30 days', value: String(count('month')) },
          { label: 'No recent usage', value: String(count('idle')), subText: 'No estimate without usage' },
        ],
        tables: [
          {
            title: 'Stock forecast',
            headers: ['Item', 'In stock', 'Used per day', 'Lasts about', 'Runs out on', 'Outlook'],
            rows: forecast.map((f) => [
              f.item.name,
              quantityLabel(f.qty, f.item.unit),
              f.perDay ? f.perDay.toFixed(1) : '',
              f.days == null ? '' : plural(f.days, 'day'),
              f.emptyOn ? shortDate(f.emptyOn) : '',
              OUTLOOK_META[f.outlook].label,
            ]),
            widths: [56, 28, 24, 24, 26, 26],
          },
        ],
      };
    }
    const approved = periodRequests.filter((r) => !['review', 'rejected', 'cancelled'].includes(r.stage));
    const rejected = periodRequests.filter((r) => r.stage === 'rejected');
    const waiting = periodRequests.filter((r) => r.stage === 'review');
    return {
      kpis: [
        { label: 'Sent', value: String(periodRequests.length) },
        { label: 'Approved', value: String(approved.length) },
        { label: 'Rejected', value: String(rejected.length) },
        { label: 'Waiting for approval', value: String(waiting.length) },
      ],
      tables: [
        {
          title: 'Requests',
          headers: ['Sent', 'Request', 'Items', 'Supplier', 'Status', 'Value'],
          rows: periodRequests.map((r) => [
            shortDate(r.requestedAt),
            `${r.ref} · ${r.title}`,
            r.itemSummary,
            r.supplierName || (r.external ? 'Outside e-Cunga' : ''),
            REQUEST_STAGE_META[r.stage].short,
            r.amount ? money(r.amount, r.currency) : '',
          ]),
          widths: [22, 44, 48, 30, 22, 26],
        },
      ],
    };
  }, [tab, moves, usage, usageByItem, periodDays, stock.length, forecast, periodRequests, nameOf]);

  const tabTitle = TABS.find((t) => t.key === tab)?.label || 'Report';
  const periodLabel = tab === 'forecast' ? 'At the last 30 days’ rate' : range.label;
  const fileName = `${tabTitle.toLowerCase().replace(/\s+/g, '-')}-${toInputDate(new Date())}`;

  function exportExcel() {
    const aoa: (string | number)[][] = [...buildExcelHeader({ title: `${tabTitle} report`, companyName: [companyName, storeName].filter(Boolean).join(' · '), period: periodLabel })];
    aoa.push(['Summary']);
    report.kpis.forEach((k) => aoa.push([k.label, k.value, k.subText || '']));
    report.tables.forEach((t) => aoa.push([], [t.title], t.headers, ...t.rows));
    downloadAoAAsXlsx(fileName, aoa, tabTitle.slice(0, 30));
  }

  async function exportPdf() {
    setExporting(true);
    try {
      const pdf = await createPdf({ title: `${tabTitle} report`, companyName, logoUrl: user?.logoUrl || state.company?.logoUrl, period: periodLabel, subtitle: storeName });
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

  const moveFiltered = itemF !== 'all' || dirF !== 'all' || kindF !== 'all' || personF !== 'all';
  return (
    <div className={s.page}>
      <PageHeader
        title="Reports"
        subtitle={[storeName, periodLabel].filter(Boolean).join(' · ')}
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

      <div className={s.rptBar}>
        <Tabs<ReportTab> items={TABS} value={tab} onChange={setTab} label="Report type" />
        {tab !== 'forecast' ? (
          <div className={s.rptPeriod}>
            {period === 'custom' ? (
              <div className={s.rptDates}>
                <input type="date" className={s.input} value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
                <span className={s.prdDim}>to</span>
                <input type="date" className={s.input} value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
              </div>
            ) : null}
            <FilterSelect label="Period" value={period} onChange={setPeriod} options={PERIOD_OPTIONS.map((p) => ({ value: p.key, label: p.label }))} />
          </div>
        ) : null}
      </div>

      {tab === 'movement' ? (
        <div className={s.mvFilters} role="group" aria-label="Filter stock movement">
          <FilterSelect label="Item" value={itemF} onChange={setItemF} options={itemOptions} />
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
          <FilterSelect label="Type" value={kindF} onChange={setKindF} options={[{ value: 'all' as const, label: 'All types' }, ...(Object.keys(KIND_LABEL) as Kind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))]} />
          {personOptions.length > 2 ? <FilterSelect label="By" value={personF} onChange={setPersonF} options={personOptions} /> : null}
          {moveFiltered ? (
            <button
              type="button"
              className={s.ordClear}
              onClick={() => {
                setItemF('all');
                setDirF('all');
                setKindF('all');
                setPersonF('all');
              }}
            >
              Clear filters
            </button>
          ) : null}
        </div>
      ) : null}

      {tab === 'usage' && categories.length > 1 ? (
        <div className={s.mvFilters} role="group" aria-label="Filter usage">
          <FilterSelect label="Category" value={categoryF} onChange={setCategoryF} options={[{ value: 'all', label: 'All' }, ...categories.map((c) => ({ value: c, label: c }))]} />
        </div>
      ) : null}

      <dl className={s.rptStats} aria-label={`${tabTitle} summary`}>
        {report.kpis.map((k) => (
          <div key={k.label} className={s.rptStat}>
            <dt className={s.rptStatLabel}>{k.label}</dt>
            <dd className={s.rptStatValue}>{k.value}</dd>
            {k.subText ? <dd className={s.rptStatSub}>{k.subText}</dd> : null}
          </div>
        ))}
      </dl>

      {tab === 'movement' ? (
        <>
          <ReportPanel title="Stock over time" meta={itemF !== 'all' ? `In ${chartUnit}` : 'Choose an item to see its own lines'}>
            {scoped.length || scopedStock.length ? <MovementChart points={chart} unit={chartUnit} /> : <EmptyState icon="chart" title="No stock movement yet" body="Try another item" />}
          </ReportPanel>
          <SimpleTable
            title="Movement records"
            empty="No stock moved in this period"
            headers={['Date & time', 'Item', 'Change', 'Type', 'By']}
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
              m.by,
            ])}
          />
        </>
      ) : null}

      {tab === 'usage' ? (
        <>
          {usageByCategory.length > 1 ? (
            <ReportPanel title="Usage by category" meta={plural(usageByCategory.length, 'category', 'categories')}>
              <ShareRing
                items={usageByCategory}
                format={(n) => `${n.toLocaleString()} units`}
                formatShort={(n) => n.toLocaleString()}
                caption="units used"
                label="Usage by category"
                limit={5}
              />
            </ReportPanel>
          ) : null}
          <SimpleTable
            title="Most used items"
            empty="Nothing used in this period"
            headers={['Item', 'Category', 'Used', 'Records', 'Per day']}
            alignRight={[2, 3, 4]}
            rows={usageByItem.map((r) => [<Strong key="n">{r.name}</Strong>, r.category, quantityLabel(r.qty, r.unit), r.times, (r.qty / periodDays).toFixed(1)])}
          />
        </>
      ) : null}

      {tab === 'forecast' ? (
        <SimpleTable
          title="How long stock lasts"
          empty="No stock recorded yet"
          headers={['Item', 'In stock', 'Used per day', 'Lasts about', 'Runs out on', 'Outlook']}
          alignRight={[1, 2, 3]}
          rows={forecast.map((f) => [
            <Strong key="n">{f.item.name}</Strong>,
            quantityLabel(f.qty, f.item.unit),
            f.perDay ? f.perDay.toFixed(1) : <Muted key="p">None</Muted>,
            f.days == null ? <Muted key="d">No estimate</Muted> : plural(f.days, 'day'),
            f.emptyOn ? shortDate(f.emptyOn) : <Muted key="e">No estimate</Muted>,
            <Pill key="o" tone={OUTLOOK_META[f.outlook].tone}>
              {OUTLOOK_META[f.outlook].label}
            </Pill>,
          ])}
        />
      ) : null}

      {tab === 'requests' ? (
        <SimpleTable
          title="Requests"
          empty="No requests sent in this period"
          headers={['Sent', 'Request', 'Supplier', 'Status', 'Value']}
          alignRight={[4]}
          rows={periodRequests.map((r: ClerkRequest) => [
            shortDate(r.requestedAt),
            <span key="r">
              <span className={s.cellTitle}>{r.title}</span>
              <span className={cx(s.cellSub, s.ref)}>{r.ref}</span>
            </span>,
            r.supplierName || (r.external ? 'Outside e-Cunga' : <Muted key="m">Not chosen yet</Muted>),
            <Pill key="s" tone={REQUEST_STAGE_META[r.stage].tone}>
              {REQUEST_STAGE_META[r.stage].short}
            </Pill>,
            r.amount ? money(r.amount, r.currency) : <Muted key="v">Not quoted</Muted>,
          ])}
          actions={periodRequests.map((r) => (
            <RowActions key={r.id}>
              <ActionButton icon="eye" label="View" onClick={() => openRequest(r)} />
            </RowActions>
          ))}
        />
      ) : null}

      {requestWindow}
    </div>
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

/** With no rows, the panel is one line: its title and a note. */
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
  if (!rows.length) {
    return (
      <section className={s.ordPanel}>
        <div className={cx(s.prdPanelHead, s.panelLine)}>
          <h2 className={s.panelTitle}>{title}</h2>
          <span className={s.panelLineNote}>{empty}</span>
        </div>
      </section>
    );
  }
  return (
    <ReportPanel title={title} meta={plural(rows.length, 'record')}>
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
    </ReportPanel>
  );
}
