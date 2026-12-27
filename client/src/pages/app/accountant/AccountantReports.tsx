/* Finance reports: what was spent, what is still owed (with its age) and every payment made. */
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { createPdf } from '../../../utils/buildPdf.ts';
import { buildExcelHeader, downloadAoAAsXlsx } from '../../../utils/downloadXlsx.ts';
import { ActionButton, Delta, EmptyState, FilterSelect, Icon, PageHeader, Pagination, RowActions, Tabs, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import {
  OWED_STAGES,
  PERIOD_OPTIONS,
  byUrgency,
  compactMoney,
  daysUntilDue,
  dueState,
  dueText,
  fillBuckets,
  inRange,
  makeBuckets,
  methodLabel,
  money,
  periodRange,
  plural,
  previousRange,
  shortDate,
  toInputDate,
  ts,
  type Bill,
  type PeriodKey,
} from './accountantModel.ts';
import { useBillWindow } from './useBillWindow.tsx';
import { useAccountantWorkspace } from './useAccountantWorkspace.ts';
import { RunningLine, ShareRing } from '../workspace/charts.tsx';
import ch from '../workspace/charts.module.css';

type ReportTab = 'spending' | 'payables' | 'payments';

const TABS: { key: ReportTab; label: string }[] = [
  { key: 'spending', label: 'Spending' },
  { key: 'payables', label: 'What you owe' },
  { key: 'payments', label: 'Payments made' },
];

function isReportTab(v: string | null): v is ReportTab {
  return !!v && TABS.some((t) => t.key === v);
}

interface Kpi {
  label: string;
  value: string;
  sub?: ReactNode;
  subText?: string;
}

interface ReportTable {
  title: string;
  headers: string[];
  rows: (string | number)[][];
  /** Column widths in the PDF, in mm (they add up to about 182). */
  widths: number[];
  alignRight: number[];
  /** The column shown in bold (the supplier, usually). */
  titleCol?: number;
  /** The bill each row opens, when rows are bills or payments. */
  billIds?: string[];
  empty: string;
}

/** Age of an unpaid bill, counted from the day the supplier's invoice arrived (classic payables aging). */
const AGING = [
  { label: '0–30 days', min: 0, max: 30 },
  { label: '31–60 days', min: 31, max: 60 },
  { label: '61–90 days', min: 61, max: 90 },
  { label: 'Over 90 days', min: 91, max: Infinity },
];

function ageDays(b: Bill, now = Date.now()) {
  const t = ts(b.issuedAt);
  return t ? Math.max(0, Math.floor((now - t) / 86400000)) : 0;
}

const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '—');

/** Each aging column warms with age: neutral, then amber, then red. */
const AGE_CLASS = [ch.age0, ch.age1, ch.age2, ch.age3];

export default function AccountantReports() {
  const { bills, payments, currency, companyName, state, user } = useAccountantWorkspace();
  const { showFlash } = useFlash();
  const { openBill, billWindow } = useBillWindow();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab: ReportTab = isReportTab(tabParam) ? tabParam : 'spending';
  const [period, setPeriod] = useState<PeriodKey>('month');
  const today = new Date();
  const [from, setFrom] = useState(toInputDate(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(toInputDate(today));
  const [exporting, setExporting] = useState(false);

  const range = useMemo(() => periodRange(period, from, to), [period, from, to]);
  const prev = useMemo(() => previousRange(range), [range]);
  const asOfToday = tab === 'payables';

  function setTab(next: ReportTab) {
    const p = new URLSearchParams(params);
    if (next === 'spending') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  /* ── Spending ── */
  const spent = useMemo(() => bills.filter((b) => b.stage !== 'review' && b.stage !== 'rejected' && inRange(b.issuedAt, range)), [bills, range]);
  const paidIn = useMemo(() => payments.filter((p) => inRange(p.at, range)), [payments, range]);
  const paidPrev = useMemo(() => payments.filter((p) => inRange(p.at, prev)).reduce((a, p) => a + p.amount, 0), [payments, prev]);
  const buckets = useMemo(() => fillBuckets(makeBuckets(range, period), paidIn, (p) => p.at, (p) => p.amount), [range, period, paidIn]);
  const prevBuckets = useMemo(
    () => fillBuckets(makeBuckets(prev, period), payments.filter((p) => inRange(p.at, prev)), (p) => p.at, (p) => p.amount),
    [prev, period, payments]
  );
  const bySupplier = useMemo(() => {
    const m = new Map<string, { name: string; bills: number; value: number; paid: number; owed: number }>();
    spent.forEach((b) => {
      const row = m.get(b.supplierName) || { name: b.supplierName, bills: 0, value: 0, paid: 0, owed: 0 };
      row.bills += 1;
      row.value += b.amount;
      row.paid += b.amountPaid;
      row.owed += b.balance;
      m.set(b.supplierName, row);
    });
    return [...m.values()].sort((a, b) => b.value - a.value);
  }, [spent]);

  /* ── Payables, as of today ── */
  const owed = useMemo(() => bills.filter((b) => OWED_STAGES.includes(b.stage)).sort(byUrgency), [bills]);
  const aging = useMemo(
    () =>
      AGING.map((band) => {
        const rows = owed.filter((b) => ageDays(b) >= band.min && ageDays(b) <= band.max);
        return { ...band, count: rows.length, value: rows.reduce((a, b) => a + b.balance, 0) };
      }),
    [owed]
  );

  const report = useMemo((): { kpis: Kpi[]; tables: ReportTable[] } => {
    if (tab === 'spending') {
      const value = spent.reduce((a, b) => a + b.amount, 0);
      const paid = paidIn.reduce((a, p) => a + p.amount, 0);
      const still = spent.reduce((a, b) => a + b.balance, 0);
      return {
        kpis: [
          { label: 'Approved spend', value: compactMoney(value, currency), subText: plural(spent.length, 'bill') },
          { label: 'Paid', value: compactMoney(paid, currency), sub: <Delta current={paid} previous={paidPrev} />, subText: `${plural(paidIn.length, 'payment')}` },
          { label: 'Still owed on these', value: compactMoney(still, currency), subText: value ? `${pct(still, value)} of approved spend` : 'Nothing approved yet' },
          { label: 'Average bill', value: spent.length ? compactMoney(value / spent.length, currency) : '—', subText: plural(bySupplier.length, 'supplier') },
        ],
        tables: [
          {
            title: 'Spend by supplier',
            headers: ['Supplier', 'Bills', 'Approved', 'Paid', 'Still owed', 'Share'],
            rows: bySupplier.map((r) => [r.name, r.bills, money(r.value, currency), money(r.paid, currency), money(r.owed, currency), pct(r.value, value)]),
            widths: [52, 16, 32, 30, 30, 22],
            alignRight: [1, 2, 3, 4, 5],
            empty: 'No bills approved in this period.',
          },
          {
            title: 'Bills in this period',
            headers: ['Received', 'Supplier', 'Bill', 'For', 'Amount', 'Still owed'],
            rows: [...spent].sort((a, b) => ts(b.issuedAt) - ts(a.issuedAt)).map((b) => [shortDate(b.issuedAt), b.supplierName, b.ref, b.title, money(b.amount, b.currency), money(b.balance, b.currency)]),
            widths: [22, 38, 28, 40, 28, 26],
            alignRight: [4, 5],
            titleCol: 1,
            billIds: [...spent].sort((a, b) => ts(b.issuedAt) - ts(a.issuedAt)).map((b) => b.id),
            empty: 'No bills approved in this period.',
          },
        ],
      };
    }
    if (tab === 'payables') {
      const total = owed.reduce((a, b) => a + b.balance, 0);
      const late = owed.filter((b) => dueState(b) === 'late');
      const soon = owed.filter((b) => dueState(b) === 'soon');
      const credit = owed.filter((b) => b.stage === 'credit');
      return {
        kpis: [
          { label: 'Still to pay', value: compactMoney(total, currency), subText: plural(owed.length, 'bill') },
          { label: 'Late', value: compactMoney(late.reduce((a, b) => a + b.balance, 0), currency), subText: late.length ? plural(late.length, 'bill') : 'Nothing late' },
          { label: 'Due in 7 days', value: compactMoney(soon.reduce((a, b) => a + b.balance, 0), currency), subText: soon.length ? plural(soon.length, 'bill') : 'Nothing due' },
          { label: 'On credit', value: compactMoney(credit.reduce((a, b) => a + b.balance, 0), currency), subText: plural(credit.length, 'bill') },
        ],
        tables: [
          {
            title: 'Unpaid bills',
            headers: ['Supplier', 'Bill', 'Received', 'Age', 'Pay by', 'Still to pay'],
            rows: owed.map((b) => [b.supplierName, b.ref, shortDate(b.issuedAt), plural(ageDays(b), 'day'), b.dueAt ? `${shortDate(b.dueAt)} · ${dueText(b)}` : 'No date set', money(b.balance, b.currency)]),
            widths: [40, 28, 24, 20, 40, 30],
            alignRight: [3, 5],
            billIds: owed.map((b) => b.id),
            empty: 'Nothing is owed. Every approved bill is paid.',
          },
        ],
      };
    }
    const paid = paidIn.reduce((a, p) => a + p.amount, 0);
    const noProof = paidIn.filter((p) => !p.proof).length;
    const byMethod = new Map<string, number>();
    paidIn.forEach((p) => byMethod.set(p.method || 'other', (byMethod.get(p.method || 'other') || 0) + p.amount));
    const topMethod = [...byMethod.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      kpis: [
        { label: 'Paid', value: compactMoney(paid, currency), sub: <Delta current={paid} previous={paidPrev} />, subText: '' },
        { label: 'Payments', value: String(paidIn.length), subText: plural(new Set(paidIn.map((p) => p.bill.supplierName)).size, 'supplier') },
        { label: 'Without proof', value: String(noProof), subText: noProof ? 'Add the bank slip on each bill' : 'Every payment has proof' },
        { label: 'Paid mostly by', value: topMethod ? methodLabel(topMethod[0]) || 'Other' : '—', subText: topMethod ? `${pct(topMethod[1], paid)} of the value` : 'No payments yet' },
      ],
      tables: [
        {
          title: 'Payments',
          headers: ['Date', 'Supplier', 'Bill', 'Paid by', 'Amount', 'Proof'],
          rows: paidIn.map((p) => [shortDate(p.at), p.bill.supplierName, p.bill.ref, methodLabel(p.method) || '—', money(p.amount, p.bill.currency), p.proof ? 'Attached' : 'Missing']),
          widths: [24, 44, 32, 30, 32, 20],
          alignRight: [4],
          titleCol: 1,
          billIds: paidIn.map((p) => p.bill.id),
          empty: 'No payments in this period.',
        },
      ],
    };
  }, [tab, spent, paidIn, paidPrev, bySupplier, owed, currency]);

  const tabTitle = TABS.find((t) => t.key === tab)?.label || 'Report';
  const periodLabel = asOfToday ? `As of ${shortDate(new Date().toISOString())}` : range.label;
  const fileName = `${tab}-report-${toInputDate(new Date())}`;

  function exportExcel() {
    const aoa: (string | number)[][] = [...buildExcelHeader({ title: `${tabTitle} report`, companyName, period: periodLabel })];
    aoa.push(['Summary']);
    report.kpis.forEach((k) => aoa.push([k.label, k.value, k.subText || '']));
    if (tab === 'payables') {
      aoa.push([], ['Age of unpaid bills'], ['Age', 'Bills', 'Still to pay']);
      aging.forEach((g) => aoa.push([g.label, g.count, g.value]));
    }
    report.tables.forEach((t) => aoa.push([], [t.title], t.headers, ...t.rows));
    downloadAoAAsXlsx(fileName, aoa, tabTitle.slice(0, 30));
  }

  async function exportPdf() {
    setExporting(true);
    try {
      const pdf = await createPdf({ title: `${tabTitle} report`, companyName, logoUrl: user?.logoUrl || state.company?.logoUrl, period: periodLabel });
      pdf.kpiRow(report.kpis.map((k) => ({ label: k.label, value: k.value, sub: k.subText })));
      if (tab === 'payables') {
        pdf.section('Age of unpaid bills');
        pdf.table(['Age', 'Bills', 'Still to pay'], aging.map((g) => [g.label, g.count, money(g.value, currency)]), { colWidths: [80, 40, 62] });
      }
      report.tables.forEach((t) => {
        pdf.section(t.title, { count: t.rows.length });
        if (t.rows.length) pdf.table(t.headers, t.rows, { colWidths: t.widths });
        else pdf.para(t.empty);
      });
      pdf.save(fileName);
    } catch {
      showFlash('Could not make the PDF. Try again.', 'error');
    } finally {
      setExporting(false);
    }
  }

  const owedTotal = aging.reduce((a, g) => a + g.value, 0);
  const fmt = (n: number) => money(n, currency);
  const fmtShort = (n: number) => compactMoney(n, currency);

  return (
    <div className={s.page}>
      <PageHeader
        title="Reports"
        subtitle={periodLabel}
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
        {asOfToday ? null : (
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
        )}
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

      {tab === 'spending' ? (
        <>
          <ReportPanel title="Paid over time" meta="Running total">
            {paidIn.length || paidPrev ? (
              <RunningLine
                buckets={buckets}
                previous={prevBuckets}
                now={Date.now()}
                format={fmt}
                formatShort={fmtShort}
                periodName={PERIOD_OPTIONS.find((p) => p.key === period)?.label || 'This period'}
              />
            ) : (
              <EmptyState icon="chart" title="No payments in this period" body="Try a longer period" />
            )}
          </ReportPanel>
          {bySupplier.length ? (
            <ReportPanel title="Share of spend" meta={plural(bySupplier.length, 'supplier')}>
              <ShareRing
                items={bySupplier.map((r) => ({ key: r.name, name: r.name, value: r.value }))}
                format={fmt}
                formatShort={fmtShort}
                caption="approved"
                label="Share of spend"
                limit={5}
              />
            </ReportPanel>
          ) : null}
        </>
      ) : null}

      {tab === 'payables' ? (
        <ReportPanel title="Age of unpaid bills" meta="From the day the invoice arrived">
          {owed.length ? (
            <dl className={ch.aging}>
              {aging.map((g, i) => (
                <div key={g.label} className={cx(ch.age, AGE_CLASS[i], g.value > 0 ? ch.ageHas : ch.ageEmpty)}>
                  <dt className={ch.ageLabel}>
                    <span className={ch.ageDot} aria-hidden="true" />
                    {g.label}
                  </dt>
                  <dd className={ch.ageValue}>{fmtShort(g.value)}</dd>
                  <dd className={ch.ageSub}>
                    {plural(g.count, 'bill')} · {pct(g.value, owedTotal)}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <EmptyState icon="checkCircle" title="Nothing is owed" body="Every approved bill is paid." />
          )}
        </ReportPanel>
      ) : null}

      {report.tables.map((t) => (
        <SimpleTable key={`${tab}-${t.title}`} table={t} onOpen={openBill} highlightLate={tab === 'payables' ? owed : undefined} />
      ))}

      {billWindow}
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

function SimpleTable({ table: t, onOpen, highlightLate }: { table: ReportTable; onOpen: (id: string) => void; highlightLate?: Bill[] }) {
  const indexes = useMemo(() => t.rows.map((_, i) => i), [t.rows]);
  const paged = usePaged(indexes, 15, [t.title, t.rows.length]);
  return (
    <ReportPanel title={t.title} meta={plural(t.rows.length, 'record')}>
      {t.rows.length ? (
        <>
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  {t.headers.map((h, i) => (
                    <th key={h} className={t.alignRight.includes(i) ? s.alignRight : undefined}>
                      {h}
                    </th>
                  ))}
                  {t.billIds ? <th className={s.actionsHead}>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {paged.items.map((ri) => {
                  const late = highlightLate && (daysUntilDue(highlightLate[ri]) ?? 0) < 0;
                  return (
                    <tr key={ri}>
                      {t.rows[ri].map((c, ci) => (
                        <td key={ci} className={cx(t.alignRight.includes(ci) && cx(s.alignRight, s.num), ci === (t.titleCol ?? 0) && s.cellTitle, late && ci === 4 && s.prdBad)}>
                          {c}
                        </td>
                      ))}
                      {t.billIds ? (
                        <td className={s.actionsCell}>
                          <RowActions>
                            <ActionButton icon="eye" label="View" onClick={() => onOpen(t.billIds![ri])} />
                          </RowActions>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination {...paged} noun="record" />
        </>
      ) : (
        <EmptyState icon="file" title={t.empty} />
      )}
    </ReportPanel>
  );
}
