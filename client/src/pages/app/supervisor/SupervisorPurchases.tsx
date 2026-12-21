import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { downloadAoAAsXlsx, buildExcelHeader, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import { EmptyState, FilterSelect, Icon, PageHeader, Pagination, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import { STAGE_META, plural, shortDate, ts, type Purchase, type PurchaseStage } from './supervisorModel.ts';
import PurchaseDetail from './PurchaseDetail.tsx';
import { PurchaseListHead, PurchaseRow } from './PurchaseRow.tsx';
import { useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

/** Everything after your approval. Requests still waiting for you live in Approvals. */
type StageFilter = 'all' | 'open' | Exclude<PurchaseStage, 'review' | 'rejected'>;

const STAGE_FILTERS: { value: StageFilter; label: string }[] = [
  { value: 'open', label: 'In progress' },
  { value: 'quoting', label: STAGE_META.quoting.label },
  { value: 'quoted', label: STAGE_META.quoted.label },
  { value: 'invoicing', label: STAGE_META.invoicing.label },
  { value: 'payment', label: STAGE_META.payment.label },
  { value: 'done', label: STAGE_META.done.label },
  { value: 'cancelled', label: STAGE_META.cancelled.label },
  { value: 'all', label: 'All purchases' },
];

const OPEN: PurchaseStage[] = ['quoting', 'quoted', 'invoicing', 'payment'];

const CARDS: { key: StageFilter; label: string; hint: string; dark?: boolean }[] = [
  { key: 'quoting', label: 'Waiting for a quotation', hint: 'With the supplier or clerk' },
  { key: 'invoicing', label: 'Waiting for the invoice', hint: 'Quotation accepted' },
  { key: 'payment', label: 'Waiting for payment', hint: 'With the accountant', dark: true },
  { key: 'done', label: 'Completed', hint: 'Paid and closed' },
];

function isStageFilter(v: string | null): v is StageFilter {
  return !!v && STAGE_FILTERS.some((f) => f.value === v);
}

function matches(p: Purchase, f: StageFilter) {
  if (p.stage === 'review' || p.stage === 'rejected') return false;
  if (f === 'all') return true;
  if (f === 'open') return OPEN.includes(p.stage);
  if (f === 'quoting') return p.stage === 'quoting' || p.stage === 'quoted';
  return p.stage === f;
}

export default function SupervisorPurchases() {
  const { purchases, companyName } = useSupervisorWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [supplier, setSupplier] = useState(() => params.get('supplier') || 'all');

  const raw = params.get('stage');
  const stage: StageFilter = isStageFilter(raw) ? raw : 'open';
  const openId = params.get('request') || '';

  function setStage(next: StageFilter) {
    const p = new URLSearchParams(params);
    if (next === 'open') p.delete('stage');
    else p.set('stage', next);
    setParams(p, { replace: true });
  }

  function openPurchase(id: string) {
    const p = new URLSearchParams(params);
    p.set('request', id);
    setParams(p);
  }

  function closePurchase() {
    if (location.key !== 'default') {
      navigate(-1);
      return;
    }
    const p = new URLSearchParams(params);
    p.delete('request');
    setParams(p, { replace: true });
  }

  const selected = useMemo(() => purchases.find((p) => p.id === openId) || null, [purchases, openId]);
  const counts = useMemo(
    () => Object.fromEntries(STAGE_FILTERS.map((f) => [f.value, purchases.filter((p) => matches(p, f.value)).length])) as Record<StageFilter, number>,
    [purchases]
  );
  const supplierNames = useMemo(
    () => [...new Set(purchases.filter((p) => matches(p, 'all')).map((p) => p.supplierName || 'Outside supplier'))].sort(),
    [purchases]
  );

  const visible = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return purchases
      .filter((p) => matches(p, stage))
      .filter((p) => supplier === 'all' || (p.supplierName || 'Outside supplier') === supplier)
      .filter((p) => {
        if (!needles.length) return true;
        const hay = [p.title, p.ref, p.clerkName, p.supplierName, p.invoice?.reference, ...p.req.lines.map((l) => l.description)].join(' ').toLowerCase();
        return needles.every((n) => hay.includes(n));
      })
      .sort((a, b) => ts(b.updatedAt) - ts(a.updatedAt));
  }, [purchases, stage, supplier, query, shellQuery]);

  const paged = usePaged(visible, 10, [stage, supplier, query, shellQuery]);
  const searching = Boolean(query.trim() || shellQuery.trim());
  const filtered = stage !== 'open' || supplier !== 'all' || query.trim() !== '';

  function exportList() {
    const aoa: XlsxCell[][] = [
      ...buildExcelHeader({ title: 'Purchases', companyName, period: STAGE_FILTERS.find((f) => f.value === stage)?.label || '' }),
      ['Request', 'Title', 'Requested by', 'Supplier', 'Status', 'Value', 'Paid', 'Still due', 'Currency', 'Requested', 'Last update'],
      ...visible.map((p) => [
        p.ref,
        p.title,
        p.clerkName,
        p.supplierName || (p.external ? 'Outside supplier' : ''),
        STAGE_META[p.stage].label,
        p.amount,
        p.amountPaid,
        p.balance,
        p.currency,
        shortDate(p.requestedAt),
        shortDate(p.updatedAt),
      ]),
    ];
    downloadAoAAsXlsx(`purchases-${new Date().toISOString().slice(0, 10)}`, aoa, 'Purchases');
  }

  if (selected) {
    return <PurchaseDetail key={selected.id} purchase={selected} backLabel="Purchases" onBack={closePurchase} />;
  }

  return (
    <div className={s.page}>
      <PageHeader
        title="Purchases"
        subtitle="Approved requests, from quotation to payment"
        actions={
          <button type="button" className={s.btn} onClick={exportList} disabled={!visible.length}>
            <Icon name="download" size={17} /> Export to Excel
          </button>
        }
      />

      <section className={s.figRow} aria-label="Purchases by stage">
        {CARDS.map((c) => {
          const active = stage === c.key;
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={active}
              className={cx(s.fig, c.dark && s.figDark, active && s.figActive)}
              onClick={() => setStage(active ? 'open' : c.key)}
            >
              <span className={s.figTop}>
                <span className={s.figLabel}>{c.label}</span>
              </span>
              <span className={s.figValue}>{counts[c.key] ?? 0}</span>
              <span className={s.figSub}>{c.hint}</span>
            </button>
          );
        })}
      </section>

      <section className={s.ordPanel}>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input
              type="search"
              placeholder="Search request, supplier or item"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search purchases"
            />
          </div>
          <FilterSelect label="Stage" value={stage} onChange={setStage} options={STAGE_FILTERS.map((f) => ({ value: f.value, label: f.label, hint: counts[f.value] }))} />
          <FilterSelect
            label="Supplier"
            value={supplier}
            onChange={setSupplier}
            options={[{ value: 'all', label: 'All suppliers' }, ...supplierNames.map((n) => ({ value: n, label: n }))]}
          />
          <span className={s.ordCount}>
            {plural(visible.length, 'purchase')}
            {filtered ? (
              <button
                type="button"
                className={s.ordClear}
                onClick={() => {
                  setQuery('');
                  setSupplier('all');
                  setStage('open');
                }}
              >
                Clear
              </button>
            ) : null}
          </span>
        </div>

        {visible.length ? (
          <>
            <div className={s.ordList}>
              <PurchaseListHead who="Request and supplier" when="Updated" />
              {paged.items.map((p) => (
                <PurchaseRow key={p.id} purchase={p} who="supplier" onOpen={() => openPurchase(p.id)} />
              ))}
            </div>
            <Pagination {...paged} noun="purchase" />
          </>
        ) : (
          <EmptyState
            icon={searching ? 'search' : 'truck'}
            title={searching ? 'No purchases match your search' : 'No purchases here yet'}
            body={searching ? 'Try another request number, supplier or item.' : 'Requests you approve show here until they are paid.'}
          />
        )}
      </section>
    </div>
  );
}
