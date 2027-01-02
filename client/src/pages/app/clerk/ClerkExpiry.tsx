/* Items with an expiry date, soonest first, so the clerk issues them before they go to waste. */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { downloadAoAAsXlsx, buildExcelHeader, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import type { StockItem } from '../../../types/portal.ts';
import { ActionButton, EmptyState, FilterSelect, Icon, PageHeader, Pagination, RowActions, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import { daysToExpiry, plural, quantityLabel, shortDate } from './clerkModel.ts';
import { useItemWindow } from './ClerkItemDetail.tsx';
import { openUsageForm } from './ClerkWindows.tsx';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

type Window = 'expired' | '30' | '90' | 'all';

const WINDOWS: { value: Window; label: string }[] = [
  { value: 'expired', label: 'Expired' },
  { value: '30', label: 'Within 30 days' },
  { value: '90', label: 'Within 90 days' },
  { value: 'all', label: 'All with a date' },
];

function isWindow(v: string | null): v is Window {
  return !!v && WINDOWS.some((w) => w.value === v);
}

function inWindow(days: number, w: Window) {
  if (w === 'expired') return days < 0;
  if (w === '30') return days >= 0 && days <= 30;
  if (w === '90') return days >= 0 && days <= 90;
  return true;
}

type Dated = StockItem & { days: number };

export default function ClerkExpiry() {
  const { stock, companyName, storeName, categoryLabel } = useClerkWorkspace();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const { openItem, itemWindow } = useItemWindow();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

  const raw = params.get('show');
  const dated = useMemo<Dated[]>(
    () =>
      stock
        .map((i) => ({ ...i, days: daysToExpiry(i) }))
        .filter((i): i is Dated => i.days != null)
        .sort((a, b) => a.days - b.days),
    [stock]
  );
  const counts = useMemo(() => Object.fromEntries(WINDOWS.map((w) => [w.value, dated.filter((i) => inWindow(i.days, w.value)).length])) as Record<Window, number>, [dated]);
  const fallback: Window = counts.expired ? 'all' : counts['90'] ? '90' : 'all';
  const show: Window = isWindow(raw) ? raw : fallback;

  function setShow(next: Window) {
    const p = new URLSearchParams(params);
    p.set('show', next);
    setParams(p, { replace: true });
  }

  const categories = useMemo(() => [...new Set(dated.map((i) => categoryLabel(i.category)))].sort(), [dated]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return dated
      .filter((i) => inWindow(i.days, show))
      .filter((i) => category === 'all' || categoryLabel(i.category) === category)
      .filter((i) => {
        if (!needles.length) return true;
        const hay = [i.name, i.sku, i.batchNumber, i.location].join(' ').toLowerCase();
        return needles.every((n) => hay.includes(n));
      });
  }, [dated, show, category, query, shellQuery]); // eslint-disable-line react-hooks/exhaustive-deps
  const paged = usePaged(rows, 12, [show, category, query, shellQuery]);
  const undated = stock.length - dated.length;

  function exportRows() {
    const aoa: XlsxCell[][] = [
      ...buildExcelHeader({ title: 'Expiry', companyName, period: WINDOWS.find((w) => w.value === show)?.label || '' }),
      ['Item', 'Code', 'Category', 'Expiry date', 'Days left', 'Status', 'Quantity', 'Unit', 'Batch', 'Location'],
      ...rows.map((i) => [
        i.name,
        i.sku,
        categoryLabel(i.category),
        shortDate(i.expiryDate),
        i.days,
        i.days < 0 ? 'Expired' : i.days <= 30 ? 'Within 30 days' : i.days <= 90 ? 'Within 90 days' : 'Later',
        Number(i.quantity) || 0,
        i.unit,
        i.batchNumber,
        i.location,
      ]),
    ];
    downloadAoAAsXlsx(`expiry-${new Date().toISOString().slice(0, 10)}`, aoa, 'Expiry');
  }

  return (
    <div className={s.page}>
      <PageHeader
        title="Expiry"
        subtitle={storeName ? `Dated stock in ${storeName}, soonest first` : 'Dated stock, soonest first'}
        actions={
          <button type="button" className={s.btn} onClick={exportRows} disabled={!rows.length}>
            <Icon name="download" size={17} /> Export to Excel
          </button>
        }
      />

      <section className={s.figRow} aria-label="Expiry windows">
        {WINDOWS.map((w) => (
          <button key={w.value} type="button" aria-pressed={show === w.value} className={cx(s.fig, w.value === '30' && s.figDark, show === w.value && s.figActive)} onClick={() => setShow(w.value)}>
            <span className={s.figTop}>
              <span className={s.figLabel}>{w.label}</span>
            </span>
            <span className={s.figValue}>{counts[w.value]}</span>
            <span className={s.figSub}>
              {w.value === 'expired'
                ? counts.expired
                  ? 'Take off the shelf'
                  : 'None on the shelf'
                : w.value === 'all'
                  ? undated
                    ? `${undated} without a date`
                    : 'Every item has a date'
                  : 'Issue these first'}
            </span>
          </button>
        ))}
      </section>

      <section className={s.ordPanel}>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input type="search" placeholder="Search items or batches" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search dated items" />
          </div>
          <FilterSelect label="Category" value={category} onChange={setCategory} options={[{ value: 'all', label: 'All' }, ...categories.map((c) => ({ value: c, label: c }))]} />
          <span className={s.ordCount}>
            {plural(rows.length, 'item')}
            {query || category !== 'all' ? (
              <button
                type="button"
                className={s.ordClear}
                onClick={() => {
                  setQuery('');
                  setCategory('all');
                }}
              >
                Clear
              </button>
            ) : null}
          </span>
        </div>

        {rows.length ? (
          <>
            <div className={s.ordList}>
              <div className={cx(s.expRow, s.expHead)} aria-hidden="true">
                <span>Item</span>
                <span>Expires</span>
                <span className={s.expNum}>In stock</span>
                <span className={s.expBatch}>Batch</span>
                <span className={s.expLoc}>Location</span>
                <span className={s.expNum}>Actions</span>
              </div>
              {paged.items.map((i) => {
                const qty = Number(i.quantity) || 0;
                return (
                  <div key={i.id} className={s.expRow}>
                    <button type="button" className={s.prdMain} onClick={() => openItem(i)}>
                      <span className={s.prdName}>{i.name}</span>
                      <span className={s.prdMeta}>
                        {categoryLabel(i.category)}
                        {i.sku ? (
                          <>
                            {' '}
                            · <span className={s.ref}>{i.sku}</span>
                          </>
                        ) : null}
                      </span>
                    </button>
                    <span className={s.expWhen}>
                      <span className={cx(s.strong, i.days < 0 ? s.prdBad : i.days <= 30 && s.prdWarn)}>{shortDate(i.expiryDate)}</span>
                      <span className={s.prdDim}>{i.days < 0 ? `Expired ${plural(-i.days, 'day')} ago` : i.days === 0 ? 'Today' : `In ${plural(i.days, 'day')}`}</span>
                    </span>
                    <span className={cx(s.expNum, qty <= 0 && s.prdDim)}>{quantityLabel(qty, i.unit)}</span>
                    <span className={cx(s.expBatch, s.prdDim)}>{i.batchNumber ? <span className={s.ref}>{i.batchNumber}</span> : 'Not recorded'}</span>
                    <span className={cx(s.expLoc, s.prdDim)} title={i.location || undefined}>
                      {i.location || 'Not set'}
                    </span>
                    <span className={s.expNum}>
                      <RowActions>
                        <ActionButton icon="eye" label="View" iconOnly onClick={() => openItem(i)} />
                        {qty > 0 && i.days >= 0 ? <ActionButton icon="arrowUp" label="Record usage" onClick={() => openUsageForm(i.id)} /> : null}
                      </RowActions>
                    </span>
                  </div>
                );
              })}
            </div>
            <Pagination {...paged} noun="item" />
          </>
        ) : (
          <EmptyState
            icon={dated.length ? 'checkCircle' : 'calendar'}
            title={dated.length ? (show === 'expired' ? 'Nothing has expired' : 'Nothing in this window') : 'No expiry dates recorded'}
            body={dated.length ? 'Try a longer window or another search' : 'Add expiry dates when you add or restock items'}
          />
        )}
      </section>
      {itemWindow}
    </div>
  );
}
