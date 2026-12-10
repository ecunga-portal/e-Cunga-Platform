import { useEffect, useId, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { HEALTHCARE_STOCK_CATEGORIES } from '../../../constants/ecosystemCatalog.ts';
import { UNIT_OPTION_PRESETS } from '../../../components/StockManagementModals.tsx';
import type { SupplierCatalogItem } from '../../../types/portal.ts';
import {
  Callout,
  EmptyState,
  Field,
  Icon,
  Menu,
  Modal,
  PageHeader,
  Pill,
  Segmented,
  StatTile,
  Switch,
  cx,
  styles as s,
} from './ui.tsx';
import {
  EXPIRY_WARNING_DAYS,
  MOVEMENT_META,
  STOCK_IN_REASONS,
  STOCK_LEVEL_META,
  STOCK_OUT_REASONS,
  daysToExpiry,
  money,
  quantityLabel,
  relativeTime,
  shortDate,
  stockLevel,
} from './supplierModel.ts';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

type Filter = 'all' | 'visible' | 'private' | 'low' | 'expiring';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'visible', label: 'Visible' },
  { key: 'private', label: 'Private' },
  { key: 'low', label: 'Low stock' },
  { key: 'expiring', label: 'Expiring' },
];

function isExpiring(item: SupplierCatalogItem) {
  const d = daysToExpiry(item);
  return d != null && d <= EXPIRY_WARNING_DAYS;
}

function ExpiryCell({ item }: { item: SupplierCatalogItem }) {
  const d = daysToExpiry(item);
  const batch = String(item.batchNumber || '').trim();
  if (d == null && !batch) return <span className={s.muted}>—</span>;
  return (
    <div>
      {batch ? <div className={s.cellTitle}>Lot {batch}</div> : null}
      {d != null ? (
        <div className={s.cellSub} style={d < 0 ? { color: 'var(--sp-bad)', fontWeight: 600 } : d <= EXPIRY_WARNING_DAYS ? { color: 'var(--sp-warn)', fontWeight: 600 } : undefined}>
          {d < 0 ? `Expired ${shortDate(item.expiryDate)}` : `Exp. ${shortDate(item.expiryDate)}${d <= EXPIRY_WARNING_DAYS ? ` · ${d} days` : ''}`}
        </div>
      ) : null}
    </div>
  );
}

export default function SupplierInventory() {
  const { catalog, movements, currency, upsertSupplierCatalogItem, deleteSupplierCatalogItem } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<SupplierCatalogItem | 'new' | null>(null);
  const [adjusting, setAdjusting] = useState<{ item: SupplierCatalogItem; direction: 'in' | 'out' } | null>(null);
  const [deleting, setDeleting] = useState<SupplierCatalogItem | null>(null);
  const [togglingId, setTogglingId] = useState('');

  /* `?new=1` (top-bar "Add product") opens the add form. */
  useEffect(() => {
    if (params.get('new') === '1') {
      setEditing('new');
      const p = new URLSearchParams(params);
      p.delete('new');
      setParams(p, { replace: true });
    }
  }, [params, setParams]);

  const stats = useMemo(() => {
    const visible = catalog.filter((c) => c.listed !== false).length;
    const low = catalog.filter((c) => stockLevel(c) !== 'ok').length;
    const expiring = catalog.filter(isExpiring).length;
    return { total: catalog.length, visible, private: catalog.length - visible, low, expiring };
  }, [catalog]);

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
      setDeleting(null);
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not remove the product.', 'error');
    }
  }

  const recent = movements.slice(0, 6);

  return (
    <div className={s.page}>
      <PageHeader
        eyebrow="Inventory"
        title="Products & stock"
        subtitle="Register the medical supplies you carry, keep quantities up to date and choose which products health facilities can see."
        actions={
          <button type="button" className={s.btnPrimary} onClick={() => setEditing('new')}>
            <Icon name="plus" size={16} /> Add product
          </button>
        }
      />

      <div className={s.statGrid}>
        <StatTile label="Registered products" value={stats.total} icon="box" hint={`${categories.filter((c) => catalog.some((x) => x.category === c)).length} categories`} />
        <StatTile label="Visible to facilities" value={stats.visible} icon="eye" tone="ok" hint={`${stats.private} private`} />
        <StatTile label="Low or out of stock" value={stats.low} icon="alert" tone={stats.low ? 'warn' : 'neutral'} hint="At or below reorder level" />
        <StatTile label="Expiring soon" value={stats.expiring} icon="clock" tone={stats.expiring ? 'bad' : 'neutral'} hint={`Within ${EXPIRY_WARNING_DAYS} days`} />
      </div>

      <section className={s.card}>
        <div className={s.toolbar}>
          <div className={s.searchWrap}>
            <Icon name="search" />
            <input
              className={s.input}
              type="search"
              placeholder="Search name, SKU or lot number"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search products"
            />
          </div>
          <select className={s.select} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <Segmented items={FILTERS} value={filter} onChange={setFilter} label="Filter products" />
        </div>

        {rows.length ? (
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Stock on hand</th>
                  <th className={s.alignRight}>Unit price</th>
                  <th>Lot / expiry</th>
                  <th>Visible to facilities</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const level = STOCK_LEVEL_META[stockLevel(item)];
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className={s.cellTitle}>{item.name}</div>
                        <div className={s.cellSub}>
                          {item.category}
                          {item.sku ? ` · ${item.sku}` : ''}
                        </div>
                      </td>
                      <td>
                        <div className={cx(s.cellTitle, s.num)}>{quantityLabel(item.quantity, item.unit)}</div>
                        <div style={{ marginTop: '0.3em' }}>
                          <Pill tone={level.tone}>{level.label}</Pill>
                        </div>
                      </td>
                      <td className={cx(s.alignRight, s.num)}>
                        {Number(item.price) > 0 ? (
                          <span className={s.strong}>{money(item.price, currency)}</span>
                        ) : (
                          <span className={s.muted}>Price on request</span>
                        )}
                      </td>
                      <td>
                        <ExpiryCell item={item} />
                      </td>
                      <td>
                        <Switch
                          checked={item.listed !== false}
                          disabled={togglingId === item.id}
                          onChange={(next) => toggleVisibility(item, next)}
                          label={item.listed !== false ? 'Visible' : 'Private'}
                        />
                      </td>
                      <td className={s.alignRight}>
                        <Menu label={`Actions for ${item.name}`}>
                          {(close) => (
                            <>
                              <button type="button" className={s.menuItem} onClick={() => { close(); setAdjusting({ item, direction: 'in' }); }}>
                                <Icon name="arrowDown" size={16} /> Record stock in
                              </button>
                              <button type="button" className={s.menuItem} onClick={() => { close(); setAdjusting({ item, direction: 'out' }); }}>
                                <Icon name="arrowUp" size={16} /> Record stock out
                              </button>
                              <button type="button" className={s.menuItem} onClick={() => { close(); setEditing(item); }}>
                                <Icon name="edit" size={16} /> Edit details
                              </button>
                              <button type="button" className={cx(s.menuItem, s.menuItemDanger)} onClick={() => { close(); setDeleting(item); }}>
                                <Icon name="trash" size={16} /> Remove product
                              </button>
                            </>
                          )}
                        </Menu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : catalog.length ? (
          <EmptyState icon="search" title="No products match these filters" body="Clear the search or choose another filter." />
        ) : (
          <EmptyState
            icon="box"
            title="Register your first product"
            body="Add the medical supplies you carry. You decide whether each one is visible to health facilities, and the price is optional."
            action={
              <button type="button" className={s.btnPrimary} onClick={() => setEditing('new')}>
                <Icon name="plus" size={16} /> Add product
              </button>
            }
          />
        )}
      </section>

      <section className={s.card}>
        <div className={s.cardHead}>
          <div>
            <h2 className={s.cardTitle}>Recent stock movements</h2>
            <p className={s.cardSub}>Every stock in, stock out and product change is recorded.</p>
          </div>
          <button type="button" className={s.btnGhost} onClick={() => navigate('/app/supplier/reports?tab=movements')}>
            Full movement report <Icon name="chevronRight" size={16} />
          </button>
        </div>
        {recent.length ? (
          <div className={s.tableWrap}>
            <table className={s.table}>
              <tbody>
                {recent.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div className={s.cellTitle}>{m.name}</div>
                      <div className={s.cellSub}>{m.reason || MOVEMENT_META[m.kind].label}</div>
                    </td>
                    <td>
                      <Pill tone={MOVEMENT_META[m.kind].tone}>{MOVEMENT_META[m.kind].label}</Pill>
                    </td>
                    <td className={cx(s.alignRight, s.num, s.strong)}>
                      {m.delta ? `${m.delta > 0 ? '+' : '−'}${Math.abs(m.delta).toLocaleString()} ${m.unit}` : '—'}
                    </td>
                    <td className={cx(s.alignRight, s.muted)}>{relativeTime(m.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="layers" title="No stock movements yet" body="Movements appear here when you add products or record stock in and out." />
        )}
      </section>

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
          <span className={s.strong}>{deleting?.name}</span> will be removed from your products and hidden from health facilities. The removal is kept in your
          stock movement history.
        </p>
      </Modal>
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

function ProductModal({ item, onClose }: { item: SupplierCatalogItem | null; onClose: () => void }) {
  const { upsertSupplierCatalogItem, state, currency } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const [form, setForm] = useState<ProductForm>(() => toForm(item));
  const [busy, setBusy] = useState(false);
  const nameListId = useId();
  const unitListId = useId();
  const isNew = !item;

  const suggestions = useMemo(() => {
    const q = form.name.trim().toLowerCase();
    if (q.length < 2) return [];
    return (state.masterStock || []).filter((m) => m.name.toLowerCase().includes(q)).slice(0, 12);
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
        unit: form.unit.trim() || 'units',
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
      width={720}
      title={isNew ? 'Add product' : 'Edit product'}
      subtitle={isNew ? 'Register a medical supply you can provide to health facilities.' : item?.name}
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
      <div className={s.formGrid}>
        <Field label="Product name" span2 hint="Start typing to pick from the national healthcare catalogue, or enter your own.">
          <input
            className={s.input}
            list={nameListId}
            value={form.name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="e.g. Surgical gloves, sterile, size 7.5"
            autoFocus
          />
          <datalist id={nameListId}>
            {suggestions.map((m) => (
              <option key={m._id} value={m.name}>
                {m.category}
              </option>
            ))}
          </datalist>
        </Field>
        <Field label="Category">
          <select className={s.select} style={{ width: '100%' }} value={form.category} onChange={(e) => set('category', e.target.value)}>
            {[...new Set([...HEALTHCARE_STOCK_CATEGORIES, form.category])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Unit of measure">
          <input className={s.input} list={unitListId} value={form.unit} onChange={(e) => set('unit', e.target.value)} />
          <datalist id={unitListId}>
            {UNIT_OPTION_PRESETS.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </Field>
        {isNew ? (
          <Field label="Opening stock" hint="Quantity you have on hand now.">
            <input className={s.input} type="number" min={0} inputMode="numeric" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} placeholder="0" />
          </Field>
        ) : (
          <Field label="Stock on hand" hint="Use “Record stock in / out” to change quantities.">
            <input className={s.input} value={quantityLabel(item.quantity, item.unit)} disabled />
          </Field>
        )}
        <Field label="Reorder level" hint="You are alerted at or below this quantity.">
          <input className={s.input} type="number" min={0} inputMode="numeric" value={form.minThreshold} onChange={(e) => set('minThreshold', e.target.value)} placeholder="0" />
        </Field>
        <Field label={`Unit price (${currency})`} optional hint="Leave empty to show “Price on request”.">
          <input className={s.input} type="number" min={0} inputMode="decimal" value={form.price} onChange={(e) => set('price', e.target.value)} placeholder="Price on request" />
        </Field>
        <Field label="SKU / product code" optional>
          <input className={s.input} value={form.sku} onChange={(e) => set('sku', e.target.value)} placeholder="Generated if empty" />
        </Field>
        <Field label="Lot / batch number" optional>
          <input className={s.input} value={form.batchNumber} onChange={(e) => set('batchNumber', e.target.value)} />
        </Field>
        <Field label="Expiry date" optional>
          <input className={s.input} type="date" value={form.expiryDate} onChange={(e) => set('expiryDate', e.target.value)} />
        </Field>
        <Field label="Storage location" optional>
          <input className={s.input} value={form.storageLocation} onChange={(e) => set('storageLocation', e.target.value)} placeholder="e.g. Warehouse A · cold room" />
        </Field>
        <Field label="Maximum stock" optional>
          <input className={s.input} type="number" min={0} inputMode="numeric" value={form.maxThreshold} onChange={(e) => set('maxThreshold', e.target.value)} />
        </Field>
        <Field label="Description" optional span2>
          <textarea
            className={s.textarea}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Strength, pack size, brand, storage conditions…"
          />
        </Field>
      </div>

      <div className={s.field}>
        <span className={s.fieldLabel}>Who can see this product?</span>
        <div className={s.choiceGrid} role="radiogroup" aria-label="Product visibility">
          <button type="button" role="radio" aria-checked={form.listed} className={cx(s.choice, form.listed && s.choiceActive)} onClick={() => set('listed', true)}>
            <Icon name="eye" size={20} />
            <span>
              <span className={s.strong}>Visible to health facilities</span>
              <br />
              <span className={cx(s.small, s.muted)}>Shown in your supplier profile so facilities can order it.</span>
            </span>
          </button>
          <button type="button" role="radio" aria-checked={!form.listed} className={cx(s.choice, !form.listed && s.choiceActive)} onClick={() => set('listed', false)}>
            <Icon name="eyeOff" size={20} />
            <span>
              <span className={s.strong}>Private</span>
              <br />
              <span className={cx(s.small, s.muted)}>Only you see it. Use it for internal stock tracking.</span>
            </span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ── Stock in / out ──────────────────────────────────────────────────────── */

function AdjustModal({ item, direction, onClose }: { item: SupplierCatalogItem; direction: 'in' | 'out'; onClose: () => void }) {
  const { adjustSupplierStock } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const reasons = direction === 'in' ? STOCK_IN_REASONS : STOCK_OUT_REASONS;
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState(reasons[0]);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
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
      await adjustSupplierStock(item.id, { direction, quantity: n, reason: reason === 'Other' ? other.trim() || 'Other' : reason });
      showFlash(direction === 'in' ? `Received ${n} ${item.unit} of ${item.name}.` : `Issued ${n} ${item.unit} of ${item.name}.`, 'ok');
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
        <Field label={`Quantity (${item.unit || 'units'})`}>
          <input className={s.input} type="number" min={1} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus placeholder="0" />
        </Field>
        <Field label="Reason">
          <select className={s.select} style={{ width: '100%' }} value={reason} onChange={(e) => setReason(e.target.value)}>
            {[...reasons, 'Other'].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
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
            <span>
              {direction === 'in' ? '+' : '−'}
              {n.toLocaleString()}
            </span>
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
