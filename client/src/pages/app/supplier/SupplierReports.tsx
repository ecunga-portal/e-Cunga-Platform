import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { createPdf } from '../../../utils/buildPdf.ts';
import { buildExcelHeader, downloadAoAAsXlsx } from '../../../utils/downloadXlsx.ts';
import { ActionButton, Delta, EmptyState, Pagination, RowActions, usePaged, FilterSelect, Icon, PageHeader, Pill, Tabs, cx, toneClass, styles as s } from '../workspace/ui.tsx';
import {
  EXPIRY_WARNING_DAYS,
  MOVEMENT_META,
  PAYMENT_META,
  PERIOD_OPTIONS,
  STAGE_META,
  compactMoney,
  dateTime,
  daysToExpiry,
  fillBuckets,
  inRange,
  makeBuckets,
  money,
  periodRange,
  previousRange,
  shortDate,
  stockLevel,
  toInputDate,
  ts,
  type PaymentState,
  type PeriodKey,
  type SupplierOrder,
} from './supplierModel.ts';
import { useMovementWindow } from './SupplierInventory.tsx';
import { useOrderWindow } from './SupplierOrders.tsx';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

const BASE = '/app/supplier';

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function listNames(names: string[], max = 1) {
  if (names.length <= max) return names.join(' and ');
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

function ViewAction({ onClick }: { onClick: () => void }) {
  return (
    <RowActions>
      <ActionButton icon="eye" label="View" onClick={onClick} />
    </RowActions>
  );
}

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
  const { openOrder, orderWindow } = useOrderWindow();
  const { openMovement, movementWindow } = useMovementWindow();
  const open = { order: openOrder, movement: openMovement };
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
  const payPage = usePaged(payRows, 10, [payFilter, period]);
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
            label: 'Orders received',
            value: String(periodOrders.length),
            sub: <Delta current={periodOrders.length} previous={prevOrderCount} />,
            subText: `${prevOrderCount} in the previous period`,
          },
          { label: 'Quotations sent', value: String(quoted.length), subText: `${periodOrders.length - quoted.length} still to quote` },
          { label: 'Approved value', value: compactMoney(sum(approved, (o) => o.amount), currency), subText: `${approved.length} approved` },
          { label: 'Completed', value: String(completed.length) },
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
              o.invoice ? money(o.amount, o.currency) : 'Not quoted',
            ]),
            widths: [24, 44, 40, 14, 28, 32],
          },
        ],
      };
    }
    if (tab === 'cancellations') {
      return {
        kpis: [
          { label: 'Cancelled orders', value: String(cancelledOrders.length), subText: 'By the facility' },
          { label: 'Declined quotations', value: String(declinedQuotes.length) },
          { label: 'Value declined', value: compactMoney(sum(declinedQuotes, (o) => o.amount), currency), },
          {
            label: 'Cancellation rate',
            value: periodOrders.length ? `${Math.round((cancelled.length / periodOrders.length) * 100)}%` : '0%',
            subText: `${cancelled.length} of ${periodOrders.length} orders`,
          },
        ],
        tables: [
          {
            title: 'Cancelled purchase orders',
            headers: ['Date', 'Health facility', 'Order', 'Reason'],
            rows: cancelledOrders.map((o) => [shortDate(cancelDate(o)), o.facility, o.ref, o.cancelReason || 'No reason given']),
            widths: [24, 50, 40, 68],
          },
          {
            title: 'Declined quotations',
            headers: ['Date', 'Health facility', 'Quotation', 'Amount', 'Reason'],
            rows: declinedQuotes.map((o) => [shortDate(cancelDate(o)), o.facility, o.invoice?.reference || o.ref, money(o.amount, o.currency), o.cancelReason || 'No reason given']),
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
          { label: 'Stock in', value: String(ins.length), subText: `Across ${plural(new Set(ins.map((m) => m.listingId || m.name)).size, 'product')}` },
          { label: 'Stock out', value: String(outs.length), subText: `Across ${plural(new Set(outs.map((m) => m.listingId || m.name)).size, 'product')}` },
          { label: 'New products', value: String(created.length) },
          { label: 'All movements', value: String(periodMovements.length), subText: 'With detail changes' },
        ],
        tables: [
          {
            title: 'Stock movement register',
            headers: ['Date & time', 'Product', 'Movement', 'Quantity', 'Balance', 'Reason', 'By'],
            rows: periodMovements.map((m) => [
              dateTime(m.at),
              m.name,
              MOVEMENT_META[m.kind].label,
              m.delta ? `${m.delta > 0 ? '+' : '-'}${Math.abs(m.delta)} ${m.unit}` : 'No change',
              m.quantityAfter != null ? `${m.quantityAfter} ${m.unit}` : 'Not recorded',
              m.reason || MOVEMENT_META[m.kind].label,
              m.actor || 'Not recorded',
            ]),
            widths: [28, 38, 24, 22, 22, 30, 18],
          },
        ],
      };
    }
    return {
      kpis: [
        {
          label: 'Paid',
          value: compactMoney(sum(payGroups.paid, (o) => o.amount), currency),
          subText: payGroups.paid.length ? `${plural(payGroups.paid.length, 'quotation')} paid in full` : 'None paid in full yet',
        },
        {
          label: 'Partially paid',
          value: compactMoney(sum(payGroups.partial, (o) => o.amountPaid), currency),
          subText: payGroups.partial.length
            ? `${compactMoney(sum(payGroups.partial, (o) => o.balance), currency)} still due on ${plural(payGroups.partial.length, 'quotation')}`
            : 'None part paid',
        },
        {
          label: 'Unpaid',
          value: compactMoney(sum(payGroups.unpaid, (o) => o.balance || o.amount), currency),
          subText: payGroups.unpaid.length ? plural(payGroups.unpaid.length, 'quotation') : 'None unpaid',
        },
        { label: 'Still to collect', value: compactMoney(sum(payable, (o) => o.balance), currency), subText: plural(payable.filter((o) => o.balance > 0).length, 'quotation') },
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
  }, [tab, periodOrders, prevOrderCount, cancelled, cancelledOrders, declinedQuotes, periodMovements, payGroups, payable, payRows, payFilter, currency]);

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
  const nowTs = Date.now();
  const currentIdx = buckets.findIndex((b) => nowTs >= b.start && nowTs <= b.end);
  /* The accent goes on a bar with data: the current one if it has any, else the latest busy one. */
  const focusIdx = currentIdx >= 0 && buckets[currentIdx].count > 0 ? currentIdx : buckets.map((b) => b.count > 0).lastIndexOf(true);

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

      <Attention onOpenOrder={openOrder} />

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

      <dl className={s.rptStats} aria-label={`${tabTitle} summary`}>
        {report.kpis.map((k) => (
          <div key={k.label} className={s.rptStat}>
            <dt className={s.rptStatLabel}>{k.label}</dt>
            <dd className={s.rptStatValue}>{k.value}</dd>
            {k.sub || k.subText ? <dd className={s.rptStatSub}>{k.sub ?? k.subText}</dd> : null}
          </div>
        ))}
      </dl>

      {tab === 'orders' ? (
        <>
          <ReportPanel title="Orders over time" meta={range.label}>
            {periodOrders.length ? (
              <div className={s.rptChart}>
                <div className={s.bars} role="img" aria-label={`Orders per ${period === 'today' ? 'two hours' : period === 'year' ? 'month' : 'day'}`}>
                  {buckets.map((b, i) => (
                    <div
                      key={`${b.label}-${i}`}
                      className={cx(s.barCol, i === focusIdx && s.barFocus, b.start > nowTs && s.barFuture)}
                      title={`${b.label}: ${b.count} order${b.count === 1 ? '' : 's'}`}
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
              <EmptyState icon="chart" title="No orders in this period" body="Try a longer period" />
            )}
          </ReportPanel>
          <OrdersTable rows={periodOrders} onOpen={openOrder} />
        </>
      ) : null}

      {tab === 'cancellations' ? (
        <>
          <SimpleTable
            title="Cancelled orders"
            empty="No cancelled orders in this period"
            headers={['Date', 'Health facility', 'Order', 'Reason']}
            rows={cancelledOrders.map((o) => [shortDate(cancelDate(o)), <Strong key="f">{o.facility}</Strong>, <Ref key="r">{o.ref}</Ref>, o.cancelReason || <Muted key="r">No reason given</Muted>])}
            actions={cancelledOrders.map((o) => <ViewAction key={o.id} onClick={() => open.order(o.id)} />)}
          />
          <SimpleTable
            title="Declined quotations"
            empty="No declined quotations in this period"
            headers={['Date', 'Health facility', 'Quotation', 'Amount', 'Reason']}
            alignRight={[3]}
            rows={declinedQuotes.map((o) => [
              shortDate(cancelDate(o)),
              <Strong key="f">{o.facility}</Strong>,
              <Ref key="q">{o.invoice?.reference || o.ref}</Ref>,
              money(o.amount, o.currency),
              o.cancelReason || <Muted key="r">No reason given</Muted>,
            ])}
            actions={declinedQuotes.map((o) => <ViewAction key={o.id} onClick={() => open.order(o.id)} />)}
          />
        </>
      ) : null}

      {tab === 'movements' ? (
        <SimpleTable
          title="Stock movements"
          empty="No stock movements in this period"
          headers={['Date & time', 'Product', 'Movement', 'Quantity', 'Balance after']}
          alignRight={[3, 4]}
          rows={periodMovements.map((m) => [
            dateTime(m.at),
            <div key="n">
              <div className={s.cellTitle}>{m.name}</div>
              <div className={s.cellSub}>{[m.reason, m.actor].filter(Boolean).join(' · ') || MOVEMENT_META[m.kind].label}</div>
            </div>,
            <Pill key="k" tone={MOVEMENT_META[m.kind].tone}>
              {MOVEMENT_META[m.kind].label}
            </Pill>,
            m.delta ? `${m.delta > 0 ? '+' : '−'}${Math.abs(m.delta).toLocaleString()} ${m.unit}` : <Muted key="q">No change</Muted>,
            m.quantityAfter != null ? `${m.quantityAfter.toLocaleString()} ${m.unit}` : <Muted key="b">Not recorded</Muted>,
          ])}
          actions={periodMovements.map((m) => <ViewAction key={m.id} onClick={() => open.movement(m.id)} />)}
        />
      ) : null}

      {tab === 'payments' ? (
        <ReportPanel
          title="Approved quotations"
          meta={
            <FilterSelect<'all' | PaymentState>
              label="Status"
              value={payFilter}
              onChange={setPayFilter}
              options={[
                { value: 'all', label: 'All', hint: payable.length },
                { value: 'paid', label: 'Paid', hint: payGroups.paid.length },
                { value: 'partial', label: 'Partial', hint: payGroups.partial.length },
                { value: 'unpaid', label: 'Unpaid', hint: payGroups.unpaid.length },
              ]}
            />
          }
        >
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
                    <th className={s.actionsHead}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {payPage.items.map((o) => {
                    const meta = PAYMENT_META[o.payment as PaymentState];
                    const deadline = o.invoice?.paymentDeadline || o.invoice?.dueDate;
                    return (
                      <tr key={o.id}>
                        <td>
                          <div className={cx(s.cellTitle, s.ref)}>{o.invoice?.reference || o.ref}</div>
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
                        <td className={s.actionsCell}>
                          <ViewAction onClick={() => open.order(o.id)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
          {payRows.length ? (
            <Pagination {...payPage} noun="quotation" />
          ) : (
            <EmptyState icon="wallet" title="No quotations here" body="Approved quotations show here with their payments" />
          )}
        </ReportPanel>
      ) : null}

      {orderWindow}
      {movementWindow}
    </div>
  );
}

/** What needs doing now, moved here from the dashboard: an invoice to attach, low stock, lots about to expire. */
function Attention({ onOpenOrder }: { onOpenOrder: (id: string) => void }) {
  const { orders, catalog } = useSupplierWorkspace();
  const navigate = useNavigate();
  const invoiceDue = orders.filter((o) => o.stage === 'approved');
  const low = catalog.filter((c) => stockLevel(c) !== 'ok');
  const expiring = catalog.filter((c) => {
    const days = daysToExpiry(c);
    return days != null && days <= EXPIRY_WARNING_DAYS;
  });

  const cards: { key: string; tone: 'bad' | 'warn'; icon: 'receipt' | 'box' | 'calendar'; title: string; text: string; action: string; onClick: () => void }[] = [];
  if (invoiceDue.length)
    cards.push({
      key: 'invoice',
      tone: 'warn',
      icon: 'receipt',
      title: `${plural(invoiceDue.length, 'invoice')} to attach`,
      text: `${invoiceDue[0].facility}, ${compactMoney(invoiceDue[0].amount, invoiceDue[0].currency)}`,
      action: 'Attach it',
      onClick: () => onOpenOrder(invoiceDue[0].id),
    });
  if (low.length)
    cards.push({
      key: 'low',
      tone: 'bad',
      icon: 'box',
      title: `${plural(low.length, 'product')} low or out`,
      text: listNames(low.map((c) => c.name)),
      action: 'See stock',
      onClick: () => navigate(`${BASE}/inventory`),
    });
  if (expiring.length)
    cards.push({
      key: 'exp',
      tone: 'warn',
      icon: 'calendar',
      title: `${plural(expiring.length, 'lot')} expiring soon`,
      text: listNames(expiring.map((c) => c.name)),
      action: 'See dates',
      onClick: () => navigate(`${BASE}/inventory`),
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

function Ref({ children }: { children: ReactNode }) {
  return <span className={s.ref}>{children}</span>;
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
  /** One cell per row, shown in a trailing Actions column. */
  actions?: ReactNode[];
}) {
  /* Page over row indexes so the Actions cells stay aligned with their rows. */
  const indexes = useMemo(() => rows.map((_, i) => i), [rows]);
  const paged = usePaged(indexes, 10, [title, rows.length]);
  /* Nothing in the period: one line with the title and a note, no empty box. */
  if (!rows.length) {
    return (
      <section className={cx(s.ordPanel, s.rptPanel)}>
        <div className={cx(s.prdPanelHead, s.panelLine)}>
          <h2 className={s.panelTitle}>{title}</h2>
          <span className={s.panelLineNote}>{empty}</span>
        </div>
      </section>
    );
  }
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

function OrdersTable({ rows, onOpen }: { rows: SupplierOrder[]; onOpen: (id: string) => void }) {
  return (
    <SimpleTable
      title="Purchase orders"
      empty="No purchase orders in this period"
      headers={['Received', 'Health facility', 'Order', 'Items', 'Stage', 'Quotation']}
      alignRight={[3, 5]}
      rows={rows.map((o) => [
        shortDate(o.receivedAt),
        <Strong key="f">{o.facility}</Strong>,
        <Ref key="r">{o.ref}</Ref>,
        o.lines.length,
        <Pill key="s" tone={STAGE_META[o.stage].tone}>
          {STAGE_META[o.stage].short}
        </Pill>,
        o.invoice ? money(o.amount, o.currency) : <Muted key="q">Not quoted</Muted>,
      ])}
      actions={rows.map((o) => <ViewAction key={o.id} onClick={() => onOpen(o.id)} />)}
    />
  );
}
