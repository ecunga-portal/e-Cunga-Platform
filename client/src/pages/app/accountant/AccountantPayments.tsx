/* Approved bills: what is still owed (most urgent first), what is on credit, and what is paid. */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { buildExcelHeader, downloadAoAAsXlsx, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import { EmptyState, FilterSelect, Icon, PageHeader, Pagination, Tabs, styles as s, usePaged } from '../workspace/ui.tsx';
import {
  OWED_STAGES,
  STAGE_META,
  byUrgency,
  compactMoney,
  dueState,
  dueText,
  methodLabel,
  plural,
  shortDate,
  ts,
  type Bill,
} from './accountantModel.ts';
import { BillTable, billMatches, type BillView } from './BillTable.tsx';
import { useBillWindow } from './useBillWindow.tsx';
import { useAccountantWorkspace } from './useAccountantWorkspace.ts';

type Tab = 'owed' | 'credit' | 'paid' | 'all';
type DueFilter = 'all' | 'late' | 'week';

const TAB_LABEL: Record<Tab, string> = { owed: 'Still to pay', credit: 'On credit', paid: 'Paid', all: 'All bills' };

function isTab(v: string | null): v is Tab {
  return v === 'owed' || v === 'credit' || v === 'paid' || v === 'all';
}

function inTab(b: Bill, tab: Tab) {
  if (b.stage === 'review') return false;
  if (tab === 'owed') return OWED_STAGES.includes(b.stage);
  if (tab === 'credit') return b.stage === 'credit';
  if (tab === 'paid') return b.stage === 'paid';
  return true;
}

export default function AccountantPayments() {
  const { bills, currency, companyName } = useAccountantWorkspace();
  const { openBill, billWindow } = useBillWindow();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [supplier, setSupplier] = useState(() => params.get('supplier') || 'all');
  const [due, setDue] = useState<DueFilter>(() => (params.get('due') === 'late' ? 'late' : params.get('due') === 'week' ? 'week' : 'all'));
  const raw = params.get('tab');
  const tab: Tab = isTab(raw) ? raw : 'owed';
  const owedView = tab === 'owed' || tab === 'credit';

  function setTab(next: Tab) {
    const p = new URLSearchParams(params);
    if (next === 'owed') p.delete('tab');
    else p.set('tab', next);
    p.delete('due');
    setParams(p, { replace: true });
    setDue('all');
  }

  const counts = useMemo(
    () => Object.fromEntries((Object.keys(TAB_LABEL) as Tab[]).map((t) => [t, bills.filter((b) => inTab(b, t)).length])) as Record<Tab, number>,
    [bills]
  );
  const base = useMemo(() => {
    const rows = bills.filter((b) => inTab(b, tab));
    if (owedView) return rows.sort(byUrgency);
    if (tab === 'paid') return rows.sort((x, y) => ts(y.paidAt) - ts(x.paidAt));
    return rows;
  }, [bills, tab, owedView]);
  const supplierNames = useMemo(() => [...new Set(base.map((b) => b.supplierName))].sort(), [base]);

  const visible = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return base.filter((b) => {
      if (supplier !== 'all' && b.supplierName !== supplier) return false;
      if (owedView && due === 'late' && dueState(b) !== 'late') return false;
      if (owedView && due === 'week' && !['late', 'soon'].includes(dueState(b))) return false;
      return billMatches(b, needles);
    });
  }, [base, supplier, due, owedView, query, shellQuery]);

  const paged = usePaged(visible, 10, [tab, supplier, due, query, shellQuery]);
  const filtered = Boolean(query.trim()) || supplier !== 'all' || due !== 'all';
  const sum = visible.reduce((acc, b) => acc + (owedView ? b.balance : tab === 'paid' ? b.amountPaid : b.amount), 0);
  const view: BillView = owedView ? 'owed' : tab === 'paid' ? 'paid' : 'all';

  function exportList() {
    const aoa: XlsxCell[][] = [
      ...buildExcelHeader({ title: 'Payments', companyName, period: TAB_LABEL[tab] }),
      ['Supplier', 'Bill', 'Request', 'For', 'Status', 'Bill total', 'Paid', 'Still to pay', 'Currency', 'Received', 'Pay by', 'Paid on', 'Paid by'],
      ...visible.map((b) => [
        b.supplierName,
        b.ref,
        b.reqRef,
        b.title,
        STAGE_META[b.stage].label,
        b.amount,
        b.amountPaid,
        b.balance,
        b.currency,
        shortDate(b.issuedAt),
        b.dueAt ? `${shortDate(b.dueAt)} (${dueText(b)})` : '',
        b.stage === 'paid' && b.paidAt ? shortDate(b.paidAt) : '',
        methodLabel(b.method),
      ]),
    ];
    downloadAoAAsXlsx(`payments-${tab}-${new Date().toISOString().slice(0, 10)}`, aoa, 'Payments');
  }

  return (
    <div className={s.page}>
      <PageHeader
        title="Payments"
        subtitle="Approved bills, from the most urgent to pay to the ones already paid"
        actions={
          <button type="button" className={s.btn} onClick={exportList} disabled={!visible.length}>
            <Icon name="download" size={17} /> Export to Excel
          </button>
        }
      />

      <section className={s.ordPanel}>
        <div className={s.panelTabs}>
          <Tabs<Tab>
            items={(Object.keys(TAB_LABEL) as Tab[]).map((t) => ({ key: t, label: TAB_LABEL[t], count: counts[t] }))}
            value={tab}
            onChange={setTab}
            label="Bills"
          />
        </div>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input
              type="search"
              placeholder="Search supplier, reference or item"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search bills"
            />
          </div>
          <FilterSelect
            label="Supplier"
            value={supplier}
            onChange={setSupplier}
            options={[{ value: 'all', label: 'All suppliers' }, ...supplierNames.map((n) => ({ value: n, label: n }))]}
          />
          {owedView ? (
            <FilterSelect<DueFilter>
              label="Pay by"
              value={due}
              onChange={setDue}
              options={[
                { value: 'all', label: 'Any date' },
                { value: 'late', label: 'Late' },
                { value: 'week', label: 'Late or this week' },
              ]}
            />
          ) : null}
          <span className={s.ordCount}>
            {plural(visible.length, 'bill')}
            {visible.length ? ` · ${compactMoney(sum, currency)}${owedView ? ' to pay' : tab === 'paid' ? ' paid' : ''}` : ''}
            {filtered ? (
              <button
                type="button"
                className={s.ordClear}
                onClick={() => {
                  setQuery('');
                  setSupplier('all');
                  setDue('all');
                }}
              >
                Clear
              </button>
            ) : null}
          </span>
        </div>

        {visible.length ? (
          <>
            <BillTable bills={paged.items} view={view} onOpen={openBill} />
            <Pagination {...paged} noun="bill" />
          </>
        ) : (
          <EmptyState
            icon={filtered ? 'search' : owedView ? 'checkCircle' : 'wallet'}
            title={filtered ? 'No bills match' : owedView ? (tab === 'credit' ? 'Nothing on credit' : 'Nothing left to pay') : 'No bills here yet'}
            body={filtered ? 'Try another supplier, date or search.' : owedView ? 'Bills show here once you approve their quotation.' : 'Paid bills show here.'}
          />
        )}
      </section>

      {billWindow}
    </div>
  );
}
