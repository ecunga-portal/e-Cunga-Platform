import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { createPdf } from '../../../utils/buildPdf.ts';
import { buildExcelHeader, downloadAoAAsXlsx } from '../../../utils/downloadXlsx.ts';
import { EmptyState, Icon, PageHeader, Pill, Segmented, StatTile, Tabs, Delta, cx, styles as s, type IconName } from './ui.tsx';
import {
  MOVEMENT_META,
  PAYMENT_META,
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
  ts,
  type PaymentState,
  type PeriodKey,
  type SupplierOrder,
  type Tone,
} from './supplierModel.ts';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

type ReportTab = 'orders' | 'cancellations' | 'movements' | 'payments';

const TABS: { key: ReportTab; label: string }[] = [
  { key: 'orders', label: 'Orders' },
  { key: 'cancellations', label: 'Cancellations' },
  { key: 'movements', label: 'Stock movements' },
  { key: 'payments', label: 'Payments' },
];

interface Kpi {
  label: string;
  value: string;
  sub?: ReactNode;
  subText?: string;
  icon: IconName;
  tone?: Tone;
}

interface ExportTable {
  title: string;
  headers: string[];
  rows: (string | number)[][];
  widths: number[];
}

function isReportTab(v: string | null): v is ReportTab {
  return !!v && TABS.some((t) => t.key === v);
}

const paymentDate = (o: SupplierOrder) => o.invoice?.createdAt || o.receivedAt;
const cancelDate = (o: SupplierOrder) => o.invoice?.updatedAt || o.req.updatedAt || o.receivedAt;

export default function SupplierReports() {
  const { orders, movements, currency, user, state } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: ReportTab = isReportTab(tabParam) ? tabParam : 'orders';
  const [period, setPeriod] = useState<PeriodKey>('month');
  const today = new Date();
  const [from, setFrom] = useState(toInputDate(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(toInputDate(today));
  const [payFilter, setPayFilter] = useState<'all' | PaymentState>('all');
  const [exporting, setExporting] = useState(false);

  const range = useMemo(() => periodRange(period, from, to), [period, from, to]);
  const prev = useMemo(() => previousRange(range), [range]);

  function setTab(next: ReportTab) {
    const p = new URLSearchParams(params);
    if (next === 'orders') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  /* ── Orders ── */
  const periodOrders = useMemo(() => orders.filter((o) => inRange(o.receivedAt, range)), [orders, range]);
  const prevOrderCount = useMemo(() => orders.filter((o) => inRange(o.receivedAt, prev)).length, [orders, prev]);
  const buckets = useMemo(() => fillBuckets(makeBuckets(range, period), periodOrders, (o) => o.receivedAt), [range, period, periodOrders]);

  /* ── Cancellations ── */
  const cancelled = useMemo(() => orders.filter((o) => o.stage === 'cancelled' && inRange(cancelDate(o), range)), [orders, range]);
  const declinedQuotes = cancelled.filter((o) => o.invoice?.status === 'rejected');
  const cancelledOrders = cancelled.filter((o) => o.invoice?.status !== 'rejected');

  /* ── Movements ── */
  const periodMovements = useMemo(() => movements.filter((m) => inRange(m.at, range)), [movements, range]);

  /* ── Payments ── */
  const payable = useMemo(
    () => orders.filter((o) => o.payment && o.invoice && inRange(paymentDate(o), range)).sort((a, b) => ts(paymentDate(b)) - ts(paymentDate(a))),
    [orders, range]
  );
  const payGroups = useMemo(() => {
    const g = { paid: [] as SupplierOrder[], partial: [] as SupplierOrder[], unpaid: [] as SupplierOrder[] };
    payable.forEach((o) => g[o.payment as PaymentState].push(o));
    return g;
  }, [payable]);
  const payRows = payFilter === 'all' ? payable : payGroups[payFilter];
  const sum = (rows: SupplierOrder[], pick: (o: SupplierOrder) => number) => rows.reduce((acc, o) => acc + pick(o), 0);

  /* ── KPIs & export tables per tab ── */
  const report = useMemo((): { kpis: Kpi[]; tables: ExportTable[] } => {
    if (tab === 'orders') {
      const quoted = periodOrders.filter((o) => o.invoice);
      const approved = periodOrders.filter((o) => o.payment);
      const completed = periodOrders.filter((o) => o.stage === 'completed');
      return {
        kpis: [
          {
            label: 'Purchase orders received',
            value: String(periodOrders.length),
            sub: <Delta current={periodOrders.length} previous={prevOrderCount} />,
            subText: `${prevOrderCount} in the previous period`,
            icon: 'inbox',
          },
          { label: 'Quotations sent', value: String(quoted.length), subText: `${periodOrders.length - quoted.length} awaiting your quotation`, icon: 'file', tone: 'info' },
          { label: 'Approved value', value: compactMoney(sum(approved, (o) => o.amount), currency), subText: `${approved.length} approved quotations`, icon: 'checkCircle', tone: 'ok' },
          { label: 'Completed orders', value: String(completed.length), subText: 'Delivered and closed', icon: 'box', tone: 'neutral' },
        ],
        tables: [
          {
            title: 'Purchase orders',
            headers: ['Received', 'Health facility', 'Order', 'Items', 'Stage', 'Quotation amount'],
            rows: periodOrders.map((o) => [
              shortDate(o.receivedAt),
              o.facility,
              o.ref,
              o.lines.length,
              STAGE_META[o.stage].short,
              o.invoice ? money(o.amount, o.currency) : '—',
            ]),
            widths: [24, 44, 40, 14, 28, 32],
          },
        ],
      };
    }
    if (tab === 'cancellations') {
      return {
        kpis: [
          { label: 'Cancelled orders', value: String(cancelledOrders.length), subText: 'Withdrawn by the facility', icon: 'ban', tone: 'bad' },
          { label: 'Declined quotations', value: String(declinedQuotes.length), subText: 'Quotations the facility did not accept', icon: 'file', tone: 'warn' },
          { label: 'Value of declined quotations', value: compactMoney(sum(declinedQuotes, (o) => o.amount), currency), subText: 'Potential revenue lost', icon: 'wallet', tone: 'neutral' },
        ],
        tables: [
          {
            title: 'Cancelled purchase orders',
            headers: ['Date', 'Health facility', 'Order', 'Reason'],
            rows: cancelledOrders.map((o) => [shortDate(cancelDate(o)), o.facility, o.ref, o.cancelReason || '—']),
            widths: [24, 50, 40, 68],
          },
          {
            title: 'Declined quotations',
            headers: ['Date', 'Health facility', 'Quotation', 'Amount', 'Reason'],
            rows: declinedQuotes.map((o) => [shortDate(cancelDate(o)), o.facility, o.invoice?.reference || o.ref, money(o.amount, o.currency), o.cancelReason || '—']),
            widths: [24, 44, 40, 30, 44],
          },
        ],
      };
    }
    if (tab === 'movements') {
      const ins = periodMovements.filter((m) => m.delta > 0);
      const outs = periodMovements.filter((m) => m.delta < 0);
      const created = periodMovements.filter((m) => m.kind === 'created');
      return {
        kpis: [
          { label: 'Stock in', value: String(ins.length), subText: `${ins.reduce((a, m) => a + m.delta, 0).toLocaleString()} units received`, icon: 'arrowDown', tone: 'ok' },
          { label: 'Stock out', value: String(outs.length), subText: `${Math.abs(outs.reduce((a, m) => a + m.delta, 0)).toLocaleString()} units issued`, icon: 'arrowUp', tone: 'warn' },
          { label: 'Products registered', value: String(created.length), subText: 'New products added', icon: 'box' },
          { label: 'All movements', value: String(periodMovements.length), subText: 'Including detail changes', icon: 'layers', tone: 'neutral' },
        ],
        tables: [
          {
            title: 'Stock movement register',
            headers: ['Date & time', 'Product', 'Movement', 'Quantity', 'Balance', 'Reason', 'By'],
            rows: periodMovements.map((m) => [
              dateTime(m.at),
              m.name,
              MOVEMENT_META[m.kind].label,
              m.delta ? `${m.delta > 0 ? '+' : '-'}${Math.abs(m.delta)} ${m.unit}` : '—',
              m.quantityAfter != null ? `${m.quantityAfter} ${m.unit}` : '—',
              m.reason || '—',
              m.actor || '—',
            ]),
            widths: [28, 38, 24, 22, 22, 30, 18],
          },
        ],
      };
    }
    return {
      kpis: [
        { label: 'Paid', value: compactMoney(sum(payGroups.paid, (o) => o.amount), currency), subText: `${payGroups.paid.length} quotations fully paid`, icon: 'checkCircle', tone: 'ok' },
        {
          label: 'Partially paid',
          value: compactMoney(sum(payGroups.partial, (o) => o.amountPaid), currency),
          subText: `${payGroups.partial.length} quotations · ${compactMoney(sum(payGroups.partial, (o) => o.balance), currency)} still due`,
          icon: 'clock',
          tone: 'warn',
        },
        { label: 'Unpaid', value: compactMoney(sum(payGroups.unpaid, (o) => o.balance || o.amount), currency), subText: `${payGroups.unpaid.length} approved quotations`, icon: 'alert', tone: 'bad' },
        { label: 'Total outstanding', value: compactMoney(sum(payable, (o) => o.balance), currency), subText: 'Across all approved quotations', icon: 'wallet', tone: 'brand' },
      ],
      tables: [
        {
          title: payFilter === 'all' ? 'Approved quotations' : `${PAYMENT_META[payFilter].label} quotations`,
          headers: ['Quotation', 'Health facility', 'Date', 'Amount', 'Received', 'Balance', 'Status'],
          rows: payRows.map((o) => [
            o.invoice?.reference || o.ref,
            o.facility,
            shortDate(paymentDate(o)),
            money(o.amount, o.currency),
            money(o.amountPaid, o.currency),
            money(o.balance, o.currency),
            PAYMENT_META[o.payment as PaymentState].label,
          ]),
          widths: [34, 36, 22, 24, 24, 24, 18],
        },
      ],
    };
  }, [tab, periodOrders, prevOrderCount, cancelledOrders, declinedQuotes, periodMovements, payGroups, payable, payRows, payFilter, currency]);

  const tabTitle = TABS.find((t) => t.key === tab)?.label || 'Report';
  const companyName = String(user?.companyName || state.company?.name || 'Supplier');

  function exportExcel() {
    const aoa: (string | number)[][] = [...buildExcelHeader({ title: `${tabTitle} report`, companyName, period: range.label })];
    aoa.push(['Summary']);
    report.kpis.forEach((k) => aoa.push([k.label, k.value, k.subText || '']));
    report.tables.forEach((t) => {
      aoa.push([], [t.title], t.headers, ...t.rows);
    });
    downloadAoAAsXlsx(`supplier-${tab}-report-${toInputDate(new Date())}`, aoa, tabTitle.slice(0, 30));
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
      pdf.save(`supplier-${tab}-report-${toInputDate(new Date())}`);
    } catch {
      showFlash('Could not generate the PDF. Please try again.', 'error');
    } finally {
      setExporting(false);
    }
  }

  const maxBucket = Math.max(1, ...buckets.map((b) => b.count));

  return (
    <div className={s.page}>
      <PageHeader
        eyebrow="Reports"
        title="Reports & analytics"
        subtitle={`Performance of your orders, quotations, stock and payments · ${range.label}`}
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

      <div className={s.spread}>
        <Segmented items={PERIOD_OPTIONS} value={period} onChange={setPeriod} label="Reporting period" />
        {period === 'custom' ? (
          <div className={s.row}>
            <label className={cx(s.small, s.muted)} htmlFor="sp-from">
              From
            </label>
            <input id="sp-from" type="date" className={s.input} style={{ width: 'auto' }} value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
            <label className={cx(s.small, s.muted)} htmlFor="sp-to">
              to
            </label>
            <input id="sp-to" type="date" className={s.input} style={{ width: 'auto' }} value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </div>
        ) : null}
      </div>

      <Tabs items={TABS} value={tab} onChange={setTab} label="Report type" />

      <div className={s.statGrid}>
        {report.kpis.map((k) => (
          <StatTile key={k.label} label={k.label} value={k.value} hint={k.sub ?? k.subText} icon={k.icon} tone={k.tone} />
        ))}
      </div>

      {tab === 'orders' ? (
        <>
          <section className={s.card}>
            <div className={s.cardHead}>
              <div>
                <h2 className={s.cardTitle}>Purchase orders over time</h2>
                <p className={s.cardSub}>{range.label}</p>
              </div>
            </div>
            <div className={s.cardBody}>
              {periodOrders.length ? (
                <div className={s.bars} role="img" aria-label={`Orders per ${period === 'today' ? 'two hours' : period === 'year' ? 'month' : 'day'}`}>
                  {buckets.map((b, i) => (
                    <div key={`${b.label}-${i}`} className={s.barCol} title={`${b.label}: ${b.count} order${b.count === 1 ? '' : 's'}`}>
                      <div className={s.barTrack}>
                        <div className={s.bar} style={{ height: `${(b.count / maxBucket) * 100}%` }} />
                      </div>
                      <span className={s.barLabel}>{buckets.length > 16 && i % 2 ? '\u00a0' : b.label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState icon="chart" title="No purchase orders in this period" body="Choose a longer period to see your order trend." />
              )}
            </div>
          </section>
          <OrdersTable rows={periodOrders} />
        </>
      ) : null}

      {tab === 'cancellations' ? (
        <>
          <SimpleTable
            title="Cancelled purchase orders"
            sub="Orders the facility withdrew before or during quotation"
            empty="No cancelled orders in this period."
            headers={['Date', 'Health facility', 'Order', 'Reason']}
            rows={cancelledOrders.map((o) => [shortDate(cancelDate(o)), <Strong key="f">{o.facility}</Strong>, o.ref, o.cancelReason || <Muted key="r">No reason given</Muted>])}
          />
          <SimpleTable
            title="Declined quotations"
            sub="Quotations the facility reviewed and declined"
            empty="No declined quotations in this period."
            headers={['Date', 'Health facility', 'Quotation', 'Amount', 'Reason']}
            alignRight={[3]}
            rows={declinedQuotes.map((o) => [
              shortDate(cancelDate(o)),
              <Strong key="f">{o.facility}</Strong>,
              o.invoice?.reference || o.ref,
              money(o.amount, o.currency),
              o.cancelReason || <Muted key="r">No reason given</Muted>,
            ])}
          />
        </>
      ) : null}

      {tab === 'movements' ? (
        <SimpleTable
          title="Stock movement register"
          sub="Every stock in, stock out and product change in this period"
          empty="No stock movements in this period."
          headers={['Date & time', 'Product', 'Movement', 'Quantity', 'Balance after', 'Reason', 'Recorded by']}
          alignRight={[3, 4]}
          rows={periodMovements.map((m) => [
            dateTime(m.at),
            <Strong key="n">{m.name}</Strong>,
            <Pill key="k" tone={MOVEMENT_META[m.kind].tone}>
              {MOVEMENT_META[m.kind].label}
            </Pill>,
            m.delta ? `${m.delta > 0 ? '+' : '−'}${Math.abs(m.delta).toLocaleString()} ${m.unit}` : '—',
            m.quantityAfter != null ? `${m.quantityAfter.toLocaleString()} ${m.unit}` : '—',
            m.reason || '—',
            m.actor || '—',
          ])}
        />
      ) : null}

      {tab === 'payments' ? (
        <section className={s.card}>
          <div className={s.cardHead}>
            <div>
              <h2 className={s.cardTitle}>Payment status of approved quotations</h2>
              <p className={s.cardSub}>Quotations approved by facilities in this period</p>
            </div>
            <Segmented
              items={[
                { key: 'all' as const, label: `All (${payable.length})` },
                { key: 'paid' as const, label: `Paid (${payGroups.paid.length})` },
                { key: 'partial' as const, label: `Partial (${payGroups.partial.length})` },
                { key: 'unpaid' as const, label: `Unpaid (${payGroups.unpaid.length})` },
              ]}
              value={payFilter}
              onChange={setPayFilter}
              label="Payment status"
            />
          </div>
          {payRows.length ? (
            <div className={s.tableWrap}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Quotation</th>
                    <th>Health facility</th>
                    <th className={s.alignRight}>Amount</th>
                    <th className={s.alignRight}>Received</th>
                    <th className={s.alignRight}>Balance</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payRows.map((o) => {
                    const meta = PAYMENT_META[o.payment as PaymentState];
                    const deadline = o.invoice?.paymentDeadline || o.invoice?.dueDate;
                    return (
                      <tr key={o.id}>
                        <td>
                          <div className={s.cellTitle}>{o.invoice?.reference || o.ref}</div>
                          <div className={s.cellSub}>{shortDate(paymentDate(o))}</div>
                        </td>
                        <td>{o.facility}</td>
                        <td className={cx(s.alignRight, s.num, s.strong)}>{money(o.amount, o.currency)}</td>
                        <td className={cx(s.alignRight, s.num)}>{money(o.amountPaid, o.currency)}</td>
                        <td className={cx(s.alignRight, s.num)}>{money(o.balance, o.currency)}</td>
                        <td>
                          <Pill tone={meta.tone}>{meta.label}</Pill>
                          {deadline && o.payment !== 'paid' ? <div className={s.cellSub}>Due {shortDate(deadline)}</div> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon="wallet" title="No quotations here" body="Approved quotations and their payments appear here." />
          )}
        </section>
      ) : null}
    </div>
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
  sub,
  empty,
  headers,
  rows,
  alignRight = [],
}: {
  title: string;
  sub?: string;
  empty: string;
  headers: string[];
  rows: ReactNode[][];
  alignRight?: number[];
}) {
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <h2 className={s.cardTitle}>{title}</h2>
          {sub ? <p className={s.cardSub}>{sub}</p> : null}
        </div>
        <span className={cx(s.small, s.muted)}>
          {rows.length} record{rows.length === 1 ? '' : 's'}
        </span>
      </div>
      {rows.length ? (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                {headers.map((h, i) => (
                  <th key={h} className={alignRight.includes(i) ? s.alignRight : undefined}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) => (
                    <td key={ci} className={alignRight.includes(ci) ? cx(s.alignRight, s.num) : undefined}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState icon="file" title={empty} />
      )}
    </section>
  );
}

function OrdersTable({ rows }: { rows: SupplierOrder[] }) {
  return (
    <SimpleTable
      title="Purchase orders in this period"
      empty="No purchase orders in this period."
      headers={['Received', 'Health facility', 'Order', 'Items', 'Stage', 'Quotation']}
      alignRight={[3, 5]}
      rows={rows.map((o) => [
        shortDate(o.receivedAt),
        <Strong key="f">{o.facility}</Strong>,
        o.ref,
        o.lines.length,
        <Pill key="s" tone={STAGE_META[o.stage].tone}>
          {STAGE_META[o.stage].short}
        </Pill>,
        o.invoice ? money(o.amount, o.currency) : '—',
      ])}
    />
  );
}
