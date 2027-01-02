/*
 * The clerk's everyday forms, each in a centred window: add or edit an item, restock it,
 * and record what was used. The shell opens them from anywhere through window events.
 */
import { useEffect, useMemo, useState } from 'react';
import { useFlash } from '../../../context/FlashContext.tsx';
import { HEALTHCARE_STOCK_CATEGORIES, healthcareSkuPrefix, isHealthcareCompany } from '../../../constants/ecosystemCatalog.ts';
import { UNIT_OPTION_PRESETS } from '../../../components/StockManagementModals.tsx';
import type { StockItem } from '../../../types/portal.ts';
import { Combobox, Field, Icon, Modal, Select, cx, styles as s } from '../workspace/ui.tsx';
import { billPurpose, plural, quantityLabel } from './clerkModel.ts';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

/* ── Opening the windows from any page ───────────────────────────────────── */

export function openItemForm(item?: StockItem) {
  window.dispatchEvent(new CustomEvent('ecunga-open-add-item-modal', { detail: item ? { item } : {} }));
}

export function openUsageForm(itemId?: string) {
  window.dispatchEvent(new CustomEvent('ecunga-open-bill-item-modal', { detail: itemId ? { itemId } : {} }));
}

/** Rendered once by the app shell for clerks. */
export function ClerkShellWindows() {
  const [itemForm, setItemForm] = useState<{ item: StockItem | null; prefillName?: string } | null>(null);
  const [usage, setUsage] = useState<{ itemId?: string } | null>(null);

  useEffect(() => {
    function onItem(e: Event) {
      const detail = (e as CustomEvent<{ item?: StockItem | null; prefillMaster?: { name?: string } | null }>).detail || {};
      setItemForm({ item: detail.item || null, prefillName: detail.prefillMaster?.name });
    }
    function onUsage(e: Event) {
      setUsage({ itemId: (e as CustomEvent<{ itemId?: string } | undefined>).detail?.itemId });
    }
    window.addEventListener('ecunga-open-add-item-modal', onItem);
    window.addEventListener('ecunga-open-bill-item-modal', onUsage);
    return () => {
      window.removeEventListener('ecunga-open-add-item-modal', onItem);
      window.removeEventListener('ecunga-open-bill-item-modal', onUsage);
    };
  }, []);

  return (
    <>
      {itemForm ? <ItemFormModal item={itemForm.item} prefillName={itemForm.prefillName} onClose={() => setItemForm(null)} /> : null}
      {usage ? <UsageModal firstItemId={usage.itemId} onClose={() => setUsage(null)} /> : null}
    </>
  );
}

/* ── Add or edit an item ─────────────────────────────────────────────────── */

interface ItemForm {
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

function ItemFormModal({ item, prefillName, onClose }: { item: StockItem | null; prefillName?: string; onClose: () => void }) {
  const { state, actorId, department, location, addStockItem, updateStockItem } = useClerkWorkspace();
  const { showFlash } = useFlash();
  const allStock = state.stockItems || [];
  const healthcare = isHealthcareCompany(state.company);
  const categoryOptions = useMemo(() => {
    const base = healthcare ? HEALTHCARE_STOCK_CATEGORIES : [...new Set(allStock.map((i) => i.category).filter(Boolean))].sort();
    const list = base.length ? [...base] : ['Others'];
    if (item?.category && !list.includes(item.category)) list.unshift(item.category);
    return list.map((c) => ({ value: c, label: c }));
  }, [healthcare, allStock, item?.category]);

  /** The facility catalogue and supplier products, so names and units stay consistent. */
  const catalogue = useMemo(() => {
    const rows = [...(state.masterStock || []), ...(state.supplierCatalog || [])] as { name: string; unit?: string; suggestedMin?: number | string; suggestedMax?: number | string }[];
    const seen = new Set<string>();
    return rows.filter((r) => {
      const k = String(r.name || '').trim().toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [state.masterStock, state.supplierCatalog]);
  const nameOptions = useMemo(() => catalogue.map((m) => ({ value: m.name, label: m.name, hint: m.unit })), [catalogue]);

  const [form, setForm] = useState<ItemForm>(() => ({
    name: item?.name || prefillName || '',
    category: item?.category || categoryOptions[0]?.value || 'Others',
    sku: item?.sku || '',
    unit: item?.unit || 'units',
    quantity: item ? String(item.quantity ?? 0) : '',
    minThreshold: String(item?.minThreshold ?? 10),
    maxThreshold: String(item?.maxThreshold ?? 100),
    batchNumber: item?.batchNumber || '',
    expiryDate: String(item?.expiryDate || '').slice(0, 10),
    location: item?.location || location,
    /* Stock the clerk adds or edits counts in the department they are working in today. */
    department: department || item?.department || '',
  }));
  const [errors, setErrors] = useState<Partial<Record<keyof ItemForm, string>>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof ItemForm, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  /** Picking a known catalogue item fills its usual unit and levels. */
  function pickName(v: string) {
    const m = catalogue.find((x) => x.name === v);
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
    if (!form.name.trim()) next.name = 'Enter the item name';
    const min = Number(form.minThreshold);
    const max = Number(form.maxThreshold);
    if (form.quantity.trim() !== '' && Number(form.quantity) < 0) next.quantity = 'Quantity cannot be negative';
    if (Number.isFinite(min) && Number.isFinite(max) && max > 0 && min > max) next.maxThreshold = 'Maximum must be at least the minimum';
    setErrors(next);
    if (Object.keys(next).length) {
      document.getElementById(`item-${Object.keys(next)[0]}`)?.focus();
      return;
    }
    const prefix = healthcare ? healthcareSkuPrefix(form.category) : (form.category || 'GEN').slice(0, 3).toUpperCase();
    const payload = {
      ...form,
      name: form.name.trim(),
      sku: form.sku.trim() || nextCode(prefix, allStock),
      quantity: Number(form.quantity) || 0,
      minThreshold: Number.isFinite(min) ? min : 10,
      maxThreshold: Number.isFinite(max) ? max : 100,
      location: form.location.trim(),
      department: form.department.trim(),
    };
    setBusy(true);
    try {
      if (item) {
        const res = await updateStockItem(item.id, payload);
        const pending = Boolean(res && typeof res === 'object' && 'pendingRequest' in res && (res as { pendingRequest?: unknown }).pendingRequest);
        showFlash(pending ? 'Change sent to your supervisor for approval.' : `${payload.name} updated.`, 'ok');
      } else {
        await addStockItem(payload, actorId);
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
      subtitle={item ? 'Some changes need your supervisor’s approval' : 'Record an item your store holds'}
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
        <Field label="Item name" htmlFor="item-name">
          <Combobox id="item-name" label="Item name" value={form.name} onChange={pickName} options={nameOptions} filter placeholder="e.g. Paracetamol 500mg tablets" autoFocus={!item} />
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
          <Field label={item ? 'Quantity' : 'Opening quantity'} htmlFor="item-quantity">
            <div className={s.inputAffix}>
              <input id="item-quantity" className={cx(s.input, errors.quantity && s.inputInvalid)} type="number" min={0} inputMode="numeric" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} placeholder="0" />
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
          <Field label="Maximum" htmlFor="item-maxThreshold">
            <div className={s.inputAffix}>
              <input id="item-maxThreshold" className={cx(s.input, errors.maxThreshold && s.inputInvalid)} type="number" min={0} inputMode="numeric" value={form.maxThreshold} onChange={(e) => set('maxThreshold', e.target.value)} />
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
          {department ? (
            <Field label="Department" hint="The department you are working in today">
              <input className={s.input} value={department} readOnly aria-readonly="true" />
            </Field>
          ) : (
            <Field label="Department" optional>
              <input className={s.input} value={form.department} onChange={(e) => set('department', e.target.value)} placeholder="e.g. Pharmacy" />
            </Field>
          )}
        </div>
      </form>
    </Modal>
  );
}

/* ── Restock ─────────────────────────────────────────────────────────────── */

export function RestockModal({ item, onClose }: { item: StockItem; onClose: () => void }) {
  const { restockStockItem } = useClerkWorkspace();
  const { showFlash } = useFlash();
  const [quantity, setQuantity] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const current = Number(item.quantity) || 0;
  const received = Number(quantity);
  const valid = quantity.trim() !== '' && Number.isFinite(received) && received > 0;
  const unit = item.unit || 'units';

  async function save() {
    if (!valid) {
      setError('Enter how many you received');
      document.getElementById('restock-qty')?.focus();
      return;
    }
    setBusy(true);
    try {
      await restockStockItem({ itemId: item.id, quantity: received, note: note.trim(), batchNumber: batchNumber.trim(), expiryDate: expiryDate.trim() });
      showFlash(`${quantityLabel(received, unit)} of ${item.name} added.`, 'ok');
      onClose();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not restock the item.', 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Restock ${item.name}`}
      subtitle={`${quantityLabel(current, unit)} in stock now`}
      width={520}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Add to stock'}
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
        <Field label="Quantity received" htmlFor="restock-qty" hint={valid ? `New total: ${quantityLabel(current + received, unit)}` : undefined}>
          <div className={s.inputAffix}>
            <input
              id="restock-qty"
              className={cx(s.input, error && s.inputInvalid)}
              type="number"
              min={1}
              inputMode="numeric"
              value={quantity}
              autoFocus
              onChange={(e) => {
                setQuantity(e.target.value);
                setError('');
              }}
              aria-invalid={Boolean(error)}
            />
            <span className={s.affix}>{unit}</span>
          </div>
          {error ? <span className={s.fieldError} role="alert">{error}</span> : null}
        </Field>
        <div className={s.formGrid}>
          <Field label="Batch number" optional>
            <input className={s.input} value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} placeholder={item.batchNumber || ''} />
          </Field>
          <Field label="Expiry date" optional>
            <input className={s.input} type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Note" optional>
          <input className={s.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Delivery from central store" />
        </Field>
      </form>
    </Modal>
  );
}

/* ── Record usage ────────────────────────────────────────────────────────── */

interface UsageLine {
  itemId: string;
  quantity: string;
}

function UsageModal({ firstItemId, onClose }: { firstItemId?: string; onClose: () => void }) {
  const { stock, actorId, consumeStockItem } = useClerkWorkspace();
  const { showFlash } = useFlash();
  const [lines, setLines] = useState<UsageLine[]>(() => (firstItemId && stock.some((i) => i.id === firstItemId) ? [{ itemId: firstItemId, quantity: '1' }] : []));
  const [recipient, setRecipient] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const byId = useMemo(() => new Map(stock.map((i) => [i.id, i])), [stock]);
  const options = useMemo(
    () =>
      stock
        .filter((i) => !lines.some((l) => l.itemId === i.id))
        .map((i) => ({
          value: i.id,
          label: i.name,
          text: i.name,
          hint: Number(i.quantity) > 0 ? quantityLabel(Number(i.quantity) || 0, i.unit) : 'Out of stock',
        })),
    [stock, lines]
  );

  function add(id: string) {
    if (!id) return;
    setLines((ls) => [...ls, { itemId: id, quantity: '1' }]);
    setError('');
  }

  function problemOf(line: UsageLine) {
    const item = byId.get(line.itemId);
    const q = Number(line.quantity);
    if (!Number.isFinite(q) || q < 1) return 'Enter at least 1';
    if (item && q > (Number(item.quantity) || 0)) return `Only ${quantityLabel(Number(item.quantity) || 0, item.unit)} in stock`;
    return '';
  }

  async function save() {
    if (!lines.length) {
      setError('Add the items that were used');
      return;
    }
    if (lines.some((l) => problemOf(l))) {
      setError('Fix the quantities marked in red');
      return;
    }
    setBusy(true);
    const purpose = billPurpose(recipient, note);
    let done = 0;
    try {
      for (const l of lines) {
        await consumeStockItem({ itemId: l.itemId, quantity: Number(l.quantity), purpose, consumptionKind: 'bill' }, actorId);
        done += 1;
      }
      showFlash(`Usage recorded for ${plural(done, 'item')}.`, 'ok');
      onClose();
    } catch (err) {
      setLines((ls) => ls.slice(done));
      showFlash((err instanceof Error && err.message) || 'Could not record the usage.', 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Record usage"
      subtitle="What left the store, taken off stock right away"
      width={640}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={save} disabled={busy || !lines.length}>
            {busy ? 'Saving…' : lines.length > 1 ? `Record ${lines.length} items` : 'Record usage'}
          </button>
        </>
      }
    >
      <div className={s.prdForm}>
        <Field label="Add an item">
          <Select label="Add an item" value="" onChange={add} options={options} placeholder={stock.length ? 'Choose an item' : 'No stock yet'} disabled={!options.length || busy} />
        </Field>

        {lines.length ? (
          <ul className={s.useLines} aria-label="Items used">
            {lines.map((l) => {
              const item = byId.get(l.itemId);
              if (!item) return null;
              const problem = problemOf(l);
              return (
                <li key={l.itemId} className={s.useLine}>
                  <span className={s.useLineText}>
                    <span className={s.rvItemName}>{item.name}</span>
                    <span className={cx(s.rvItemSub, problem && s.useLineBad)}>{problem || `${quantityLabel(Number(item.quantity) || 0, item.unit)} in stock`}</span>
                  </span>
                  <span className={s.rvQty}>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={Number(item.quantity) || undefined}
                      className={cx(s.input, problem && s.inputInvalid)}
                      value={l.quantity}
                      onChange={(e) => {
                        setLines((ls) => ls.map((x) => (x.itemId === l.itemId ? { ...x, quantity: e.target.value } : x)));
                        setError('');
                      }}
                      aria-label={`Quantity of ${item.name} used`}
                      disabled={busy}
                    />
                    <span className={s.rvUnit}>{item.unit}</span>
                  </span>
                  <button type="button" className={s.iconBtn} onClick={() => setLines((ls) => ls.filter((x) => x.itemId !== l.itemId))} aria-label={`Remove ${item.name}`} disabled={busy}>
                    <Icon name="trash" size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={s.useEmpty}>No items yet. Choose the first one above</p>
        )}
        {error ? <span className={s.fieldError} role="alert">{error}</span> : null}

        <div className={s.formGrid}>
          <Field label="Used for" optional>
            <input className={s.input} value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="e.g. Patient, Maternity ward" disabled={busy} />
          </Field>
          <Field label="Note" optional>
            <input className={s.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Bed 12" disabled={busy} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
