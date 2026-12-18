import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { HEALTHCARE_STOCK_CATEGORIES } from '../../../constants/ecosystemCatalog.ts';
import { UNIT_OPTION_PRESETS } from '../../../components/StockManagementModals.tsx';
import type { SupplierCatalogItem } from '../../../types/portal.ts';
import {
  ActionButton,
  Callout,
  Combobox,
  EmptyState,
  Field,
  FilterSelect,
  Icon,
  Modal,
  PageHeader,
  Pagination,
  Pill,
  RowActions,
  Select,
  Switch,
  Tabs,
  cx,
  styles as s,
  usePaged,
  type IconName,
} from './ui.tsx';
import {
  EXPIRY_WARNING_DAYS,
  MOVEMENT_META,
  compactMoney,
  STOCK_IN_REASONS,
  STOCK_LEVEL_META,
  STOCK_OUT_REASONS,
  DELIVERABLE_STAGES,
  SUPPLIED_REASON,
  dateTime,
  deliveredQty,
  lineMatchesProduct,
  daysToExpiry,
  money,
  quantityLabel,
  relativeTime,
  shortDate,
  stockLevel,
  stockOutRecorded,
  suppliedReason,
  type StockMovement,
} from './supplierModel.ts';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

type Filter = 'all' | 'visible' | 'private' | 'low' | 'expiring';
type PageTab = 'products' | 'movements';
type KindFilter = 'all' | StockMovement['kind'];

const KIND_FILTERS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'received', label: 'Stock in' },
  { value: 'issued', label: 'Stock out' },
  { value: 'created', label: 'Registered' },
  { value: 'updated', label: 'Details updated' },
  { value: 'deleted', label: 'Removed' },
];

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All products' },
  { key: 'visible', label: 'Visible' },
  { key: 'private', label: 'Private' },
  { key: 'low', label: 'Low stock' },
  { key: 'expiring', label: 'Expiring' },
];

const UNIT_CHOICES = UNIT_OPTION_PRESETS.map((u) => ({ value: u, label: u }));

function isExpiring(item: SupplierCatalogItem) {
  const d = daysToExpiry(item);
  return d != null && d <= EXPIRY_WARNING_DAYS;
}

function ExpiryCell({ item }: { item: SupplierCatalogItem }) {
  const d = daysToExpiry(item);
  const batch = String(item.batchNumber || '').trim();
  if (d == null && !batch) return <span className={s.prdDim}>—</span>;
  const tone = d == null ? '' : d < 0 ? s.prdBad : d <= EXPIRY_WARNING_DAYS ? s.prdWarn : '';
  return (
    <span className={s.prdExpiry}>
      {d != null ? (
        <span className={tone}>{d < 0 ? `Expired ${shortDate(item.expiryDate)}` : `Exp. ${shortDate(item.expiryDate)}`}</span>
      ) : null}
      {batch ? <span className={s.prdDim}>Lot <span className={s.ref}>{batch}</span></span> : null}
    </span>
  );
}

export default function SupplierInventory() {
  const { catalog, movements, currency, upsertSupplierCatalogItem, deleteSupplierCatalogItem } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<SupplierCatalogItem | 'new' | null>(null);
  const [adjusting, setAdjusting] = useState<{ item: SupplierCatalogItem; direction: 'in' | 'out' } | null>(null);
  const [deleting, setDeleting] = useState<SupplierCatalogItem | null>(null);
  const [togglingId, setTogglingId] = useState('');
  const [mvQuery, setMvQuery] = useState('');
  const [mvKind, setMvKind] = useState<KindFilter>('all');

  /* `?tab=movements` opens the stock movements tab. */
  const tab: PageTab = params.get('tab') === 'movements' ? 'movements' : 'products';
  function setTab(next: PageTab) {
    const p = new URLSearchParams(params);
    if (next === 'products') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  }

  /* `?product=<id>` shows the product page; pushed to history so Back returns to the list. */
  const viewingId = params.get('product') || '';
  const viewing = viewingId ? catalog.find((c) => c.id === viewingId) || null : null;

  function openProduct(id: string) {
    const p = new URLSearchParams(params);
    p.set('product', id);
    setParams(p);
  }

  function closeProduct() {
    const p = new URLSearchParams(params);
    p.delete('product');
    setParams(p);
  }

  /* `?movement=<id>` shows one stock movement; it sits on top of whatever page opened it. */
  const movementId = params.get('movement') || '';
  const viewingMovement = movementId ? movements.find((m) => m.id === movementId) || null : null;

  function openMovement(id: string) {
    const p = new URLSearchParams(params);
    p.set('movement', id);
    setParams(p);
  }

  function closeMovement() {
    /* Return to the page that opened it (product page, list or reports) when there is one. */
    if (location.key !== 'default') {
      navigate(-1);
      return;
    }
    const p = new URLSearchParams(params);
    p.delete('movement');
    setParams(p);
  }

  /* `?new=1` (top-bar "Add product") opens the add form. */
  useEffect(() => {
    if (params.get('new') === '1') {
      setEditing('new');
      const p = new URLSearchParams(params);
      p.delete('new');
      setParams(p, { replace: true });
    }
  }, [params, setParams]);

  const counts = useMemo(() => {
    const visible = catalog.filter((c) => c.listed !== false).length;
    return {
      all: catalog.length,
      visible,
      private: catalog.length - visible,
      low: catalog.filter((c) => stockLevel(c) !== 'ok').length,
      expiring: catalog.filter(isExpiring).length,
    } satisfies Record<Filter, number>;
  }, [catalog]);

  const usedCategories = useMemo(() => new Set(catalog.map((c) => c.category).filter(Boolean)).size, [catalog]);

  const categories = useMemo(() => {
    const set = new Set<string>(HEALTHCARE_STOCK_CATEGORIES);
    catalog.forEach((c) => c.category && set.add(c.category));
    return [...set];
  }, [catalog]);

  const rows = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return catalog
      .filter((c) => !category || c.category === category)
      .filter((c) => {
        if (filter === 'visible') return c.listed !== false;
        if (filter === 'private') return c.listed === false;
        if (filter === 'low') return stockLevel(c) !== 'ok';
        if (filter === 'expiring') return isExpiring(c);
        return true;
      })
      .filter((c) => {
        if (!needles.length) return true;
        const hay = [c.name, c.sku, c.category, c.batchNumber, c.storageLocation].join(' ').toLowerCase();
        return needles.every((n) => hay.includes(n));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog, category, filter, query, shellQuery]);

  const filtered = Boolean(query.trim() || category || filter !== 'all');
  const productPage = usePaged(rows, 10, [category, filter, query, shellQuery]);

  const mvRows = useMemo(() => {
    const needles = [mvQuery, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    return movements
      .filter((m) => mvKind === 'all' || m.kind === mvKind)
      .filter((m) => {
        if (!needles.length) return true;
        const hay = [m.name, m.reason, m.actor, m.orderRef].join(' ').toLowerCase();
        return needles.every((n) => hay.includes(n));
      });
  }, [movements, mvKind, mvQuery, shellQuery]);
  const mvPage = usePaged(mvRows, 10, [mvKind, mvQuery, shellQuery]);
  const mvFiltered = Boolean(mvQuery.trim() || mvKind !== 'all');

  function clearFilters() {
    setQuery('');
    setCategory('');
    setFilter('all');
  }

  async function toggleVisibility(item: SupplierCatalogItem, next: boolean) {
    setTogglingId(item.id);
    try {
      await upsertSupplierCatalogItem({ ...item, listed: next });
      showFlash(next ? `${item.name} is now visible to health facilities.` : `${item.name} is now private.`, 'ok');
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not update visibility.', 'error');
    } finally {
      setTogglingId('');
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await deleteSupplierCatalogItem(deleting.id);
      showFlash(`${deleting.name} was removed from your products.`, 'ok');
      if (deleting.id === viewingId) closeProduct();
      setDeleting(null);
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not remove the product.', 'error');
    }
  }

  const cards: { key: Filter; label: string; value: number; hint: string; icon: IconName; dark?: boolean }[] = [
    { key: 'all', label: 'Products', value: counts.all, hint: `${usedCategories} ${usedCategories === 1 ? 'category' : 'categories'}`, icon: 'box', dark: true },
    { key: 'visible', label: 'Visible to facilities', value: counts.visible, hint: `${counts.private} private`, icon: 'eye' },
    { key: 'low', label: 'Low stock', value: counts.low, hint: 'At or below reorder level', icon: 'alert', dark: true },
    { key: 'expiring', label: 'Expiring soon', value: counts.expiring, hint: `Within ${EXPIRY_WARNING_DAYS} days`, icon: 'clock' },
  ];


  const modals = (
    <>
        {editing ? <ProductModal item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
        {adjusting ? <AdjustModal item={adjusting.item} direction={adjusting.direction} onClose={() => setAdjusting(null)} /> : null}
        <Modal
          open={!!deleting}
          onClose={() => setDeleting(null)}
          title="Remove this product?"
          width={480}
          footer={
            <>
              <button type="button" className={s.btn} onClick={() => setDeleting(null)}>
                Keep product
              </button>
              <button type="button" className={cx(s.btnDanger)} onClick={confirmDelete}>
                <Icon name="trash" size={16} /> Remove
              </button>
            </>
          }
        >
          <p>
            <span className={s.strong}>{deleting?.name}</span> will be hidden from health facilities. It stays in your movement history.
          </p>
        </Modal>
    </>
  );

  if (viewingMovement) {
    const product = catalog.find((c) => c.id === viewingMovement.listingId) || null;
    return (
      <MovementDetail
        movement={viewingMovement}
        product={product}
        siblings={movements.filter((m) => m.listingId && m.listingId === viewingMovement.listingId)}
        onBack={closeMovement}
        onOpenMovement={openMovement}
        onOpenProduct={
          product
            ? () => {
                const p = new URLSearchParams(params);
                p.delete('movement');
                p.set('product', product.id);
                setParams(p);
              }
            : undefined
        }
      />
    );
  }

  if (viewing) {
    return (
      <>
        <ProductDetail
          item={viewing}
          movements={movements.filter((m) => m.listingId === viewing.id)}
          currency={currency}
          toggling={togglingId === viewing.id}
          onBack={closeProduct}
          onEdit={() => setEditing(viewing)}
          onAdjust={(direction) => setAdjusting({ item: viewing, direction })}
          onToggleVisibility={(next) => toggleVisibility(viewing, next)}
          onRemove={() => setDeleting(viewing)}
          onOpenMovement={openMovement}
        />
        {modals}
      </>
    );
  }

  return (
    <div className={s.page}>
      <PageHeader
        title="Products & stock"
        subtitle="Your medical supplies, stock levels and what facilities can see"
        actions={
          <button type="button" className={s.btnPrimary} onClick={() => setEditing('new')}>
            <Icon name="plus" size={16} /> Add product
          </button>
        }
      />

      <section className={s.figRow} aria-label="Stock summary">
        {cards.map((c) => {
          const active = c.key !== 'all' && filter === c.key;
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={active}
              className={cx(s.fig, c.dark && s.figDark, active && s.figActive)}
              onClick={() => {
                setFilter(active ? 'all' : c.key);
                setTab('products');
              }}
            >
              <span className={s.figTop}>
                <span className={s.figLabel}>{c.label}</span>
                <span className={s.figIcon}>
                  <Icon name={c.icon} size={18} />
                </span>
              </span>
              <span className={s.figValue}>{c.value}</span>
              <span className={s.figSub}>{c.hint}</span>
            </button>
          );
        })}
      </section>

      <section className={s.ordPanel}>
        <div className={s.panelTabs}>
          <Tabs<PageTab>
            label="Products and stock movements"
            value={tab}
            onChange={setTab}
            items={[
              { key: 'products', label: 'Products', count: catalog.length },
              { key: 'movements', label: 'Stock movements', count: movements.length },
            ]}
          />
        </div>

        {tab === 'products' ? (
          <>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input
              type="search"
              placeholder="Search name, SKU or lot number"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search products"
            />
          </div>
          <FilterSelect
            label="Category"
            value={category}
            onChange={setCategory}
            options={[{ value: '', label: 'All' }, ...categories.map((c) => ({ value: c, label: c }))]}
          />
          <FilterSelect label="Show" value={filter} onChange={setFilter} options={FILTERS.map((f) => ({ value: f.key, label: f.label, hint: counts[f.key] }))} />
          <span className={s.ordCount}>
            {rows.length} product{rows.length === 1 ? '' : 's'}
            {filtered ? (
              <button type="button" className={s.ordClear} onClick={clearFilters}>
                Clear
              </button>
            ) : null}
          </span>
        </div>

        {rows.length ? (
          <div className={s.ordList}>
            <div className={cx(s.prdRow, s.prdHead)} aria-hidden="true">
              <span />
              <span>Product</span>
              <span>In stock</span>
              <span className={s.prdPrice}>Unit price</span>
              <span className={s.prdExpiryCol}>Lot / expiry</span>
              <span>Visibility</span>
              <span>Actions</span>
            </div>
            {productPage.items.map((item) => {
              const level = STOCK_LEVEL_META[stockLevel(item)];
              const visible = item.listed !== false;
              return (
                <div key={item.id} className={s.prdRow}>
                  <span className={s.prdThumb} aria-hidden="true">
                    <Icon name="box" size={18} />
                  </span>
                  <button type="button" className={s.prdMain} onClick={() => openProduct(item.id)}>
                    <span className={s.prdName}>{item.name}</span>
                    <span className={s.prdMeta}>
                      {item.category}
                      {item.sku ? <> · <span className={s.ref}>{item.sku}</span></> : null}
                    </span>
                  </button>
                  <span className={s.prdStock}>
                    <span className={s.prdQty}>{quantityLabel(item.quantity, item.unit)}</span>
                    {level.tone !== 'ok' ? <Pill tone={level.tone}>{level.label}</Pill> : null}
                  </span>
                  <span className={s.prdPrice}>
                    {Number(item.price) > 0 ? <span className={s.prdQty}>{money(item.price, currency)}</span> : <span className={s.prdDim}>On request</span>}
                  </span>
                  <span className={s.prdExpiryCol}>
                    <ExpiryCell item={item} />
                  </span>
                  <span className={s.prdVis}>
                    <Switch
                      checked={visible}
                      disabled={togglingId === item.id}
                      onChange={(next) => toggleVisibility(item, next)}
                      label={visible ? 'Visible' : 'Private'}
                    />
                  </span>
                  <span className={s.prdMenu}>
                    <RowActions>
                      <ActionButton icon="eye" label="View" onClick={() => openProduct(item.id)} />
                      <ActionButton icon="trash" label={`Remove ${item.name}`} iconOnly danger onClick={() => setDeleting(item)} />
                    </RowActions>
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}
        {rows.length ? (
          <Pagination {...productPage} noun="product" />
        ) : catalog.length ? (
          <EmptyState
            icon="search"
            title="No products match"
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
            title="Add your first product"
            body="Register the medical supplies you carry"
            action={
              <button type="button" className={s.btnPrimary} onClick={() => setEditing('new')}>
                <Icon name="plus" size={16} /> Add product
              </button>
            }
          />
        )}
          </>
        ) : (
          <>
            <div className={s.ordFilters} role="search">
              <div className={s.ordSearch}>
                <Icon name="search" size={17} />
                <input
                  type="search"
                  placeholder="Search product, reason, person or order"
                  value={mvQuery}
                  onChange={(e) => setMvQuery(e.target.value)}
                  aria-label="Search stock movements"
                />
              </div>
              <FilterSelect label="Type" value={mvKind} onChange={setMvKind} options={KIND_FILTERS} />
              <span className={s.ordCount}>
                {mvRows.length} movement{mvRows.length === 1 ? '' : 's'}
                {mvFiltered ? (
                  <button
                    type="button"
                    className={s.ordClear}
                    onClick={() => {
                      setMvQuery('');
                      setMvKind('all');
                    }}
                  >
                    Clear
                  </button>
                ) : null}
              </span>
            </div>
            {mvRows.length ? (
              <div className={s.ordList}>
                <div className={cx(s.mvRow, s.mvRowAct, s.ordHead)} aria-hidden="true">
                  <span>Product</span>
                  <span className={s.mvKind}>Movement</span>
                  <span className={s.ordHeadRight}>Quantity</span>
                  <span className={s.ordHeadRight}>When</span>
                  <span className={s.ordHeadRight}>Actions</span>
                </div>
                {mvPage.items.map((m) => {
                  const meta = MOVEMENT_META[m.kind];
                  return (
                    <div key={m.id} className={cx(s.mvRow, s.mvRowAct)}>
                      <span className={s.prdMain}>
                        <span className={s.prdName}>{m.name}</span>
                        <span className={s.prdMeta}>
                          {m.reason || meta.label}
                          {m.actor ? ` · ${m.actor}` : ''}
                        </span>
                      </span>
                      <span className={s.mvKind}>
                        <Pill tone={meta.tone}>{meta.label}</Pill>
                      </span>
                      <span className={cx(s.mvDelta, m.delta > 0 && s.mvIn)}>
                        {m.delta ? `${m.delta > 0 ? '+' : '−'}${Math.abs(m.delta).toLocaleString()} ${m.unit}` : '—'}
                      </span>
                      <span className={s.ordWhen} title={dateTime(m.at)}>
                        {relativeTime(m.at)}
                      </span>
                      <RowActions>
                        <ActionButton icon="eye" label="View" onClick={() => openMovement(m.id)} />
                      </RowActions>
                    </div>
                  );
                })}
              </div>
            ) : null}
            {mvRows.length ? (
              <Pagination {...mvPage} noun="movement" />
            ) : (
              <EmptyState
                icon="layers"
                title={movements.length ? 'No movements match' : 'No stock movements yet'}
                body={movements.length ? 'Try another search or type' : 'Stock in, stock out and product changes show here'}
              />
            )}
          </>
        )}
      </section>

      {modals}
    </div>
  );
}

/* ── Product page ─────────────────────────────────────────────────────────── */

function ProductDetail({
  item,
  movements,
  currency,
  toggling,
  onBack,
  onEdit,
  onAdjust,
  onToggleVisibility,
  onRemove,
  onOpenMovement,
}: {
  item: SupplierCatalogItem;
  movements: StockMovement[];
  currency: string;
  toggling: boolean;
  onBack: () => void;
  onEdit: () => void;
  onAdjust: (direction: 'in' | 'out') => void;
  onToggleVisibility: (next: boolean) => void;
  onRemove: () => void;
  onOpenMovement: (id: string) => void;
}) {
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    topRef.current?.scrollIntoView({ block: 'start' });
  }, [item.id]);

  const historyPage = usePaged(movements, 8, item.id);
  const level = stockLevel(item);
  const levelMeta = STOCK_LEVEL_META[level];
  const unit = item.unit || 'units';
  const qty = Number(item.quantity) || 0;
  const min = Number(item.minThreshold) || 0;
  const price = Number(item.price) || 0;
  /* Same fallback the form uses when no maximum was entered. */
  const max = Number(item.maxThreshold) || 0;
  const cap = max > 0 ? Math.max(max, qty, min, 1) : Math.max(100, min * 4, qty);
  const expiryDays = daysToExpiry(item);
  const visible = item.listed !== false;

  const expiryValue = item.expiryDate ? shortDate(item.expiryDate) : '—';
  const expiryHint =
    expiryDays == null
      ? 'No expiry date recorded'
      : expiryDays < 0
        ? `Expired ${Math.abs(expiryDays)} days ago`
        : expiryDays === 0
          ? 'Expires today'
          : `${expiryDays} days left`;

  const details: { label: string; value: ReactNode }[] = [
    { label: 'Category', value: item.category || '—' },
    { label: 'Unit', value: unit },
    { label: 'Unit price', value: price > 0 ? money(price, currency) : 'On request' },
    { label: 'SKU', value: item.sku ? <span className={cx(s.ref, s.pdRef)}>{item.sku}</span> : '—' },
    { label: 'Lot number', value: item.batchNumber ? <span className={cx(s.ref, s.pdRef)}>{item.batchNumber}</span> : '—' },
    { label: 'Expiry date', value: expiryValue },
    { label: 'Storage location', value: item.storageLocation || '—' },
    { label: 'Max stock', value: item.maxThreshold ? quantityLabel(item.maxThreshold, unit) : '—' },
  ];

  return (
    <div className={s.page} ref={topRef}>
      <button type="button" className={s.pdBack} onClick={onBack}>
        <Icon name="chevronRight" size={16} className={s.pdBackIcon} /> Products & stock
      </button>

      <header className={s.pdHead}>
        <span className={s.pdThumb} aria-hidden="true">
          <Icon name="box" size={26} />
        </span>
        <div className={s.pdTitleBlock}>
          <h1 className={s.title}>{item.name}</h1>
          <p className={s.pdMeta}>
            <span>{item.category}</span>
            {item.sku ? (
              <>
                <span aria-hidden="true">·</span>
                <span className={s.ref}>{item.sku}</span>
              </>
            ) : null}
            <span aria-hidden="true">·</span>
            <Pill tone={visible ? 'ok' : 'neutral'}>{visible ? 'Visible to facilities' : 'Private'}</Pill>
          </p>
        </div>
        <div className={s.pdActions}>
          <button type="button" className={s.btn} onClick={onEdit}>
            <Icon name="edit" size={16} /> Edit details
          </button>
          <button type="button" className={s.btn} onClick={() => onAdjust('out')}>
            <Icon name="arrowUp" size={16} /> Stock out
          </button>
          <button type="button" className={s.btnPrimary} onClick={() => onAdjust('in')}>
            <Icon name="arrowDown" size={16} /> Stock in
          </button>
        </div>
      </header>

      <section className={s.figRow} aria-label="Product summary">
        <div className={cx(s.fig, s.figDark)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>In stock</span>
            <span className={s.figIcon}>
              <Icon name="layers" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{qty.toLocaleString()}</span>
          <span className={s.figSub}>{level === 'ok' ? unit : `${unit} · ${levelMeta.label}`}</span>
        </div>
        <div className={s.fig}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Stock value</span>
            <span className={s.figIcon}>
              <Icon name="wallet" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{price > 0 ? compactMoney(qty * price, currency) : '—'}</span>
          <span className={s.figSub}>{price > 0 ? `${money(price, currency)} per unit` : 'Price on request'}</span>
        </div>
        <div className={cx(s.fig, s.figDark)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Reorder at</span>
            <span className={s.figIcon}>
              <Icon name="alert" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{min.toLocaleString()}</span>
          <span className={s.figSub}>{min > 0 ? `Alert at or below ${quantityLabel(min, unit)}` : 'No reorder level set'}</span>
        </div>
        <div className={s.fig}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Expiry</span>
            <span className={s.figIcon}>
              <Icon name="clock" size={18} />
            </span>
          </span>
          <span className={cx(s.figValue, s.pdFigDate, expiryDays != null && expiryDays < 0 && s.pdBad, expiryDays != null && expiryDays >= 0 && expiryDays <= EXPIRY_WARNING_DAYS && s.pdWarn)}>
            {expiryValue}
          </span>
          <span className={s.figSub}>{expiryHint}</span>
        </div>
      </section>

      <div className={s.mainGrid}>
        <div className={s.stack}>
          <section className={s.ordPanel}>
            <div className={s.prdPanelHead}>
              <h2 className={s.panelTitle}>Stock level</h2>
              <Pill tone={levelMeta.tone}>{levelMeta.label}</Pill>
            </div>
            <div className={s.pdGaugeBody}>
              <StockGauge
                qty={qty}
                cap={cap}
                min={min}
                unit={unit}
                level={level}
              />
              <dl className={s.pdGaugeStats}>
                <div>
                  <dt>On hand</dt>
                  <dd>{quantityLabel(qty, unit)}</dd>
                </div>
                <div>
                  <dt>Reorder at</dt>
                  <dd>{min > 0 ? quantityLabel(min, unit) : 'Not set'}</dd>
                </div>
                <div>
                  <dt>{min > 0 && qty <= min ? 'To reach reorder level' : 'Before reorder'}</dt>
                  <dd className={cx(min > 0 && qty <= min && s.pdWarn)}>
                    {min > 0 ? quantityLabel(Math.abs(qty - min), unit) : '—'}
                  </dd>
                </div>
                <div>
                  <dt>{max > 0 ? 'Room to max stock' : 'Capacity (estimated)'}</dt>
                  <dd>{quantityLabel(max > 0 ? Math.max(0, max - qty) : cap, unit)}</dd>
                </div>
              </dl>
            </div>
          </section>

          <section className={s.ordPanel}>
            <div className={s.prdPanelHead}>
              <h2 className={s.panelTitle}>Stock history</h2>
              <span className={s.ordPanelMeta}>
                {movements.length} movement{movements.length === 1 ? '' : 's'}
              </span>
            </div>
            {movements.length ? (
              <div className={s.ordList}>
                {historyPage.items.map((m) => {
                  const meta = MOVEMENT_META[m.kind];
                  return (
                    <div key={m.id} className={cx(s.pdMvRow, s.pdMvRowAct)}>
                      <span className={s.prdMain}>
                        <span className={s.prdName}>{m.reason || meta.label}</span>
                        <span className={s.prdMeta}>
                          {dateTime(m.at)}
                          {m.actor ? ` · ${m.actor}` : ''}
                        </span>
                      </span>
                      <span className={s.mvKind}>
                        <Pill tone={meta.tone}>{meta.label}</Pill>
                      </span>
                      <span className={cx(s.mvDelta, m.delta > 0 && s.mvIn)}>
                        {m.delta ? `${m.delta > 0 ? '+' : '−'}${Math.abs(m.delta).toLocaleString()}` : '—'}
                      </span>
                      <span className={s.ordWhen}>{m.quantityAfter != null ? `${m.quantityAfter.toLocaleString()} after` : ''}</span>
                      <RowActions>
                        <ActionButton icon="eye" label="View" onClick={() => onOpenMovement(m.id)} />
                      </RowActions>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState icon="layers" title="No movements yet" body="Stock in and stock out for this product show here" />
            )}
            <Pagination {...historyPage} noun="movement" />
          </section>
        </div>

        <div className={s.stack}>
          <section className={s.ordPanel}>
            <div className={s.prdPanelHead}>
              <h2 className={s.panelTitle}>Details</h2>
              <button type="button" className={s.ordClear} onClick={onEdit}>
                Edit
              </button>
            </div>
            <dl className={s.pdList}>
              {details.map((d) => (
                <div key={d.label} className={s.pdListRow}>
                  <dt>{d.label}</dt>
                  <dd>{d.value}</dd>
                </div>
              ))}
              <div className={s.pdListRow}>
                <dt>Visible to facilities</dt>
                <dd>
                  <Switch checked={visible} disabled={toggling} onChange={onToggleVisibility} label={visible ? 'Visible' : 'Private'} />
                </dd>
              </div>
            </dl>
            {item.description ? (
              <div className={s.pdDescription}>
                <span className={s.pdDescLabel}>Description</span>
                <p>{item.description}</p>
              </div>
            ) : null}
          </section>

          <button type="button" className={s.pdRemove} onClick={onRemove}>
            <Icon name="trash" size={16} /> Remove product
          </button>
        </div>
      </div>
    </div>
  );
}

/** Half-circle gauge: stock on hand against capacity, with the reorder level marked. */
function StockGauge({ qty, cap, min, unit, level }: { qty: number; cap: number; min: number; unit: string; level: 'ok' | 'low' | 'out' }) {
  const fill = Math.max(0, Math.min(100, (qty / cap) * 100));
  const reorder = Math.max(0, Math.min(100, (min / cap) * 100));
  const arc = 'M 20 100 A 80 80 0 0 1 180 100';
  /* Point on the arc at p% (0 = left end, 100 = right end), at radius r. */
  const at = (p: number, r: number) => {
    const a = Math.PI - (p / 100) * Math.PI;
    return { x: 100 + r * Math.cos(a), y: 100 - r * Math.sin(a) };
  };
  const t1 = at(reorder, 64);
  const t2 = at(reorder, 96);
  return (
    <div
      className={cx(s.gauge, level === 'low' && s.gaugeLow, level === 'out' && s.gaugeOut)}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={cap}
      aria-valuenow={qty}
      aria-label={`${quantityLabel(qty, unit)} on hand of ${quantityLabel(cap, unit)} capacity`}
    >
      <svg viewBox="0 0 200 112" aria-hidden="true">
        <path d={arc} className={s.gaugeTrack} pathLength={100} />
        {min > 0 ? <path d={arc} className={s.gaugeZone} pathLength={100} strokeDasharray={`${reorder} 100`} /> : null}
        {fill > 0 ? <path d={arc} className={s.gaugeFill} pathLength={100} strokeDasharray={`${fill} 100`} /> : null}
        {min > 0 ? <line x1={t1.x} y1={t1.y} x2={t2.x} y2={t2.y} className={s.gaugeTick} /> : null}
      </svg>
      <span className={s.gaugeLabel}>
        <span className={s.gaugeQty}>{qty.toLocaleString()}</span>
        <span className={s.gaugeCap}>
          {unit} of {cap.toLocaleString()}
        </span>
      </span>
    </div>
  );
}

/* ── Movement page ────────────────────────────────────────────────────────── */

const MOVEMENT_ICON: Record<StockMovement['kind'], IconName> = {
  created: 'box',
  received: 'arrowDown',
  issued: 'arrowUp',
  updated: 'edit',
  deleted: 'trash',
};

function signedQty(delta: number) {
  return delta ? `${delta > 0 ? '+' : '−'}${Math.abs(delta).toLocaleString()}` : '0';
}

function MovementDetail({
  movement: m,
  product,
  siblings,
  onBack,
  onOpenMovement,
  onOpenProduct,
}: {
  movement: StockMovement;
  product: SupplierCatalogItem | null;
  siblings: StockMovement[];
  onBack: () => void;
  onOpenMovement: (id: string) => void;
  onOpenProduct?: () => void;
}) {
  const navigate = useNavigate();
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    topRef.current?.scrollIntoView({ block: 'start' });
  }, [m.id]);

  const meta = MOVEMENT_META[m.kind];
  const unit = m.unit || product?.unit || 'units';
  const after = m.quantityAfter;
  const before = after != null ? after - m.delta : null;
  const now = product ? Number(product.quantity) || 0 : null;
  const others = siblings.filter((x) => x.id !== m.id);
  const othersPage = usePaged(others, 8, m.id);

  const details: { label: string; value: ReactNode }[] = [
    { label: 'Movement', value: <Pill tone={meta.tone}>{meta.label}</Pill> },
    {
      label: 'Product',
      value: onOpenProduct ? (
        <button type="button" className={s.ordClear} onClick={onOpenProduct}>
          {m.name}
        </button>
      ) : (
        m.name
      ),
    },
    { label: 'Quantity', value: m.delta ? quantityLabel(Math.abs(m.delta), unit) : '—' },
    { label: 'Balance before', value: before != null ? quantityLabel(before, unit) : '—' },
    { label: 'Balance after', value: after != null ? quantityLabel(after, unit) : '—' },
    ...(m.orderId
      ? [
          {
            label: 'Purchase order',
            value: (
              <button
                type="button"
                className={cx(s.ordClear, s.ref)}
                onClick={() => navigate(`/app/supplier/orders?stage=all&order=${encodeURIComponent(m.orderId)}`)}
              >
                {m.orderRef || 'Open order'}
              </button>
            ),
          },
        ]
      : []),
    { label: 'Reason', value: m.reason || '—' },
    { label: 'Recorded by', value: m.actor || '—' },
    { label: 'Date & time', value: dateTime(m.at) },
    { label: 'Record', value: <span className={cx(s.ref, s.pdRef)}>{m.id.slice(-8).toUpperCase()}</span> },
  ];

  return (
    <div className={s.page} ref={topRef}>
      <button type="button" className={s.pdBack} onClick={onBack}>
        <Icon name="chevronRight" size={16} className={s.pdBackIcon} /> Back
      </button>

      <header className={s.pdHead}>
        <span
          className={cx(s.pdThumb, m.kind === 'received' && s.mvThumbIn, m.kind === 'issued' && s.mvThumbOut)}
          aria-hidden="true"
        >
          <Icon name={MOVEMENT_ICON[m.kind]} size={26} />
        </span>
        <div className={s.pdTitleBlock}>
          <h1 className={s.title}>{m.name}</h1>
          <p className={s.pdMeta}>
            <Pill tone={meta.tone}>{meta.label}</Pill>
            <span aria-hidden="true">·</span>
            <span>{dateTime(m.at)}</span>
            {m.actor ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{m.actor}</span>
              </>
            ) : null}
          </p>
        </div>
        {onOpenProduct ? (
          <div className={s.pdActions}>
            <button type="button" className={s.btnPrimary} onClick={onOpenProduct}>
              <Icon name="box" size={16} /> Open product
            </button>
          </div>
        ) : null}
      </header>

      <section className={s.figRow} aria-label="Movement summary">
        <div className={cx(s.fig, s.figDark)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Quantity</span>
            <span className={s.figIcon}>
              <Icon name={MOVEMENT_ICON[m.kind]} size={18} />
            </span>
          </span>
          <span className={s.figValue}>{signedQty(m.delta)}</span>
          <span className={s.figSub}>{unit}</span>
        </div>
        <div className={s.fig}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Before</span>
            <span className={s.figIcon}>
              <Icon name="layers" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{before != null ? before.toLocaleString() : '—'}</span>
          <span className={s.figSub}>{unit} on hand</span>
        </div>
        <div className={cx(s.fig, s.figDark)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>After</span>
            <span className={s.figIcon}>
              <Icon name="layers" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{after != null ? after.toLocaleString() : '—'}</span>
          <span className={s.figSub}>{unit} on hand</span>
        </div>
        <div className={s.fig}>
          <span className={s.figTop}>
            <span className={s.figLabel}>In stock now</span>
            <span className={s.figIcon}>
              <Icon name="box" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{now != null ? now.toLocaleString() : '—'}</span>
          <span className={s.figSub}>{product ? unit : 'Product removed'}</span>
        </div>
      </section>

      <div className={s.mainGrid}>
        <div className={s.stack}>
          <section className={s.ordPanel}>
            <div className={s.prdPanelHead}>
              <h2 className={s.panelTitle}>Balance change</h2>
            </div>
            <div className={s.mvFlow}>
              <div className={s.mvFlowStep}>
                <span className={s.mvFlowLabel}>Before</span>
                <span className={s.mvFlowValue}>{before != null ? quantityLabel(before, unit) : '—'}</span>
              </div>
              <Icon name="chevronRight" size={20} className={s.mvFlowArrow} />
              <div className={s.mvFlowStep}>
                <span className={s.mvFlowLabel}>{meta.label}</span>
                <span className={cx(s.mvFlowValue, m.delta > 0 && s.mvIn, m.delta < 0 && s.pdWarn)}>
                  {signedQty(m.delta)} {unit}
                </span>
              </div>
              <Icon name="chevronRight" size={20} className={s.mvFlowArrow} />
              <div className={s.mvFlowStep}>
                <span className={s.mvFlowLabel}>After</span>
                <span className={s.mvFlowValue}>{after != null ? quantityLabel(after, unit) : '—'}</span>
              </div>
            </div>
          </section>

          <section className={s.ordPanel}>
            <div className={s.prdPanelHead}>
              <h2 className={s.panelTitle}>Other movements for this product</h2>
              <span className={s.ordPanelMeta}>{others.length}</span>
            </div>
            {others.length ? (
              <div className={s.ordList}>
                {othersPage.items.map((x) => {
                  const xm = MOVEMENT_META[x.kind];
                  return (
                    <div key={x.id} className={cx(s.pdMvRow, s.pdMvRowAct)}>
                      <span className={s.prdMain}>
                        <span className={s.prdName}>{x.reason || xm.label}</span>
                        <span className={s.prdMeta}>
                          {dateTime(x.at)}
                          {x.actor ? ` · ${x.actor}` : ''}
                        </span>
                      </span>
                      <span className={s.mvKind}>
                        <Pill tone={xm.tone}>{xm.label}</Pill>
                      </span>
                      <span className={cx(s.mvDelta, x.delta > 0 && s.mvIn)}>{x.delta ? signedQty(x.delta) : '—'}</span>
                      <span className={s.ordWhen}>{x.quantityAfter != null ? `${x.quantityAfter.toLocaleString()} after` : ''}</span>
                      <RowActions>
                        <ActionButton icon="eye" label="View" onClick={() => onOpenMovement(x.id)} />
                      </RowActions>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState icon="layers" title="No other movements" body="This is the only record for this product" />
            )}
            <Pagination {...othersPage} noun="movement" />
          </section>
        </div>

        <div className={s.stack}>
          <section className={s.ordPanel}>
            <div className={s.prdPanelHead}>
              <h2 className={s.panelTitle}>Details</h2>
            </div>
            <dl className={s.pdList}>
              {details.map((d) => (
                <div key={d.label} className={s.pdListRow}>
                  <dt>{d.label}</dt>
                  <dd>{d.value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <p className={cx(s.small, s.muted)}>Movements are part of your stock record and cannot be edited or removed. To correct one, record a stock in or stock out.</p>
        </div>
      </div>
    </div>
  );
}

/* ── Add / edit product ──────────────────────────────────────────────────── */

interface ProductForm {
  name: string;
  category: string;
  sku: string;
  unit: string;
  quantity: string;
  minThreshold: string;
  maxThreshold: string;
  price: string;
  batchNumber: string;
  expiryDate: string;
  storageLocation: string;
  description: string;
  listed: boolean;
}

function toForm(item: SupplierCatalogItem | null): ProductForm {
  return {
    name: item?.name || '',
    category: item?.category || HEALTHCARE_STOCK_CATEGORIES[1],
    sku: item?.sku || '',
    unit: item?.unit || 'units',
    quantity: item ? String(item.quantity ?? 0) : '',
    minThreshold: item ? String(item.minThreshold ?? 0) : '',
    maxThreshold: item && item.maxThreshold ? String(item.maxThreshold) : '',
    price: item && Number(item.price) > 0 ? String(item.price) : '',
    batchNumber: item?.batchNumber || '',
    expiryDate: item?.expiryDate || '',
    storageLocation: item?.storageLocation || '',
    description: item?.description || '',
    listed: item ? item.listed !== false : true,
  };
}

function hasExtraDetails(f: ProductForm) {
  return Boolean(f.sku || f.batchNumber || f.expiryDate || f.storageLocation || f.maxThreshold || f.description);
}

function ProductModal({ item, onClose }: { item: SupplierCatalogItem | null; onClose: () => void }) {
  const { upsertSupplierCatalogItem, state, currency } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const [form, setForm] = useState<ProductForm>(() => toForm(item));
  const [more, setMore] = useState(() => hasExtraDetails(toForm(item)));
  const [busy, setBusy] = useState(false);
  const moreId = useId();
  const isNew = !item;
  const unit = form.unit.trim() || 'units';

  const nameOptions = useMemo(() => {
    const q = form.name.trim().toLowerCase();
    if (q.length < 2) return [];
    const seen = new Set<string>();
    return (state.masterStock || [])
      .filter((m) => m.name.toLowerCase().includes(q) && !seen.has(m.name) && seen.add(m.name))
      .slice(0, 12)
      .map((m) => ({ value: m.name, label: m.name, hint: m.category }));
  }, [form.name, state.masterStock]);

  function set<K extends keyof ProductForm>(key: K, value: ProductForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function onNameChange(value: string) {
    const exact = (state.masterStock || []).find((m) => m.name.toLowerCase() === value.trim().toLowerCase());
    setForm((f) => ({
      ...f,
      name: value,
      ...(exact && isNew
        ? {
            unit: exact.unit || f.unit,
            category: HEALTHCARE_STOCK_CATEGORIES.includes(exact.category) ? exact.category : f.category,
            description: f.description || exact.description || '',
          }
        : {}),
    }));
  }

  async function save() {
    if (!form.name.trim()) {
      showFlash('Enter the product name.', 'warn');
      return;
    }
    const qty = Math.max(0, Math.floor(Number(form.quantity) || 0));
    const min = Math.max(0, Math.floor(Number(form.minThreshold) || 0));
    const maxRaw = Math.floor(Number(form.maxThreshold) || 0);
    const max = maxRaw > 0 ? Math.max(maxRaw, min) : Math.max(100, min * 4, qty);
    setBusy(true);
    try {
      await upsertSupplierCatalogItem({
        id: item?.id,
        name: form.name.trim(),
        category: form.category,
        sku: form.sku.trim(),
        unit,
        quantity: isNew ? qty : item.quantity,
        minThreshold: min,
        maxThreshold: max,
        price: Math.max(0, Number(form.price) || 0),
        batchNumber: form.batchNumber.trim(),
        expiryDate: form.expiryDate,
        storageLocation: form.storageLocation.trim(),
        description: form.description.trim(),
        listed: form.listed,
      });
      showFlash(isNew ? `${form.name.trim()} was added to your products.` : 'Product details saved.', 'ok');
      onClose();
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not save the product.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      width={640}
      title={isNew ? 'Add product' : 'Edit product'}
      subtitle={isNew ? undefined : item?.name}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={save} disabled={busy}>
            {busy ? 'Saving…' : isNew ? 'Add product' : 'Save changes'}
          </button>
        </>
      }
    >
      <form
        className={s.prdForm}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Product name">
          <Combobox
            label="Product name"
            value={form.name}
            onChange={onNameChange}
            options={nameOptions}
            filter={false}
            placeholder="Search the catalogue or type a name"
            autoFocus
          />
        </Field>

        <div className={s.formGrid}>
          <Field label="Category">
            <Select
              label="Category"
              value={form.category}
              onChange={(v) => set('category', v)}
              options={[...new Set([...HEALTHCARE_STOCK_CATEGORIES, form.category])].map((c) => ({ value: c, label: c }))}
            />
          </Field>
          <Field label="Unit">
            <Combobox label="Unit" value={form.unit} onChange={(v) => set('unit', v)} options={UNIT_CHOICES} placeholder="units" />
          </Field>
        </div>

        <div className={s.prdGrid3}>
          {isNew ? (
            <Field label="Opening stock">
              <div className={s.inputAffix}>
                <input className={s.input} type="number" min={0} inputMode="numeric" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} placeholder="0" />
                <span className={s.affix}>{unit}</span>
              </div>
            </Field>
          ) : (
            <Field label="In stock">
              <input className={s.input} value={quantityLabel(item.quantity, item.unit)} disabled />
            </Field>
          )}
          <Field label="Reorder at">
            <div className={s.inputAffix}>
              <input className={s.input} type="number" min={0} inputMode="numeric" value={form.minThreshold} onChange={(e) => set('minThreshold', e.target.value)} placeholder="0" />
              <span className={s.affix}>{unit}</span>
            </div>
          </Field>
          <Field label="Unit price">
            <div className={s.inputAffix}>
              <input className={s.input} type="number" min={0} inputMode="decimal" value={form.price} onChange={(e) => set('price', e.target.value)} placeholder="On request" />
              <span className={s.affix}>{currency}</span>
            </div>
          </Field>
        </div>

        <div className={s.prdToggleRow}>
          <span className={s.prdToggleText}>
            <Icon name={form.listed ? 'eye' : 'eyeOff'} size={18} />
            Visible to health facilities
          </span>
          <Switch checked={form.listed} onChange={(v) => set('listed', v)} />
        </div>

        <button type="button" className={s.prdMoreBtn} aria-expanded={more} aria-controls={moreId} onClick={() => setMore((v) => !v)}>
          <Icon name="chevronDown" size={16} className={cx(s.prdMoreChevron, more && s.prdMoreOpen)} />
          Batch, expiry & more
        </button>

        {more ? (
          <div id={moreId} className={s.prdGrid3}>
            <Field label="Lot number">
              <input className={s.input} value={form.batchNumber} onChange={(e) => set('batchNumber', e.target.value)} />
            </Field>
            <Field label="Expiry date">
              <input className={s.input} type="date" value={form.expiryDate} onChange={(e) => set('expiryDate', e.target.value)} />
            </Field>
            <Field label="Max stock">
              <div className={s.inputAffix}>
                <input className={s.input} type="number" min={0} inputMode="numeric" value={form.maxThreshold} onChange={(e) => set('maxThreshold', e.target.value)} />
                <span className={s.affix}>{unit}</span>
              </div>
            </Field>
            <Field label="SKU">
              <input className={s.input} value={form.sku} onChange={(e) => set('sku', e.target.value)} placeholder="Auto" />
            </Field>
            <div className={s.prdSpan2}>
              <Field label="Storage location">
                <input className={s.input} value={form.storageLocation} onChange={(e) => set('storageLocation', e.target.value)} placeholder="e.g. Warehouse A, cold room" />
              </Field>
            </div>
            <div className={s.span2}>
              <Field label="Description">
                <textarea
                  className={s.textarea}
                  value={form.description}
                  onChange={(e) => set('description', e.target.value)}
                  placeholder="Strength, pack size, brand…"
                  rows={3}
                />
              </Field>
            </div>
          </div>
        ) : null}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

/* ── Stock in / out ──────────────────────────────────────────────────────── */

function AdjustModal({ item, direction, onClose }: { item: SupplierCatalogItem; direction: 'in' | 'out'; onClose: () => void }) {
  const { adjustSupplierStock, orders, movements } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const reasons = direction === 'in' ? STOCK_IN_REASONS : STOCK_OUT_REASONS;
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState(reasons[0]);
  const [other, setOther] = useState('');
  const [orderId, setOrderId] = useState('');
  const [busy, setBusy] = useState(false);

  /* Approved orders that ask for this product and have no stock out recorded for it yet. */
  const deliverable = useMemo(() => {
    if (direction !== 'out') return [];
    return orders
      .filter((o) => DELIVERABLE_STAGES.includes(o.stage))
      .map((o) => {
        const line = o.lines.find((l) => lineMatchesProduct(l, item.name) && deliveredQty(l) > 0);
        return line ? { order: o, qty: deliveredQty(line) } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x && !stockOutRecorded(movements, x.order.id, item.id));
  }, [direction, orders, movements, item.id, item.name]);

  const supplied = direction === 'out' && reason === SUPPLIED_REASON;
  const linked = supplied ? deliverable.find((d) => d.order.id === orderId) || null : null;

  function pickOrder(id: string) {
    setOrderId(id);
    const d = deliverable.find((x) => x.order.id === id);
    if (d) setQty(String(d.qty));
  }

  const n = Math.floor(Number(qty) || 0);
  const after = direction === 'in' ? item.quantity + n : item.quantity - n;
  const tooMany = direction === 'out' && n > item.quantity;

  async function save() {
    if (n <= 0) {
      showFlash('Enter a quantity above zero.', 'warn');
      return;
    }
    if (tooMany) {
      showFlash(`Only ${quantityLabel(item.quantity, item.unit)} in stock.`, 'warn');
      return;
    }
    setBusy(true);
    try {
      await adjustSupplierStock(item.id, {
        direction,
        quantity: n,
        reason: linked ? suppliedReason(linked.order) : reason === 'Other' ? other.trim() || 'Other' : reason,
        ...(linked ? { orderId: linked.order.id, orderRef: linked.order.ref } : {}),
      });
      showFlash(
        direction === 'in'
          ? `Received ${n} ${item.unit} of ${item.name}.`
          : linked
            ? `Issued ${n} ${item.unit} of ${item.name} for ${linked.order.ref}.`
            : `Issued ${n} ${item.unit} of ${item.name}.`,
        'ok'
      );
      onClose();
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not record the movement.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      width={520}
      title={direction === 'in' ? 'Record stock in' : 'Record stock out'}
      subtitle={item.name}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={save} disabled={busy || tooMany}>
            {busy ? 'Saving…' : 'Record movement'}
          </button>
        </>
      }
    >
      <div className={s.formGrid}>
        <Field label="Reason">
          <Select
            label="Reason"
            value={reason}
            onChange={(r) => {
              setReason(r);
              if (r !== SUPPLIED_REASON && orderId) {
                setOrderId('');
                setQty('');
              }
            }}
            options={[...reasons, 'Other'].map((r) => ({ value: r, label: r }))}
          />
        </Field>
        <Field label={`Quantity (${item.unit || 'units'})`}>
          <input
            className={s.input}
            type="number"
            min={1}
            inputMode="numeric"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            readOnly={!!linked}
            autoFocus={direction === 'in'}
            placeholder="0"
          />
        </Field>
        {supplied ? (
          <Field label="Purchase order" span2 hint={linked ? `Quantity taken from ${linked.order.ref}` : undefined}>
            {deliverable.length ? (
              <Select
                label="Purchase order"
                value={orderId}
                onChange={pickOrder}
                options={[
                  { value: '', label: 'Not linked to an order' },
                  ...deliverable.map((d) => ({
                    value: d.order.id,
                    label: `${d.order.ref} · ${d.order.facility}`,
                    hint: quantityLabel(d.qty, item.unit),
                  })),
                ]}
              />
            ) : (
              <p className={s.adjNoOrders}>No approved orders waiting for {item.name}</p>
            )}
          </Field>
        ) : null}
        {reason === 'Other' ? (
          <Field label="Describe the reason" span2>
            <input className={s.input} value={other} onChange={(e) => setOther(e.target.value)} />
          </Field>
        ) : null}
      </div>
      {tooMany ? (
        <Callout tone="bad" icon="alert" title="Not enough stock">
          You only have {quantityLabel(item.quantity, item.unit)} on hand.
        </Callout>
      ) : (
        <div className={s.totals} style={{ justifySelf: 'stretch', width: 'auto' }}>
          <div className={s.totalRow}>
            <span className={s.muted}>Current stock</span>
            <span>{quantityLabel(item.quantity, item.unit)}</span>
          </div>
          <div className={s.totalRow}>
            <span className={s.muted}>{direction === 'in' ? 'Adding' : 'Removing'}</span>
            <span>{n ? `${direction === 'in' ? '+' : '−'}${n.toLocaleString()}` : '—'}</span>
          </div>
          <div className={cx(s.totalRow, s.totalGrand)}>
            <span>After this movement</span>
            <span>{quantityLabel(Math.max(0, after), item.unit)}</span>
          </div>
        </div>
      )}
    </Modal>
  );
}
