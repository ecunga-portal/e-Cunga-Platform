import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import { HEALTHCARE_STOCK_CATEGORIES, healthcareSkuPrefix, isHealthcareCompany } from '../../../constants/ecosystemCatalog.ts';
import { categoryFilterOptionLabel } from '../../../lib/formatters.ts';
import { UNIT_OPTION_PRESETS } from '../../../components/StockManagementModals.tsx';
import { downloadAoAAsXlsx, buildExcelHeader, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import type { StockItem } from '../../../types/portal.ts';
import {
  ActionButton,
  Combobox,
  EmptyState,
  Field,
  FilterSelect,
  Icon,
  Modal,
  PageHeader,
  Pagination,
  RowActions,
  Select,
  cx,
  styles as s,
  usePaged,
} from '../workspace/ui.tsx';
import {
  EXPIRY_WARNING_DAYS,
  STOCK_LEVEL_META,
  daysToExpiry,
  plural,
  quantityLabel,
  shortDate,
  stockLevel,
} from './supervisorModel.ts';
import { useSupervisorWorkspace } from './useSupervisorWorkspace.ts';
import InventoryItemDetail from './InventoryItemDetail.tsx';

type Level = 'all' | 'low' | 'out' | 'expiring' | 'ok';

const LEVELS: { value: Level; label: string }[] = [
  { value: 'all', label: 'All items' },
  { value: 'low', label: 'Low or out of stock' },
  { value: 'out', label: 'Out of stock' },
  { value: 'expiring', label: `Expiring within ${EXPIRY_WARNING_DAYS} days` },
  { value: 'ok', label: 'In stock' },
];

function isLevel(v: string | null): v is Level {
  return !!v && LEVELS.some((l) => l.value === v);
}

function isExpiring(item: StockItem) {
  const d = daysToExpiry(item);
  return d != null && d <= EXPIRY_WARNING_DAYS;
}

function matchesLevel(item: StockItem, level: Level) {
  const l = stockLevel(item);
  if (level === 'low') return l !== 'ok';
  if (level === 'out') return l === 'out';
  if (level === 'ok') return l === 'ok';
  if (level === 'expiring') return isExpiring(item);
  return true;
}

const CARDS: { key: Level; label: string; dark?: boolean }[] = [
  { key: 'all', label: 'Stock items' },
  { key: 'low', label: 'Low or out of stock', dark: true },
  { key: 'out', label: 'Out of stock' },
  { key: 'expiring', label: `Expiring within ${EXPIRY_WARNING_DAYS} days` },
];

export default function SupervisorInventory() {
  const { stock, state, companyName } = useSupervisorWorkspace();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [location, setLocation] = useState('all');
  const [editing, setEditing] = useState<StockItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<StockItem | null>(null);

  const raw = params.get('level');
  const itemId = params.get('item');

  /** Opening an item pushes a history entry, so the browser's back button returns to the list. */
  function openItem(id: string | null) {
    const p = new URLSearchParams(params);
    if (id) p.set('item', id);
    else p.delete('item');
    setParams(p, { replace: !id });
  }
  const level: Level = isLevel(raw) ? raw : 'all';

  function setLevel(next: Level) {
    const p = new URLSearchParams(params);
    if (next === 'all') p.delete('level');
    else p.set('level', next);
    setParams(p, { replace: true });
  }

  /* "Add stock item" from the overview and elsewhere opens the form directly. */
  useEffect(() => {
    if (params.get('new') !== '1') return;
    setEditing('new');
    const p = new URLSearchParams(params);
    p.delete('new');
    setParams(p, { replace: true });
  }, [params, setParams]);

  const label = (c: string) => categoryFilterOptionLabel(c, state.company) || 'Uncategorised';
  const categories = useMemo(() => [...new Set(stock.map((i) => label(i.category)))].sort(), [stock, state.company]); // eslint-disable-line react-hooks/exhaustive-deps
  const locations = useMemo(() => [...new Set(stock.map((i) => i.location).filter(Boolean))].sort(), [stock]);

  const counts = useMemo(
    () => Object.fromEntries(LEVELS.map((l) => [l.value, stock.filter((i) => matchesLevel(i, l.value)).length])) as Record<Level, number>,
    [stock]
  );
  const totalUnits = stock.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);

  const rows = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    const rank: Record<string, number> = { out: 0, low: 1, ok: 2 };
    return stock
      .filter((i) => matchesLevel(i, level))
      .filter((i) => category === 'all' || label(i.category) === category)
      .filter((i) => location === 'all' || i.location === location)
      .filter((i) => {
        if (!needles.length) return true;
        const hay = [i.name, i.sku, i.category, i.location, i.department, i.batchNumber].join(' ').toLowerCase();
        return needles.every((n) => hay.includes(n));
      })
      .sort((a, b) =>
        level === 'expiring'
          ? (daysToExpiry(a) ?? 1e9) - (daysToExpiry(b) ?? 1e9)
          : rank[stockLevel(a)] - rank[stockLevel(b)] || a.name.localeCompare(b.name)
      );
  }, [stock, level, category, location, query, shellQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  const paged = usePaged(rows, 12, [level, category, location, query, shellQuery]);
  const filtered = level !== 'all' || category !== 'all' || location !== 'all' || query.trim() !== '';

  function clearFilters() {
    setQuery('');
    setCategory('all');
    setLocation('all');
    setLevel('all');
  }

  function exportList() {
    const aoa: XlsxCell[][] = [
      ...buildExcelHeader({ title: 'Inventory', companyName, period: shortDate(new Date().toISOString()) }),
      ['Code', 'Item', 'Category', 'Quantity', 'Unit', 'Minimum', 'Maximum', 'Status', 'Batch', 'Expiry date', 'Location', 'Department'],
      ...rows.map((i) => [
        i.sku,
        i.name,
        label(i.category),
        Number(i.quantity) || 0,
        i.unit,
        Number(i.minThreshold) || 0,
        Number(i.maxThreshold) || 0,
        STOCK_LEVEL_META[stockLevel(i)].label,
        i.batchNumber,
        i.expiryDate ? shortDate(i.expiryDate) : '',
        i.location,
        i.department,
      ]),
    ];
    downloadAoAAsXlsx(`inventory-${new Date().toISOString().slice(0, 10)}`, aoa, 'Inventory');
  }

  const open = itemId ? stock.find((i) => i.id === itemId) : null;
  if (open) {
    return (
      <>
        <InventoryItemDetail
          item={open}
          categoryLabel={label(open.category)}
          onBack={() => openItem(null)}
          onEdit={() => setEditing(open)}
          onRemove={() => setDeleting(open)}
        />
        {editing ? <StockItemModal item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
        {deleting ? <DeleteModal item={deleting} onClose={() => setDeleting(null)} onRemoved={() => openItem(null)} /> : null}
      </>
    );
  }

  return (
    <div className={s.page}>
      <PageHeader
        title="Inventory"
        subtitle="Everything your clerks hold in stock, across every store"
        actions={
          <>
            <button type="button" className={s.btn} onClick={exportList} disabled={!rows.length}>
              <Icon name="download" size={17} /> Export to Excel
            </button>
            <button type="button" className={s.btnPrimary} onClick={() => setEditing('new')}>
              <Icon name="plus" size={17} /> Add item
            </button>
          </>
        }
      />

      <section className={s.figRow} aria-label="Stock levels">
        {CARDS.map((c) => {
          const active = level === c.key && c.key !== 'all';
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={active}
              className={cx(s.fig, c.dark && s.figDark, active && s.figActive)}
              onClick={() => setLevel(active ? 'all' : c.key)}
            >
              <span className={s.figTop}>
                <span className={s.figLabel}>{c.label}</span>
              </span>
              <span className={s.figValue}>{counts[c.key]}</span>
              <span className={s.figSub}>
                {c.key === 'all'
                  ? `${totalUnits.toLocaleString()} units on hand`
                  : c.key === 'low'
                    ? 'At or below their minimum'
                    : c.key === 'out'
                      ? 'Nothing left on the shelf'
                      : 'Use these first'}
              </span>
            </button>
          );
        })}
      </section>

      <section className={s.ordPanel}>
        <div className={s.ordFilters} role="search">
          <div className={s.ordSearch}>
            <Icon name="search" size={17} />
            <input type="search" placeholder="Search item, code, batch or location" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search stock" />
          </div>
          <FilterSelect label="Show" value={level} onChange={setLevel} options={LEVELS.map((l) => ({ value: l.value, label: l.label, hint: counts[l.value] }))} />
          <FilterSelect label="Category" value={category} onChange={setCategory} options={[{ value: 'all', label: 'All' }, ...categories.map((c) => ({ value: c, label: c }))]} />
          {locations.length > 1 ? (
            <FilterSelect label="Location" value={location} onChange={setLocation} options={[{ value: 'all', label: 'All' }, ...locations.map((l) => ({ value: l, label: l }))]} />
          ) : null}
          <span className={s.ordCount}>
            {plural(rows.length, 'item')}
            {filtered ? (
              <button type="button" className={s.ordClear} onClick={clearFilters}>
                Clear
              </button>
            ) : null}
          </span>
        </div>

        {rows.length ? (
          <>
            <div className={s.ordList}>
              <div className={cx(s.prdRow, s.invRow, s.prdHead)} aria-hidden="true">
                <span />
                <span>Item</span>
                <span>In stock</span>
                <span className={s.prdPrice}>Minimum</span>
                <span className={s.prdExpiryCol}>Batch / expiry</span>
                <span>Location</span>
                <span>Actions</span>
              </div>
              {paged.items.map((item) => {
                const lv = STOCK_LEVEL_META[stockLevel(item)];
                return (
                  <div key={item.id} className={cx(s.prdRow, s.invRow)}>
                    <button type="button" className={s.prdMain} onClick={() => openItem(item.id)}>
                      <span className={s.prdName}>{item.name}</span>
                      <span className={s.prdMeta}>
                        {label(item.category)}
                        {item.sku ? (
                          <>
                            {' '}
                            · <span className={s.ref}>{item.sku}</span>
                          </>
                        ) : null}
                      </span>
                    </button>
                    {/* One line per row: the level is a dot and the quantity's colour; the words stay for screen readers */}
                    <span className={s.prdStock}>
                      <span className={cx(s.invQty, lv.tone === 'bad' && s.invQtyOut, lv.tone === 'warn' && s.invQtyLow)} title={lv.label}>
                        {lv.tone !== 'ok' ? <span className={s.invDot} aria-hidden="true" /> : null}
                        {quantityLabel(item.quantity, item.unit)}
                        {lv.tone !== 'ok' ? <span className={s.invSr}> · {lv.label}</span> : null}
                      </span>
                    </span>
                    <span className={s.prdPrice}>
                      <span className={s.prdDim}>{quantityLabel(item.minThreshold, item.unit)}</span>
                    </span>
                    <span className={s.prdExpiryCol}>
                      <ExpiryCell item={item} />
                    </span>
                    <span className={cx(s.prdVis, s.prdDim, s.invLoc)} title={item.location || undefined}>{item.location || 'Not set'}</span>
                    <span className={s.prdMenu}>
                      <RowActions>
                        <ActionButton icon="eye" label="View" onClick={() => openItem(item.id)} />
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
            body="Your clerks add items as they receive them, or you can add one now."
            action={
              <button type="button" className={s.btnPrimary} onClick={() => setEditing('new')}>
                <Icon name="plus" size={16} /> Add item
              </button>
            }
          />
        )}
      </section>

      {editing ? <StockItemModal item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function ExpiryCell({ item }: { item: StockItem }) {
  const d = daysToExpiry(item);
  const batch = String(item.batchNumber || '').trim();
  if (d == null && !batch) return <span className={s.prdDim}>Not recorded</span>;
  const tone = d == null ? '' : d < 0 ? s.prdBad : d <= EXPIRY_WARNING_DAYS ? s.prdWarn : '';
  return (
    <span className={s.prdExpiry}>
      {d != null ? <span className={tone}>{d < 0 ? `Expired ${shortDate(item.expiryDate)}` : `Exp. ${shortDate(item.expiryDate)}`}</span> : null}
      {batch ? (
        <span className={s.prdDim}>
          Batch <span className={s.ref}>{batch}</span>
        </span>
      ) : null}
    </span>
  );
}

/* ── Add / edit ──────────────────────────────────────────────────────────── */

interface StockForm {
  name: string;
  category: string;
  sku: string;
  unit: string;
  quantity: string;
  minThreshold: string;
  maxThreshold: string;
  batchNumber: string;
  expiryDate: string;
  location: string;
  department: string;
}

function nextCode(prefix: string, items: StockItem[]) {
  const nums = items
    .filter((i) => i.sku?.startsWith(`${prefix}-`))
    .map((i) => parseInt(i.sku.split('-').pop() || '', 10))
    .filter((n) => Number.isFinite(n));
  return `${prefix}-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0')}`;
}

function StockItemModal({ item, onClose }: { item: StockItem | null; onClose: () => void }) {
  const { state, stock, uid, addStockItem, updateStockItem } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const healthcare = isHealthcareCompany(state.company);
  const categoryOptions = useMemo(() => {
    const base = healthcare ? HEALTHCARE_STOCK_CATEGORIES : [...new Set(stock.map((i) => i.category).filter(Boolean))].sort();
    return (base.length ? base : ['Others']).map((c) => ({ value: c, label: c }));
  }, [healthcare, stock]);
  const nameOptions = useMemo(
    () => (state.masterStock || []).map((m) => ({ value: m.name, label: m.name, hint: m.unit })),
    [state.masterStock]
  );
  const [form, setForm] = useState<StockForm>(() => ({
    name: item?.name || '',
    category: item?.category || categoryOptions[0]?.value || 'Others',
    sku: item?.sku || '',
    unit: item?.unit || 'units',
    quantity: item ? String(item.quantity ?? 0) : '',
    minThreshold: String(item?.minThreshold ?? 10),
    maxThreshold: String(item?.maxThreshold ?? 100),
    batchNumber: item?.batchNumber || '',
    expiryDate: String(item?.expiryDate || '').slice(0, 10),
    location: item?.location || '',
    department: item?.department || '',
  }));
  const [errors, setErrors] = useState<Partial<Record<keyof StockForm, string>>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof StockForm, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  /** Picking a known catalogue item fills its usual unit and levels. */
  function pickName(v: string) {
    const m = (state.masterStock || []).find((x) => x.name === v);
    setForm((f) => ({
      ...f,
      name: v,
      ...(m && !item
        ? { unit: m.unit || f.unit, minThreshold: String(m.suggestedMin ?? f.minThreshold), maxThreshold: String(m.suggestedMax ?? f.maxThreshold) }
        : {}),
    }));
    if (errors.name) setErrors((e) => ({ ...e, name: undefined }));
  }

  async function save() {
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = 'Enter the item name.';
    const min = Number(form.minThreshold);
    const max = Number(form.maxThreshold);
    if (form.quantity.trim() !== '' && Number(form.quantity) < 0) next.quantity = 'Quantity cannot be negative.';
    if (Number.isFinite(min) && Number.isFinite(max) && max > 0 && min > max) next.maxThreshold = 'Maximum must be at least the minimum.';
    setErrors(next);
    if (Object.keys(next).length) {
      document.getElementById(`stock-${Object.keys(next)[0]}`)?.focus();
      return;
    }
    const prefix = healthcare ? healthcareSkuPrefix(form.category) : (form.category || 'GEN').slice(0, 3).toUpperCase();
    const payload = {
      ...form,
      name: form.name.trim(),
      sku: form.sku.trim() || nextCode(prefix, stock),
      quantity: Number(form.quantity) || 0,
      minThreshold: Number.isFinite(min) ? min : 10,
      maxThreshold: Number.isFinite(max) ? max : 100,
      location: form.location.trim(),
      department: form.department.trim(),
    };
    setBusy(true);
    try {
      if (item) {
        await updateStockItem(item.id, payload);
        showFlash(`${payload.name} updated.`, 'ok');
      } else {
        await addStockItem(payload, uid);
        showFlash(`${payload.name} added to stock.`, 'ok');
      }
      onClose();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not save the item.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const unit = form.unit || 'units';
  return (
    <Modal
      open
      onClose={onClose}
      title={item ? `Edit ${item.name}` : 'Add stock item'}
      subtitle={item ? 'Changes apply right away.' : 'Record an item your stores hold.'}
      width={640}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={save} disabled={busy}>
            {busy ? 'Saving…' : item ? 'Save changes' : 'Add item'}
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
        noValidate
      >
        <Field label="Item name" htmlFor="stock-name">
          <Combobox id="stock-name" label="Item name" value={form.name} onChange={pickName} options={nameOptions} filter placeholder="e.g. Paracetamol 500mg tablets" autoFocus={!item} />
          {errors.name ? <span className={s.fieldError} role="alert">{errors.name}</span> : null}
        </Field>
        <div className={s.formGrid}>
          <Field label="Category">
            <Select label="Category" value={form.category} onChange={(v) => set('category', v)} options={categoryOptions} />
          </Field>
          <Field label="Unit">
            <Combobox label="Unit" value={form.unit} onChange={(v) => set('unit', v)} options={UNIT_OPTION_PRESETS.map((u) => ({ value: u, label: u }))} placeholder="units" />
          </Field>
        </div>
        <div className={s.prdGrid3}>
          <Field label={item ? 'Quantity' : 'Opening quantity'} htmlFor="stock-quantity">
            <div className={s.inputAffix}>
              <input id="stock-quantity" className={cx(s.input, errors.quantity && s.inputInvalid)} type="number" min={0} inputMode="numeric" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} placeholder="0" />
              <span className={s.affix}>{unit}</span>
            </div>
            {errors.quantity ? <span className={s.fieldError} role="alert">{errors.quantity}</span> : null}
          </Field>
          <Field label="Minimum" hint="Flag as low at this level">
            <div className={s.inputAffix}>
              <input className={s.input} type="number" min={0} inputMode="numeric" value={form.minThreshold} onChange={(e) => set('minThreshold', e.target.value)} />
              <span className={s.affix}>{unit}</span>
            </div>
          </Field>
          <Field label="Maximum" htmlFor="stock-maxThreshold">
            <div className={s.inputAffix}>
              <input id="stock-maxThreshold" className={cx(s.input, errors.maxThreshold && s.inputInvalid)} type="number" min={0} inputMode="numeric" value={form.maxThreshold} onChange={(e) => set('maxThreshold', e.target.value)} />
              <span className={s.affix}>{unit}</span>
            </div>
            {errors.maxThreshold ? <span className={s.fieldError} role="alert">{errors.maxThreshold}</span> : null}
          </Field>
          <Field label="Batch number" optional>
            <input className={s.input} value={form.batchNumber} onChange={(e) => set('batchNumber', e.target.value)} />
          </Field>
          <Field label="Expiry date" optional>
            <input className={s.input} type="date" value={form.expiryDate} onChange={(e) => set('expiryDate', e.target.value)} />
          </Field>
          <Field label="Code" optional>
            <input className={s.input} value={form.sku} onChange={(e) => set('sku', e.target.value)} placeholder="Set automatically" />
          </Field>
        </div>
        <div className={s.formGrid}>
          <Field label="Location" optional>
            <input className={s.input} value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="e.g. Main pharmacy store" />
          </Field>
          <Field label="Department" optional>
            <input className={s.input} value={form.department} onChange={(e) => set('department', e.target.value)} placeholder="e.g. Pharmacy" />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function DeleteModal({ item, onClose, onRemoved }: { item: StockItem; onClose: () => void; onRemoved?: () => void }) {
  const { deleteStockItem } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      await deleteStockItem(item.id);
      showFlash(`${item.name} removed from stock.`, 'ok');
      onClose();
      onRemoved?.();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not remove the item.', 'error');
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Remove ${item.name}?`}
      width={460}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Keep it
          </button>
          <button type="button" className={s.btnDanger} onClick={remove} disabled={busy}>
            {busy ? 'Removing…' : 'Remove item'}
          </button>
        </>
      }
    >
      <p className={s.muted}>
        {quantityLabel(item.quantity, item.unit)} on record. The item is removed from every stock list, and this cannot be undone.
      </p>
    </Modal>
  );
}
