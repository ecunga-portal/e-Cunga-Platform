/* The clerk's stock list: find an item, restock it, record what was used, or request more. */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { downloadAoAAsXlsx, buildExcelHeader, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import type { StockItem } from '../../../types/portal.ts';
import { ActionButton, EmptyState, FilterSelect, Icon, PageHeader, Pagination, RowActions, cx, styles as s, usePaged } from '../workspace/ui.tsx';
import { EXPIRY_WARNING_DAYS, STOCK_LEVEL_META, daysToExpiry, plural, quantityLabel, shortDate, stockLevel } from './clerkModel.ts';
import { ClerkItemDetail } from './ClerkItemDetail.tsx';
import { RestockModal, openItemForm, openUsageForm } from './ClerkWindows.tsx';
import { RequestFormModal, newLine, type DraftLine } from './RequestForm.tsx';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

type Level = 'all' | 'low' | 'out' | 'expiring' | 'ok';

const LEVELS: { value: Level; label: string }[] = [
  { value: 'all', label: 'All items' },
  { value: 'low', label: 'Low or out of stock' },
  { value: 'out', label: 'Out of stock' },
  { value: 'expiring', label: `Expiring within ${EXPIRY_WARNING_DAYS} days` },
  { value: 'ok', label: 'In stock' },
];

/** Older links used ?status=; keep them working. */
const LEGACY_STATUS: Record<string, Level> = { low: 'low', lowAndOut: 'low', out: 'out', expiry: 'expiring' };

function isLevel(v: string | null): v is Level {
  return !!v && LEVELS.some((l) => l.value === v);
}

function matchesLevel(item: StockItem, level: Level) {
  const l = stockLevel(item);
  if (level === 'low') return l !== 'ok';
  if (level === 'out') return l === 'out';
  if (level === 'ok') return l === 'ok';
  if (level === 'expiring') {
    const d = daysToExpiry(item);
    return d != null && d <= EXPIRY_WARNING_DAYS;
  }
  return true;
}

const CARDS: { key: Level; label: string }[] = [
  { key: 'all', label: 'Stock items' },
  { key: 'low', label: 'Low or out of stock' },
  { key: 'out', label: 'Out of stock' },
  { key: 'expiring', label: `Expiring within ${EXPIRY_WARNING_DAYS} days` },
];

/** What to ask for so the item is back up to its maximum (or at least its minimum). */
function reorderQty(item: StockItem) {
  const qty = Number(item.quantity) || 0;
  const target = Number(item.maxThreshold) || Number(item.minThreshold) || 1;
  return Math.max(1, target - qty);
}

export default function ClerkInventory() {
  const { stock, companyName, storeName, categoryLabel } = useClerkWorkspace();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [restocking, setRestocking] = useState<StockItem | null>(null);
  const [requesting, setRequesting] = useState<DraftLine[] | null>(null);

  const raw = params.get('level') || LEGACY_STATUS[params.get('status') || ''] || null;
  const level: Level = isLevel(raw) ? raw : 'all';
  const itemId = params.get('item');

  function openItem(id: string | null) {
    const p = new URLSearchParams(params);
    if (id) p.set('item', id);
    else p.delete('item');
    setParams(p, { replace: !id });
  }

  function setLevel(next: Level) {
    const p = new URLSearchParams(params);
    p.delete('status');
    if (next === 'all') p.delete('level');
    else p.set('level', next);
    setParams(p, { replace: true });
  }

  useEffect(() => {
    if (params.get('new') !== '1') return;
    openItemForm();
    const p = new URLSearchParams(params);
    p.delete('new');
    setParams(p, { replace: true });
  }, [params, setParams]);

  const categories = useMemo(() => [...new Set(stock.map((i) => categoryLabel(i.category)))].sort(), [stock]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(
    () => Object.fromEntries(LEVELS.map((l) => [l.value, stock.filter((i) => matchesLevel(i, l.value)).length])) as Record<Level, number>,
    [stock]
  );
  const totalUnits = stock.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
  /* A store usually keeps everything in one place; the column only earns its room when it tells items apart. */
  const manyLocations = useMemo(() => new Set(stock.map((i) => String(i.location || '').trim())).size > 1, [stock]);

  const rows = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    const rank: Record<string, number> = { out: 0, low: 1, ok: 2 };
    return stock
      .filter((i) => matchesLevel(i, level))
      .filter((i) => category === 'all' || categoryLabel(i.category) === category)
      .filter((i) => {
        if (!needles.length) return true;
        const hay = [i.name, i.sku, i.category, i.subcategory, i.location, i.batchNumber].join(' ').toLowerCase();
        return needles.every((n) => hay.includes(n));
      })
      .sort((a, b) =>
        level === 'expiring'
          ? (daysToExpiry(a) ?? 1e9) - (daysToExpiry(b) ?? 1e9)
          : rank[stockLevel(a)] - rank[stockLevel(b)] || a.name.localeCompare(b.name)
      );
  }, [stock, level, category, query, shellQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const paged = usePaged(rows, 12, [level, category, query, shellQuery]);
  const filtered = level !== 'all' || category !== 'all' || query.trim() !== '';
  const picked = rows.filter((i) => selected.has(i.id));
  const pageAll = paged.items.length > 0 && paged.items.every((i) => selected.has(i.id));

  useEffect(() => {
    setSelected(new Set());
  }, [level, category, query, shellQuery]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function togglePage() {
    setSelected((prev) => {
      const next = new Set(prev);
      paged.items.forEach((i) => (pageAll ? next.delete(i.id) : next.add(i.id)));
      return next;
    });
  }

  function clearFilters() {
    setQuery('');
    setCategory('all');
    setLevel('all');
  }

  function exportList(list: StockItem[]) {
    const aoa: XlsxCell[][] = [
      ...buildExcelHeader({ title: 'Inventory', companyName, period: shortDate(new Date().toISOString()) }),
      ['Code', 'Item', 'Category', 'Quantity', 'Unit', 'Minimum', 'Maximum', 'Status', 'Batch', 'Expiry date', 'Location'],
      ...list.map((i) => [
        i.sku,
        i.name,
        categoryLabel(i.category),
        Number(i.quantity) || 0,
        i.unit,
        Number(i.minThreshold) || 0,
        Number(i.maxThreshold) || 0,
        STOCK_LEVEL_META[stockLevel(i)].label,
        i.batchNumber,
        i.expiryDate ? shortDate(i.expiryDate) : '',
        i.location,
      ]),
    ];
    downloadAoAAsXlsx(`inventory-${new Date().toISOString().slice(0, 10)}`, aoa, 'Inventory');
  }

  function requestPicked() {
    setRequesting(picked.map((i) => newLine({ description: i.name, quantity: String(reorderQty(i)), unit: i.unit || 'units' })));
  }

  const open = itemId ? stock.find((i) => i.id === itemId) : null;
  return (
    <div className={s.page}>
      <PageHeader
        title="Inventory"
        subtitle={storeName || 'Everything your store holds'}
        actions={
          <>
            <button type="button" className={s.btn} onClick={() => exportList(rows)} disabled={!rows.length}>
              <Icon name="download" size={17} /> Export to Excel
            </button>
            <button type="button" className={s.btnPrimary} onClick={() => openItemForm()}>
              <Icon name="plus" size={17} /> Add item
            </button>
          </>
        }
      />

      <section className={cx(s.figRow, s.clkFigs)} aria-label="Stock levels">
        {CARDS.map((c) => {
          /* The dark card is the one the list below is showing. */
          const active = level === c.key;
          return (
            <button key={c.key} type="button" aria-pressed={active} className={cx(s.fig, active && s.figDark)} onClick={() => setLevel(active ? 'all' : c.key)}>
              <span className={s.figTop}>
                <span className={s.figLabel}>{c.label}</span>
              </span>
              <span className={s.figValue}>{counts[c.key]}</span>
              <span className={s.figSub}>
                {c.key === 'all' ? `${totalUnits.toLocaleString()} units on hand` : c.key === 'low' ? 'At or below their minimum' : c.key === 'out' ? 'Nothing left on the shelf' : 'Use these first'}
              </span>
            </button>
          );
        })}
      </section>

      <section className={s.ordPanel}>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input type="search" placeholder="Search items" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search items" />
          </div>
          <FilterSelect label="Show" value={level} onChange={setLevel} options={LEVELS.map((l) => ({ value: l.value, label: l.label, hint: counts[l.value] }))} />
          <FilterSelect label="Category" value={category} onChange={setCategory} options={[{ value: 'all', label: 'All' }, ...categories.map((c) => ({ value: c, label: c }))]} />
          <span className={s.ordCount}>
            {plural(rows.length, 'item')}
            {filtered ? (
              <button type="button" className={s.ordClear} onClick={clearFilters}>
                Clear
              </button>
            ) : null}
          </span>
        </div>

        {picked.length ? (
          <div className={s.selBar} role="status">
            <span className={s.selCount}>{plural(picked.length, 'item')} selected</span>
            <button type="button" className={s.btnSm} onClick={requestPicked}>
              <Icon name="inbox" size={15} /> Request {picked.length === 1 ? 'it' : 'them'}
            </button>
            <button type="button" className={s.btnSm} onClick={() => exportList(picked)}>
              <Icon name="download" size={15} /> Export
            </button>
            <button type="button" className={cx(s.ordClear, s.selClear)} onClick={() => setSelected(new Set())}>
              Clear
            </button>
          </div>
        ) : null}

        {rows.length ? (
          <>
            <div className={s.ordList}>
              <div className={cx(s.prdRow, s.clkInvRow, !manyLocations && s.clkNoLoc, s.prdHead)}>
                <span className={s.prdThumb}>
                  <input type="checkbox" className={s.clkCheck} checked={pageAll} onChange={togglePage} aria-label="Select every item on this page" />
                </span>
                <span aria-hidden="true">Item</span>
                <span aria-hidden="true">In stock</span>
                <span className={s.prdPrice} aria-hidden="true">
                  Minimum
                </span>
                <span className={s.prdExpiryCol} aria-hidden="true">
                  Batch / expiry
                </span>
                <span aria-hidden="true">Location</span>
                <span aria-hidden="true">Actions</span>
              </div>
              {paged.items.map((item) => {
                const lv = STOCK_LEVEL_META[stockLevel(item)];
                const qty = Number(item.quantity) || 0;
                return (
                  <div key={item.id} className={cx(s.prdRow, s.clkInvRow, !manyLocations && s.clkNoLoc, selected.has(item.id) && s.clkRowOn)}>
                    <span className={s.prdThumb}>
                      <input type="checkbox" className={s.clkCheck} checked={selected.has(item.id)} onChange={() => toggle(item.id)} aria-label={`Select ${item.name}`} />
                    </span>
                    <button type="button" className={s.prdMain} onClick={() => openItem(item.id)}>
                      <span className={s.prdName}>{item.name}</span>
                      <span className={s.prdMeta}>
                        {categoryLabel(item.category)}
                        {item.sku ? (
                          <>
                            {' '}
                            · <span className={s.ref}>{item.sku}</span>
                          </>
                        ) : null}
                      </span>
                    </button>
                    <span className={s.prdStock}>
                      <span className={cx(s.invQty, lv.tone === 'bad' && s.invQtyOut, lv.tone === 'warn' && s.invQtyLow)} title={lv.label}>
                        {lv.tone !== 'ok' ? <span className={s.invDot} aria-hidden="true" /> : null}
                        {quantityLabel(qty, item.unit)}
                        {lv.tone !== 'ok' ? <span className={s.invSr}> · {lv.label}</span> : null}
                      </span>
                    </span>
                    <span className={s.prdPrice}>
                      <span className={s.prdDim}>
                        <span className={s.clkMinLabel}>Min </span>
                        {quantityLabel(item.minThreshold, item.unit)}
                      </span>
                    </span>
                    <span className={s.prdExpiryCol}>
                      <ExpiryCell item={item} />
                    </span>
                    <span className={cx(s.prdVis, s.prdDim, s.invLoc)} title={item.location || undefined}>
                      {item.location || 'Not set'}
                    </span>
                    <span className={s.prdMenu}>
                      <RowActions>
                        <ActionButton icon="arrowDown" label="Restock" onClick={() => setRestocking(item)} />
                        <ActionButton icon="arrowUp" label="Record usage" onClick={() => openUsageForm(item.id)} disabled={qty <= 0} />
                      </RowActions>
                    </span>
                  </div>
                );
              })}
            </div>
            <Pagination {...paged} noun="item" />
          </>
        ) : stock.length ? (
          <EmptyState
            icon="search"
            title="No items match"
            body="Try another search or filter"
            action={
              <button type="button" className={s.btn} onClick={clearFilters}>
                Clear filters
              </button>
            }
          />
        ) : (
          <EmptyState
            icon="box"
            title="No stock recorded yet"
            body="Add the items your store holds to start tracking them"
            action={
              <button type="button" className={s.btnPrimary} onClick={() => openItemForm()}>
                <Icon name="plus" size={16} /> Add item
              </button>
            }
          />
        )}
      </section>

      {open ? <ClerkItemDetail item={open} onBack={() => openItem(null)} /> : null}
      {restocking ? <RestockModal item={restocking} onClose={() => setRestocking(null)} /> : null}
      {requesting ? (
        <RequestFormModal
          prefill={requesting}
          onClose={() => {
            setRequesting(null);
            setSelected(new Set());
          }}
        />
      ) : null}
    </div>
  );
}

function ExpiryCell({ item }: { item: StockItem }) {
  const d = daysToExpiry(item);
  const batch = String(item.batchNumber || '').trim();
  if (d == null && !batch) return <span className={cx(s.prdExpiry, s.prdDim)}>Not recorded</span>;
  const tone = d == null ? '' : d < 0 ? s.prdBad : d <= EXPIRY_WARNING_DAYS ? s.prdWarn : '';
  return (
    <span className={s.prdExpiry}>
      {d != null ? <span className={tone}>{d < 0 ? `Expired ${shortDate(item.expiryDate)}` : shortDate(item.expiryDate)}</span> : null}
      {batch ? <span className={s.ref}>{batch}</span> : null}
    </span>
  );
}
