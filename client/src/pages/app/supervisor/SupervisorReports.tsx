import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { createPdf } from '../../../utils/buildPdf.ts';
import { buildExcelHeader, downloadAoAAsXlsx } from '../../../utils/downloadXlsx.ts';
import { ActionButton, Delta, EmptyState, FilterSelect, Icon, PageHeader, Pagination, Pill, RowActions, Tabs, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import {
  PERIOD_OPTIONS,
  STAGE_META,
  compactMoney,
  dateTime,
  fillBuckets,
  inRange,
  makeBuckets,
  money,
  periodRange,
  previousRange,
  shortDate,
  toInputDate,
  type PeriodKey,
  type Purchase,
} from './supervisorModel.ts';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

type ReportTab = 'purchases' | 'usage' | 'team' | 'suppliers';

const TABS: { key: ReportTab; label: string }[] = [
  { key: 'purchases', label: 'Purchases' },
  { key: 'usage', label: 'Stock usage' },
  { key: 'team', label: 'Team' },
  { key: 'suppliers', label: 'Suppliers' },
];

const USAGE_KIND: Record<string, string> = { usage: 'Used', bill: 'Billed', general: 'General' };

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

export default function SupervisorReports() {
  const { purchases, state, currency, companyName, user, people } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: ReportTab = isReportTab(tabParam) ? tabParam : 'purchases';
  const [period, setPeriod] = useState<PeriodKey>('month');
  const today = new Date();
  const [from, setFrom] = useState(toInputDate(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(toInputDate(today));
  const [exporting, setExporting] = useState(false);

  const range = useMemo(() => periodRange(period, from, to), [period, from, to]);
  const prev = useMemo(() => previousRange(range), [range]);

  function setTab(next: ReportTab) {
    const p = new URLSearchParams(params);
    if (next === 'purchases') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  const openPurchase = (id: string) => navigate(`${BASE}/purchases?stage=all&request=${encodeURIComponent(id)}`);

  /* ── Purchases ── */
  const periodPurchases = useMemo(() => purchases.filter((p) => inRange(p.requestedAt, range)), [purchases, range]);
  const prevCount = useMemo(() => purchases.filter((p) => inRange(p.requestedAt, prev)).length, [purchases, prev]);
  const buckets = useMemo(() => fillBuckets(makeBuckets(range, period), periodPurchases, (p) => p.requestedAt), [range, period, periodPurchases]);

  /* ── Stock usage ── */
  const usage = useMemo(
    () => (state.consumptions || []).filter((c) => inRange(c.createdAt, range)).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [state.consumptions, range]
  );
  const nameOf = useMemo(() => {
    const m = new Map<string, string>();
    people.forEach((u) => m.set(String(u.id), String(u.fullName || u.email || '')));
    return (id: string) => m.get(String(id)) || '—';
  }, [people]);
  const topItems = useMemo(() => {
    const m = new Map<string, { name: string; unit: string; qty: number; times: number }>();
    usage.forEach((c) => {
      const key = c.itemId || c.itemName;
      const row = m.get(key) || { name: c.itemName, unit: c.unit, qty: 0, times: 0 };
      row.qty += Number(c.quantity) || 0;
      row.times += 1;
      m.set(key, row);
    });
    return [...m.values()].sort((a, b) => b.qty - a.qty);
  }, [usage]);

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
        const name = p.supplierName || (p.external ? 'Outside supplier' : 'Not assigned');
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
    if (tab === 'purchases') {
      const approved = periodPurchases.filter(isApproved);
      const rejected = periodPurchases.filter((p) => p.stage === 'rejected');
      const invoiced = periodPurchases.filter((p) => p.invoice && isApproved(p));
      const value = invoiced.reduce((a, p) => a + p.amount, 0);
      const paid = invoiced.reduce((a, p) => a + p.amountPaid, 0);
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
          { label: 'Paid', value: compactMoney(paid, currency), subText: `${compactMoney(value - paid, currency)} still owed` },
        ],
        tables: [
          {
            title: 'Purchase requests',
            headers: ['Requested', 'Request', 'Clerk', 'Supplier', 'Stage', 'Value', 'Paid'],
            rows: periodPurchases.map((p) => [
              shortDate(p.requestedAt),
              `${p.ref} · ${p.title}`,
              p.clerkName || '—',
              p.supplierName || (p.external ? 'Outside supplier' : '—'),
              STAGE_META[p.stage].short,
              money(p.amount, p.currency),
              money(p.amountPaid, p.currency),
            ]),
            widths: [22, 48, 28, 30, 22, 26, 26],
          },
        ],
      };
    }
    if (tab === 'usage') {
      const units = usage.reduce((a, c) => a + (Number(c.quantity) || 0), 0);
      const billed = usage.filter((c) => c.consumptionKind === 'bill').length;
      return {
        kpis: [
          { label: 'Records', value: String(usage.length), subText: 'Stock taken out' },
          { label: 'Units used', value: units.toLocaleString(), subText: 'All items together' },
          { label: 'Items used', value: String(topItems.length), subText: topItems[0] ? `Most: ${topItems[0].name}` : 'No usage yet' },
          { label: 'Billed', value: String(billed), subText: `${usage.length - billed} other records` },
        ],
        tables: [
          {
            title: 'Most used items',
            headers: ['Item', 'Quantity used', 'Times'],
            rows: topItems.map((r) => [r.name, `${r.qty.toLocaleString()} ${r.unit}`, r.times]),
            widths: [80, 50, 30],
          },
          {
            title: 'Usage records',
            headers: ['Date & time', 'Item', 'Quantity', 'Type', 'Purpose', 'By'],
            rows: usage.map((c) => [dateTime(c.createdAt), c.itemName, `${c.quantity} ${c.unit}`, USAGE_KIND[c.consumptionKind] || '—', c.purpose || '—', nameOf(c.clerkId)]),
            widths: [30, 40, 22, 18, 40, 30],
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
          { label: 'Clerks requesting', value: String(active.length), subText: `of ${clerks.length} clerks` },
          { label: 'Requests', value: String(periodPurchases.length), subText: 'Sent for approval' },
          { label: 'Approval rate', value: pct(approvedAll, decided), subText: `${approvedAll} of ${decided} decided` },
          { label: 'Waiting for you', value: String(waiting), subText: 'From this period' },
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
    return {
      kpis: [
        { label: 'Suppliers used', value: String(supplierStats.length), subText: 'With an approved request' },
        { label: 'Quoted value', value: compactMoney(value, currency), subText: 'Across all suppliers' },
        { label: 'Paid', value: compactMoney(paid, currency), subText: pct(paid, value) === '—' ? 'Nothing quoted yet' : `${pct(paid, value)} of quoted` },
        { label: 'Owed', value: compactMoney(value - paid, currency), subText: 'Still to pay' },
      ],
      tables: [
        {
          title: 'Spend by supplier',
          headers: ['Supplier', 'Requests', 'Quoted value', 'Paid', 'Owed', 'Share of spend'],
          rows: supplierStats.map((r) => [r.name, r.orders, money(r.value, currency), money(r.paid, currency), money(r.balance, currency), pct(r.value, value)]),
          widths: [50, 20, 32, 30, 30, 26],
        },
      ],
    };
  }, [tab, periodPurchases, prevCount, usage, topItems, clerks, supplierStats, currency, nameOf]);

  const tabTitle = TABS.find((t) => t.key === tab)?.label || 'Report';
  const fileName = `supervisor-${tab}-report-${toInputDate(new Date())}`;

  function exportExcel() {
    const aoa: (string | number)[][] = [...buildExcelHeader({ title: `${tabTitle} report`, companyName, period: range.label })];
    aoa.push(['Summary']);
    report.kpis.forEach((k) => aoa.push([k.label, k.value, k.subText || '']));
    report.tables.forEach((t) => aoa.push([], [t.title], t.headers, ...t.rows));
    downloadAoAAsXlsx(fileName, aoa, tabTitle.slice(0, 30));
  }

  async function exportPdf() {
    setExporting(true);
    try {
      const pdf = await createPdf({ title: `${tabTitle} report`, companyName, logoUrl: user?.logoUrl || state.company?.logoUrl, period: range.label });
      pdf.kpiRow(report.kpis.map((k) => ({ label: k.label, value: k.value, sub: k.subText })));
      report.tables.forEach((t) => {
        pdf.section(t.title, { count: t.rows.length });
        if (t.rows.length) pdf.table(t.headers, t.rows, { colWidths: t.widths });
        else pdf.para('No records in this period.');
      });
      pdf.save(fileName);
    } catch {
      showFlash('Could not generate the PDF. Please try again.', 'error');
    } finally {
      setExporting(false);
    }
  }

  const maxBucket = Math.max(1, ...buckets.map((b) => b.count));
  const nowTs = Date.now();
  const currentIdx = buckets.findIndex((b) => nowTs >= b.start && nowTs <= b.end);
  /* The accent goes on a bar with data: the current one if it has any, else the latest busy one. */
  const focusIdx = currentIdx >= 0 && buckets[currentIdx].count > 0 ? currentIdx : buckets.map((b) => b.count > 0).lastIndexOf(true);
  const maxItemQty = Math.max(1, ...topItems.map((r) => r.qty));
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

      <section className={s.figRow} aria-label={`${tabTitle} summary`}>
        {report.kpis.map((k, i) => (
          <div key={k.label} className={cx(s.fig, i === 0 && s.figDark)}>
            <span className={s.figTop}>
              <span className={s.figLabel}>{k.label}</span>
            </span>
            <span className={s.figValue}>{k.value}</span>
            <span className={s.figSub}>{k.sub ?? k.subText}</span>
          </div>
        ))}
      </section>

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
              p.supplierName || (p.external ? 'Outside supplier' : <Muted key="m">Not assigned</Muted>),
              <Pill key="s" tone={STAGE_META[p.stage].tone}>
                {STAGE_META[p.stage].short}
              </Pill>,
              money(p.amount, p.currency),
            ])}
            actions={periodPurchases.map((p) => (
              <RowActions key={p.id}>
                <ActionButton icon="eye" label="View" onClick={() => openPurchase(p.id)} />
              </RowActions>
            ))}
          />
        </>
      ) : null}

      {tab === 'usage' ? (
        <>
          <ReportPanel title="Most used items" meta={`${topItems.length} item${topItems.length === 1 ? '' : 's'}`}>
            {topItems.length ? (
              <ul className={s.pipeline}>
                {topItems.slice(0, 8).map((r, i) => (
                  <li key={r.name} className={cx(s.pipeRow, i === 0 && s.pipeLead)}>
                    <span className={s.pipeLabel}>{r.name}</span>
                    <span className={s.pipeCount}>
                      {r.qty.toLocaleString()} {r.unit}
                    </span>
                    <span className={s.pipeTrack}>
                      <span className={s.pipeFill} style={{ width: `${(r.qty / maxItemQty) * 100}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon="box" title="No stock used in this period" body="Usage recorded by clerks shows here" />
            )}
          </ReportPanel>
          <SimpleTable
            title="Usage records"
            empty="No usage records in this period."
            headers={['Date & time', 'Item', 'Quantity', 'Type', 'Purpose', 'By']}
            alignRight={[2]}
            rows={usage.map((c) => [
              dateTime(c.createdAt),
              <Strong key="n">{c.itemName}</Strong>,
              `${Number(c.quantity).toLocaleString()} ${c.unit}`,
              USAGE_KIND[c.consumptionKind] || '—',
              c.purpose || <Muted key="p">—</Muted>,
              nameOf(c.clerkId),
            ])}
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
            headers={['Supplier', 'Requests', 'Quoted value', 'Paid', 'Owed']}
            alignRight={[1, 2, 3, 4]}
            rows={supplierStats.map((r) => [<Strong key="n">{r.name}</Strong>, r.orders, money(r.value, currency), money(r.paid, currency), money(r.balance, currency)])}
          />
        </>
      ) : null}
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
  const paged = usePaged(indexes, 10, [title, rows.length]);
  return (
    <ReportPanel title={title} meta={`${rows.length} record${rows.length === 1 ? '' : 's'}`}>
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
