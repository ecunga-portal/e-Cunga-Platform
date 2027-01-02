/* Everything that left the clerk's store: record usage, look it up, and export it. */
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { isRealUsageConsumption } from '../../../utils/inventoryMovement.ts';
import { downloadAoAAsXlsx, buildExcelHeader, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import { EmptyState, FilterSelect, Icon, PageHeader, Pagination, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import { billParts, dateTime, plural, quantityLabel, shortDate, ts, usageFor } from './clerkModel.ts';
import { useItemWindow } from './ClerkItemDetail.tsx';
import { useRequestWindow } from './ClerkRequestDetail.tsx';
import { openUsageForm } from './ClerkWindows.tsx';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

type Period = '7' | '30' | '90' | 'all';

const PERIODS: { value: Period; label: string }[] = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
];

const DAY = 86_400_000;

function dayKey(iso: string) {
  return new Date(iso).toDateString();
}

/** A ledger page heading: Today, Yesterday, or the weekday and date (with the year once it is not this year's). */
function dayLabel(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'No date';
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === new Date(today.getTime() - DAY).toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
}

function timeOf(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export default function ClerkUsage() {
  const { consumptions, stock, requests, companyName, storeName, categoryLabel, nameOf } = useClerkWorkspace();
  const shellQuery = useShellSearchQuery();
  const { openItem, itemWindow } = useItemWindow();
  const { openRequest, requestWindow } = useRequestWindow();
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<Period>('30');
  const [category, setCategory] = useState('all');

  const itemOf = useMemo(() => new Map(stock.map((i) => [i.id, i])), [stock]);
  const used = useMemo(() => consumptions.filter((c) => isRealUsageConsumption(c)).sort((a, b) => ts(b.createdAt) - ts(a.createdAt)), [consumptions]);
  const categories = useMemo(() => [...new Set(stock.map((i) => categoryLabel(i.category)))].sort(), [stock]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const from = period === 'all' ? 0 : Date.now() - Number(period) * DAY;
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return used.filter((c) => {
      if (ts(c.createdAt) < from) return false;
      const item = itemOf.get(c.itemId);
      if (category !== 'all' && (!item || categoryLabel(item.category) !== category)) return false;
      if (!needles.length) return true;
      const hay = [c.itemName, item?.sku, c.purpose, nameOf(c.clerkId)].join(' ').toLowerCase();
      return needles.every((n) => hay.includes(n));
    });
  }, [used, period, category, query, shellQuery, itemOf]); // eslint-disable-line react-hooks/exhaustive-deps

  const paged = usePaged(rows, 12, [period, category, query, shellQuery]);
  const filtered = period !== '30' || category !== 'all' || query.trim() !== '';

  const summary = useMemo(() => {
    const byItem = new Map<string, { name: string; qty: number; unit: string }>();
    for (const c of rows) {
      const key = c.itemId || c.itemName;
      const cur = byItem.get(key) || { name: c.itemName, qty: 0, unit: c.unit };
      cur.qty += Math.abs(Number(c.quantity) || 0);
      byItem.set(key, cur);
    }
    const top = [...byItem.values()].sort((a, b) => b.qty - a.qty)[0];
    const today = new Date().toDateString();
    const perDay = new Map<string, number>();
    rows.forEach((c) => perDay.set(dayKey(c.createdAt), (perDay.get(dayKey(c.createdAt)) || 0) + 1));
    return {
      items: byItem.size,
      today: used.filter((c) => new Date(c.createdAt).toDateString() === today).length,
      top,
      perDay,
      /* With one person recording, the column would repeat their name on every row. */
      manyRecorders: new Set(rows.map((c) => c.clerkId || '')).size > 1,
    };
  }, [rows, used]);

  function exportRows() {
    const label = PERIODS.find((p) => p.value === period)?.label || '';
    const aoa: XlsxCell[][] = [
      ...buildExcelHeader({ title: 'Usage', companyName, period: category === 'all' ? label : `${label} · ${category}` }),
      ['Date', 'Time', 'Item', 'Code', 'Category', 'Quantity', 'Unit', 'Used for', 'Note', 'Recorded by', 'Request'],
    ];
    for (const c of rows) {
      const item = itemOf.get(c.itemId);
      const { recipient, note } = billParts(c.purpose);
      aoa.push([
        shortDate(c.createdAt),
        timeOf(c.createdAt),
        c.itemName,
        item?.sku || '',
        item ? categoryLabel(item.category) : '',
        Math.abs(Number(c.quantity) || 0),
        c.unit || item?.unit || 'units',
        recipient,
        note,
        nameOf(c.clerkId),
        c.relatedRequisitionId ? requests.find((r) => r.id === c.relatedRequisitionId)?.ref || c.relatedRequisitionId : '',
      ]);
    }
    downloadAoAAsXlsx(`usage-${period === 'all' ? 'all' : `${period}d`}-${new Date().toISOString().slice(0, 10)}`, aoa, 'Usage');
  }

  return (
    <div className={s.page}>
      <PageHeader
        title="Usage"
        subtitle={storeName ? `What left ${storeName}` : 'What left your store'}
        actions={
          <>
            <button type="button" className={s.btn} onClick={exportRows} disabled={!rows.length}>
              <Icon name="download" size={17} /> Export to Excel
            </button>
            <button type="button" className={s.btnPrimary} onClick={() => openUsageForm()}>
              <Icon name="arrowUp" size={17} /> Record usage
            </button>
          </>
        }
      />

      <dl className={cx(s.rptStats, s.useStats)} aria-label="Usage summary">
        <Stat label="Recorded today" value={summary.today} sub={summary.today ? undefined : 'Nothing yet today'} />
        <Stat label="Items used" value={summary.items} sub={`Of ${plural(stock.length, 'item')} in stock · ${PERIODS.find((p) => p.value === period)?.label.toLowerCase()}`} />
        <Stat label="Most used" value={summary.top ? quantityLabel(summary.top.qty, summary.top.unit) : 'Nothing yet'} sub={summary.top?.name} />
      </dl>

      <section className={s.ordPanel}>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input type="search" placeholder="Search usage" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search usage" />
          </div>
          <FilterSelect label="Period" value={period} onChange={setPeriod} options={PERIODS} />
          <FilterSelect label="Category" value={category} onChange={setCategory} options={[{ value: 'all', label: 'All' }, ...categories.map((c) => ({ value: c, label: c }))]} />
          <span className={s.ordCount}>
            {plural(rows.length, 'record')}
            {filtered ? (
              <button
                type="button"
                className={s.ordClear}
                onClick={() => {
                  setQuery('');
                  setPeriod('30');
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
              <div className={cx(s.useRow, !summary.manyRecorders && s.useNoBy, s.useHead)} aria-hidden="true">
                <span>Time</span>
                <span>Item</span>
                <span className={s.useQty}>Quantity</span>
                <span>Used for</span>
                <span className={s.useBy}>Recorded by</span>
              </div>
              {paged.items.map((c, i) => {
                const item = itemOf.get(c.itemId);
                const req = c.relatedRequisitionId ? requests.find((r) => r.id === c.relatedRequisitionId) : undefined;
                const day = dayKey(c.createdAt);
                const newDay = i === 0 || dayKey(paged.items[i - 1].createdAt) !== day;
                return (
                  <Fragment key={c.id}>
                    {newDay ? (
                      <div className={s.useDay}>
                        <span className={s.useDayName}>{dayLabel(c.createdAt)}</span>
                        <span className={s.useDayCount}>{plural(summary.perDay.get(day) || 0, 'record')}</span>
                      </div>
                    ) : null}
                  <div className={cx(s.useRow, !summary.manyRecorders && s.useNoBy)}>
                    <span className={s.useWhen} title={dateTime(c.createdAt)}>
                      {timeOf(c.createdAt)}
                    </span>
                    <span className={s.useItem}>
                      {item ? (
                        <button type="button" className={s.useItemName} onClick={() => openItem(item)}>
                          {c.itemName}
                        </button>
                      ) : (
                        <span className={s.useItemName}>{c.itemName}</span>
                      )}
                      {item?.sku ? <span className={cx(s.ref, s.useSub)}>{item.sku}</span> : null}
                    </span>
                    <span className={s.useQty}>{quantityLabel(Math.abs(Number(c.quantity) || 0), c.unit || item?.unit || 'units')}</span>
                    <span className={s.useFor}>
                      {usageFor(c)}
                      {req ? (
                        <button type="button" className={s.rvLink} onClick={() => openRequest(req)}>
                          {req.ref}
                        </button>
                      ) : null}
                    </span>
                    <span className={cx(s.useBy, s.prdDim)}>{nameOf(c.clerkId) || 'Not recorded'}</span>
                  </div>
                  </Fragment>
                );
              })}
            </div>
            <Pagination {...paged} noun="record" />
          </>
        ) : used.length ? (
          <EmptyState icon="search" title="No usage matches" body="Try a longer period or another search" />
        ) : (
          <EmptyState
            icon="arrowUp"
            title="No usage recorded yet"
            body="Record what leaves the store, so stock stays right"
            action={
              <button type="button" className={s.btnPrimary} onClick={() => openUsageForm()}>
                <Icon name="arrowUp" size={16} /> Record usage
              </button>
            }
          />
        )}
      </section>
      {itemWindow}
      {requestWindow}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className={s.rptStat}>
      <dt className={s.rptStatLabel}>{label}</dt>
      <dd className={s.rptStatValue}>{value}</dd>
      {sub ? <dd className={s.rptStatSub}>{sub}</dd> : null}
    </div>
  );
}
