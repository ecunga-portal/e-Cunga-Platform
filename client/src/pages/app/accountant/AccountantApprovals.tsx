/* Quotations the clerk accepted, waiting for the accountant to approve or reject them. */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { EmptyState, FilterSelect, Icon, PageHeader, Pagination, Tabs, styles as s, usePaged } from '../workspace/ui.tsx';
import { byWaiting, compactMoney, plural, ts } from './accountantModel.ts';
import { BillTable, billMatches } from './BillTable.tsx';
import { useBillWindow } from './useBillWindow.tsx';
import { useAccountantWorkspace } from './useAccountantWorkspace.ts';

type Tab = 'review' | 'rejected';

export default function AccountantApprovals() {
  const { bills, currency } = useAccountantWorkspace();
  const { openBill, billWindow } = useBillWindow();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [supplier, setSupplier] = useState('all');
  const tab: Tab = params.get('tab') === 'rejected' ? 'rejected' : 'review';

  function setTab(next: Tab) {
    const p = new URLSearchParams(params);
    if (next === 'review') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  const toReview = useMemo(() => bills.filter((b) => b.stage === 'review').sort(byWaiting), [bills]);
  const rejected = useMemo(() => bills.filter((b) => b.stage === 'rejected').sort((x, y) => ts(y.updatedAt) - ts(x.updatedAt)), [bills]);
  const base = tab === 'review' ? toReview : rejected;
  const supplierNames = useMemo(() => [...new Set(base.map((b) => b.supplierName))].sort(), [base]);

  const visible = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return base.filter((b) => (supplier === 'all' || b.supplierName === supplier) && billMatches(b, needles));
  }, [base, supplier, query, shellQuery]);
  const paged = usePaged(visible, 10, [tab, supplier, query, shellQuery]);
  const total = visible.reduce((sum, b) => sum + b.amount, 0);
  const searching = Boolean(query.trim() || shellQuery.trim()) || supplier !== 'all';

  return (
    <div className={s.page}>
      <PageHeader title="Approvals" subtitle="Quotations the clerk accepted, waiting for your approval" />

      <section className={s.ordPanel}>
        <div className={s.panelTabs}>
          <Tabs<Tab>
            items={[
              { key: 'review', label: 'To approve', count: toReview.length },
              { key: 'rejected', label: 'Rejected', count: rejected.length },
            ]}
            value={tab}
            onChange={setTab}
            label="Approvals"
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
              aria-label="Search quotations"
            />
          </div>
          <FilterSelect
            label="Supplier"
            value={supplier}
            onChange={setSupplier}
            options={[{ value: 'all', label: 'All suppliers' }, ...supplierNames.map((n) => ({ value: n, label: n }))]}
          />
          <span className={s.ordCount}>
            {plural(visible.length, 'quotation')}
            {visible.length ? ` · ${compactMoney(total, currency)}` : ''}
            {searching ? (
              <button
                type="button"
                className={s.ordClear}
                onClick={() => {
                  setQuery('');
                  setSupplier('all');
                }}
              >
                Clear
              </button>
            ) : null}
          </span>
        </div>

        {visible.length ? (
          <>
            <BillTable bills={paged.items} view={tab === 'review' ? 'review' : 'all'} onOpen={openBill} />
            <Pagination {...paged} noun="quotation" />
          </>
        ) : (
          <EmptyState
            icon={searching ? 'search' : tab === 'review' ? 'checkCircle' : 'file'}
            title={searching ? 'No quotations match your search' : tab === 'review' ? 'Nothing to approve' : 'No rejected quotations'}
            body={
              searching
                ? 'Try another supplier, reference or item.'
                : tab === 'review'
                  ? 'Quotations show here once the clerk accepts them.'
                  : 'Quotations you reject show here with your reason.'
            }
          />
        )}
      </section>

      {billWindow}
    </div>
  );
}
