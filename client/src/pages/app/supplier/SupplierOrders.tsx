import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { apiUploadMedia } from '../../../api/client.ts';
import { validatePdfUpload } from '../../../utils/uploadValidation.ts';
import { resolvePortalDocumentUrl } from '../../../components/InvoiceDocumentActions.tsx';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import {
  ActionButton,
  Avatar,
  Callout,
  DocLink,
  EmptyState,
  Field,
  FilterSelect,
  Icon,
  Modal,
  PageHeader,
  Pagination,
  PdfDropzone,
  Pill,
  RowActions,
  Segmented,
  Select,
  Switch,
  UploadProgress,
  cx,
  usePaged,
  styles as s,
  type IconName,
} from './ui.tsx';
import {
  PAYMENT_META,
  PRIORITY_META,
  DELIVERABLE_STAGES,
  STAGE_META,
  compactMoney,
  deliveredQty,
  matchProduct,
  quantityLabel,
  stockOutRecorded,
  suppliedReason,
  defaultQuotationRef,
  money,
  relativeTime,
  shortDate,
  stageIndex,
  ts,
  type OrderStage,
  type SupplierOrder,
} from './supplierModel.ts';
import {
  buildQuotationPdf,
  buildReceiptPdf,
  downloadOrderSheet,
  paymentChannelLabel,
  quoteTotals,
  receiptNumber,
  type QuoteLine,
} from './supplierPdf.ts';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

type TabKey = 'active' | OrderStage | 'all';

const TAB_LABELS: { key: TabKey; label: string }[] = [
  { key: 'all', label: 'All orders' },
  { key: 'active', label: 'Open orders' },
  { key: 'new', label: 'New' },
  { key: 'quoted', label: 'Under review' },
  { key: 'approved', label: 'Invoice due' },
  { key: 'invoiced', label: 'Invoiced' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
];

const OPEN_STAGES: OrderStage[] = ['new', 'quoted', 'approved', 'invoiced'];

function matchesTab(order: SupplierOrder, tab: TabKey) {
  if (tab === 'all') return true;
  if (tab === 'active') return OPEN_STAGES.includes(order.stage);
  return order.stage === tab;
}

function isTabKey(v: string | null): v is TabKey {
  return !!v && TAB_LABELS.some((t) => t.key === v);
}

const SORT_OPTIONS = [
  { key: 'newest', label: 'Newest first' },
  { key: 'oldest', label: 'Oldest first' },
  { key: 'priority', label: 'Most urgent first' },
] as const;

type SortKey = (typeof SORT_OPTIONS)[number]['key'];

/** Status cards double as quick stage filters. Dark cards alternate like the overview. */
const STAGE_CARDS: { key: OrderStage; label: string; hint: string; icon: IconName; dark?: boolean }[] = [
  { key: 'new', label: 'To quote', hint: 'New purchase orders', icon: 'inbox', dark: true },
  { key: 'quoted', label: 'Under review', hint: 'With health facilities', icon: 'clock' },
  { key: 'approved', label: 'Invoice due', hint: 'Attach your tax invoice', icon: 'receipt', dark: true },
  { key: 'completed', label: 'Completed', hint: 'Delivered and closed', icon: 'checkCircle' },
];

/* ── Order row ───────────────────────────────────────────────────────────── */

/** Downloads the printable order sheet; shared by the list rows and the order page. */
function useOrderSheet() {
  const { state, user } = useSupplierWorkspace();
  const [busyId, setBusyId] = useState('');
  const companyName = String(user?.companyName || state.company?.name || 'Supplier');

  async function download(order: SupplierOrder) {
    setBusyId(order.id);
    try {
      await downloadOrderSheet(order, companyName, user?.logoUrl || state.company?.logoUrl);
    } finally {
      setBusyId('');
    }
  }

  return { download, busyId };
}

export function OrderRow({
  order,
  unread,
  onOpen,
  onDownload,
  downloading,
}: {
  order: SupplierOrder;
  unread: boolean;
  onOpen: () => void;
  onDownload: () => void;
  downloading: boolean;
}) {
  const stage = STAGE_META[order.stage];
  const pr = PRIORITY_META[order.priority] || PRIORITY_META.normal;
  const urgent = order.priority === 'critical' || order.priority === 'high';
  const count = order.lines.length;
  return (
    <div className={cx(s.ordRow, s.ordRowStatic)}>
      <span className={s.ordAvatarWrap}>
        <Avatar name={order.facility} src={order.facilityLogo} className={s.ordAvatar} />
        {unread ? <span className={s.ordUnread} aria-label="Not opened yet" /> : null}
      </span>
      <button type="button" className={s.ordMain} onClick={onOpen}>
        <span className={s.ordFacility}>{order.facility}</span>
        <span className={s.ordMeta}>
          <span className={s.ref}>{order.ref}</span>
          {order.department ? ` · ${order.department}` : ''} · {count} item{count === 1 ? '' : 's'}
        </span>
      </button>
      <span className={s.ordItems} title={order.itemSummary}>
        {order.itemSummary}
      </span>
      <span className={s.ordTags}>
        {urgent ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}
        <Pill tone={stage.tone}>{stage.short}</Pill>
      </span>
      <span className={s.ordWhen}>{relativeTime(order.receivedAt)}</span>
      <RowActions>
        <ActionButton icon="eye" label="View" onClick={onOpen} />
        <ActionButton icon="printer" label={`Download order sheet ${order.ref}`} iconOnly disabled={downloading} onClick={onDownload} />
      </RowActions>
    </div>
  );
}

/* ── Page ────────────────────────────────────────────────────────────────── */

export default function SupplierOrders() {
  const { orders, isUnread, markOrderSeen } = useSupplierWorkspace();
  const sheet = useOrderSheet();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('newest');

  const tabParam = params.get('stage');
  /* All orders first, so completed and open ones show together. */
  const tab: TabKey = isTabKey(tabParam) ? tabParam : 'all';
  const openId = params.get('order') || '';

  function setTab(next: TabKey) {
    const p = new URLSearchParams(params);
    if (next === 'all') p.delete('stage');
    else p.set('stage', next);
    setParams(p, { replace: true });
  }

  function openOrder(id: string) {
    const p = new URLSearchParams(params);
    p.set('order', id);
    setParams(p);
  }

  function closeOrder() {
    /* Go back to wherever the order was opened from (list, overview, reports) when possible. */
    if (location.key !== 'default') {
      navigate(-1);
      return;
    }
    const p = new URLSearchParams(params);
    p.delete('order');
    setParams(p, { replace: true });
  }

  const selected = useMemo(() => orders.find((o) => o.id === openId) || null, [orders, openId]);

  useEffect(() => {
    if (selected) markOrderSeen(selected.id);
  }, [selected, markOrderSeen]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of TAB_LABELS) c[t.key] = orders.filter((o) => matchesTab(o, t.key)).length;
    return c;
  }, [orders]);

  const visible = useMemo(() => {
    const needles = [query, shellQuery].map((q) => q.trim().toLowerCase()).filter(Boolean);
    const rank: Record<string, number> = { critical: 0, high: 1, normal: 2, low: 3 };
    return orders
      .filter((o) => matchesTab(o, tab))
      .filter((o) => {
        if (!needles.length) return true;
        const hay = [o.facility, o.ref, o.department, o.location, o.requester, o.invoice?.reference, ...o.lines.map((l) => l.description)]
          .join(' ')
          .toLowerCase();
        return needles.every((n) => hay.includes(n));
      })
      .sort((a, b) => {
        if (sort === 'oldest') return ts(a.receivedAt) - ts(b.receivedAt);
        if (sort === 'priority') return (rank[a.priority] ?? 2) - (rank[b.priority] ?? 2) || ts(b.receivedAt) - ts(a.receivedAt);
        return ts(b.receivedAt) - ts(a.receivedAt);
      });
  }, [orders, tab, query, shellQuery, sort]);

  const filtered = tab !== 'all' || query.trim() !== '' || sort !== 'newest';
  const paged = usePaged(visible, 10, [tab, query, shellQuery, sort]);
  const searching = Boolean(query.trim() || shellQuery.trim());

  function clearFilters() {
    setQuery('');
    setSort('newest');
    setTab('all');
  }

  if (selected) {
    return <OrderDetail key={selected.id} order={selected} onBack={closeOrder} />;
  }

  return (
    <div className={s.page}>
      <PageHeader title="Purchase orders" subtitle="Quote, invoice and track orders from health facilities" />

      <section className={s.figRow} aria-label="Orders by stage">
        {STAGE_CARDS.map((c) => {
          const active = tab === c.key;
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={active}
              className={cx(s.fig, c.dark && s.figDark, active && s.figActive)}
              onClick={() => setTab(active ? 'all' : c.key)}
            >
              <span className={s.figTop}>
                <span className={s.figLabel}>{c.label}</span>
                <span className={s.figIcon}>
                  <Icon name={c.icon} size={18} />
                </span>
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
              placeholder="Search facility, order number or item"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search orders"
            />
          </div>
          <FilterSelect
            label="Stage"
            value={tab}
            onChange={setTab}
            options={TAB_LABELS.map((t) => ({ value: t.key, label: t.label, hint: counts[t.key] ?? 0 }))}
          />
          <FilterSelect label="Sort" value={sort} onChange={setSort} options={SORT_OPTIONS.map((o) => ({ value: o.key, label: o.label }))} />
          <span className={s.ordCount}>
            {visible.length} order{visible.length === 1 ? '' : 's'}
            {filtered ? (
              <button type="button" className={s.ordClear} onClick={clearFilters}>
                Clear
              </button>
            ) : null}
          </span>
        </div>

        {visible.length ? (
          <div className={s.ordList}>
            <div className={cx(s.ordRow, s.ordRowStatic, s.ordHead)} aria-hidden="true">
              <span />
              <span>Health facility</span>
              <span className={s.ordItems}>Items</span>
              <span className={s.ordHeadRight}>Status</span>
              <span className={s.ordHeadRight}>Received</span>
              <span className={s.ordHeadRight}>Actions</span>
            </div>
            {paged.items.map((o) => (
              <OrderRow
                key={o.id}
                order={o}
                unread={isUnread(o.id, o.stage)}
                onOpen={() => openOrder(o.id)}
                onDownload={() => sheet.download(o)}
                downloading={sheet.busyId === o.id}
              />
            ))}
          </div>
        ) : null}
        {visible.length ? (
          <Pagination {...paged} noun="order" />
        ) : (
          <EmptyState
            icon="inbox"
            title={searching ? 'No orders match your search' : tab === 'new' ? 'No new purchase orders' : 'No orders here yet'}
            body={searching ? 'Try another facility, order number or item.' : undefined}
          />
        )}
      </section>
    </div>
  );
}

/* ── Order drawer ────────────────────────────────────────────────────────── */

const STEPS = ['Order received', 'Quotation sent', 'Quotation approved', 'Invoice attached', 'Delivery confirmed'];

function Stepper({ order }: { order: SupplierOrder }) {
  const idx = stageIndex(order);
  const cancelled = order.stage === 'cancelled';
  return (
    <div className={cx(s.card, s.stepper)} aria-label="Order progress">
      {STEPS.map((label, i) => {
        const done = i < idx || (order.stage === 'completed' && i === idx);
        const current = i === idx && !done;
        const failed = cancelled && i === idx + 1;
        return (
          <div key={label} className={cx(s.step, done && s.stepDone, current && !cancelled && s.stepCurrent, failed && s.stepCancelled)}>
            <span className={s.stepDot}>{done ? <Icon name="check" size={14} /> : failed ? <Icon name="x" size={14} /> : i + 1}</span>
            <span>{failed ? 'Cancelled' : label}</span>
          </div>
        );
      })}
    </div>
  );
}

function OrderDetail({ order, onBack }: { order: SupplierOrder; onBack: () => void }) {
  const { currency } = useSupplierWorkspace();
  const sheet = useOrderSheet();
  const topRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    topRef.current?.scrollIntoView({ block: 'start' });
  }, [order.id]);

  const stage = STAGE_META[order.stage];
  const pr = PRIORITY_META[order.priority] || PRIORITY_META.normal;
  const inv = order.invoice;
  const cur = order.currency || currency;
  const count = order.lines.length;
  const canConfirmDelivery = order.stage === 'invoiced' && deliverySettled(order);
  const nextAction =
    order.stage === 'new' ? 'Write quotation' : order.stage === 'approved' ? 'Attach tax invoice' : canConfirmDelivery ? 'Confirm delivery' : '';

  const details: { label: string; value: ReactNode }[] = [
    { label: 'Order number', value: <span className={cx(s.ref, s.pdRef)}>{order.ref}</span> },
    { label: 'Health facility', value: order.facility },
    { label: 'Department / ward', value: order.department || '—' },
    { label: 'Delivery location', value: order.location || '—' },
    { label: 'Approved by', value: order.requester || '—' },
    { label: 'Priority', value: <Pill tone={pr.tone}>{pr.label}</Pill> },
    { label: 'Received', value: shortDate(order.receivedAt) },
    ...(inv?.reference ? [{ label: 'Quotation', value: <span className={cx(s.ref, s.pdRef)}>{inv.reference}</span> }] : []),
  ];

  return (
    <div className={cx(s.page, s.odPage)} ref={topRef}>
      <button type="button" className={s.pdBack} onClick={onBack}>
        <Icon name="chevronRight" size={16} className={s.pdBackIcon} /> Purchase orders
      </button>

      <header className={s.pdHead}>
        <Avatar name={order.facility} src={order.facilityLogo} className={s.pdAvatar} />
        <div className={s.pdTitleBlock}>
          <h1 className={s.title}>{order.facility}</h1>
          <p className={s.pdMeta}>
            <span className={s.ref}>{order.ref}</span>
            {order.department ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{order.department}</span>
              </>
            ) : null}
          </p>
          <div className={s.pdPills}>
            <Pill tone={stage.tone}>{stage.label}</Pill>
            {order.priority === 'critical' || order.priority === 'high' ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}
            {order.payment ? <Pill tone={PAYMENT_META[order.payment].tone}>{PAYMENT_META[order.payment].label}</Pill> : null}
          </div>
        </div>
        <div className={s.pdActions}>
          <button type="button" className={nextAction ? s.btn : s.btnPrimary} onClick={() => sheet.download(order)} disabled={!!sheet.busyId}>
            <Icon name="printer" size={16} /> {sheet.busyId ? 'Preparing…' : 'Order sheet'}
          </button>
          {nextAction ? (
            <button type="button" className={s.btnPrimary} onClick={() => nextRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              <Icon name={order.stage === 'new' ? 'edit' : order.stage === 'invoiced' ? 'truck' : 'upload'} size={16} /> {nextAction}
            </button>
          ) : null}
        </div>
      </header>

      <section className={s.figRow} aria-label="Order summary">
        <div className={cx(s.fig, s.figDark)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Order value</span>
            <span className={s.figIcon}>
              <Icon name="receipt" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{inv ? compactMoney(order.amount, cur) : '—'}</span>
          <span className={s.figSub}>{inv ? money(order.amount, cur) : 'Not quoted yet'}</span>
        </div>
        <div className={s.fig}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Items</span>
            <span className={s.figIcon}>
              <Icon name="box" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{count}</span>
          <span className={s.figSub}>{count === 1 ? 'Requested line' : 'Requested lines'}</span>
        </div>
        <div className={cx(s.fig, s.figDark)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Paid</span>
            <span className={s.figIcon}>
              <Icon name="wallet" size={18} />
            </span>
          </span>
          <span className={s.figValue}>{order.payment ? compactMoney(order.amountPaid, cur) : '—'}</span>
          <span className={s.figSub}>{order.payment ? `${money(order.balance, cur)} balance` : 'No invoice yet'}</span>
        </div>
        <div className={s.fig}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Received</span>
            <span className={s.figIcon}>
              <Icon name="calendar" size={18} />
            </span>
          </span>
          <span className={cx(s.figValue, s.pdFigDate)}>{shortDate(order.receivedAt)}</span>
          <span className={s.figSub}>{relativeTime(order.receivedAt)}</span>
        </div>
      </section>

      <Stepper order={order} />

      {order.stage === 'cancelled' ? (
        <Callout tone="bad" icon="ban" title={inv?.status === 'rejected' ? 'Quotation declined by the facility' : 'Order cancelled by the facility'}>
          {order.cancelReason || 'No reason was given.'}
        </Callout>
      ) : null}

      <div className={s.mainGrid}>
        <div className={s.stack}>
          {order.stage === 'new' ? (
            <div ref={nextRef} className={s.odAnchor}>
              <QuotationComposer order={order} currency={currency} />
            </div>
          ) : (
            <>
              {order.stage === 'approved' ? (
                <div ref={nextRef} className={s.odAnchor}>
                  <FinalInvoicePanel order={order} />
                </div>
              ) : null}
              {order.stage === 'invoiced' ? (
                <div ref={canConfirmDelivery ? nextRef : undefined} className={s.odAnchor}>
                  <ConfirmDeliveryPanel order={order} />
                </div>
              ) : null}
              <ItemsCard order={order} />
              {DELIVERABLE_STAGES.includes(order.stage) ? <StockOutCard order={order} /> : null}
              <DocumentsCard order={order} />
            </>
          )}
        </div>

        <div className={s.stack}>
          <section className={s.ordPanel}>
            <div className={s.prdPanelHead}>
              <h2 className={s.panelTitle}>Order details</h2>
            </div>
            <dl className={s.pdList}>
              {details.map((d) => (
                <div key={d.label} className={s.pdListRow}>
                  <dt>{d.label}</dt>
                  <dd>{d.value}</dd>
                </div>
              ))}
            </dl>
            {order.req.clerkJustification ? (
              <div className={s.pdDescription}>
                <span className={s.pdDescLabel}>Clinical justification</span>
                <p>{order.req.clerkJustification}</p>
              </div>
            ) : null}
          </section>
          {order.payment && inv ? <PaymentCard order={order} /> : null}
        </div>
      </div>
    </div>
  );
}

function KV({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className={s.kvLabel}>{label}</div>
      <div className={s.kvValue}>{value}</div>
    </div>
  );
}

function ItemsCard({ order }: { order: SupplierOrder }) {
  const showSupplied = order.lines.some((l) => l.suppliedQuantity != null);
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h3 className={s.cardTitle}>Requested items</h3>
        <span className={s.ordPanelMeta}>
          {order.lines.length} item{order.lines.length === 1 ? '' : 's'}
        </span>
      </div>
      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Item</th>
              <th className={s.alignRight}>Requested</th>
              {showSupplied ? <th className={s.alignRight}>Quoted</th> : null}
            </tr>
          </thead>
          <tbody>
            {order.lines.map((l, i) => (
              <tr key={`${l.description}-${i}`}>
                <td className={s.cellTitle}>{l.description}</td>
                <td className={cx(s.alignRight, s.num)}>
                  {(Number(l.quantity) || 0).toLocaleString()} {l.unit}
                </td>
                {showSupplied ? (
                  <td className={cx(s.alignRight, s.num)}>
                    {l.suppliedQuantity != null ? `${Number(l.suppliedQuantity).toLocaleString()} ${l.unit}` : '—'}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ── Stock out for an order ──────────────────────────────────────────────── */

/**
 * Once an order is approved, its lines can be taken out of stock in one go: each line is matched to one
 * of the supplier's products by name, the quoted quantity is used, and the movement is linked to the order.
 */
function StockOutCard({ order }: { order: SupplierOrder }) {
  const { catalog, movements, adjustSupplierStock } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState<Record<number, string>>(() => {
    const out: Record<number, string> = {};
    order.lines.forEach((l, i) => {
      out[i] = matchProduct(l, catalog)?.id || '';
    });
    return out;
  });

  const productOptions = [{ value: '', label: 'Not from my products' }, ...catalog.map((c) => ({ value: c.id, label: c.name, hint: quantityLabel(c.quantity, c.unit) }))];

  const rows = order.lines.map((l, i) => {
    const qty = deliveredQty(l);
    const product = catalog.find((c) => c.id === picks[i]) || null;
    const recorded = product ? stockOutRecorded(movements, order.id, product.id) : null;
    return { line: l, index: i, qty, product, recorded };
  });

  /* Two lines may point at the same product: issue their total once. */
  const pending = new Map<string, { product: NonNullable<(typeof rows)[number]['product']>; qty: number }>();
  for (const r of rows) {
    if (!r.product || r.recorded || r.qty <= 0) continue;
    const cur = pending.get(r.product.id);
    pending.set(r.product.id, { product: r.product, qty: (cur?.qty || 0) + r.qty });
  }
  const short = [...pending.values()].filter((p) => p.qty > (Number(p.product.quantity) || 0));
  const ready = [...pending.values()].filter((p) => p.qty <= (Number(p.product.quantity) || 0));
  const doneCount = rows.filter((r) => r.recorded).length;
  const allDone = rows.length > 0 && rows.every((r) => r.recorded || r.qty <= 0);

  async function recordAll() {
    if (!ready.length) return;
    setBusy(true);
    let ok = 0;
    try {
      for (const p of ready) {
        await adjustSupplierStock(p.product.id, {
          direction: 'out',
          quantity: p.qty,
          reason: suppliedReason(order),
          orderId: order.id,
          orderRef: order.ref,
        });
        ok += 1;
      }
      showFlash(`Stock out recorded for ${ok} product${ok === 1 ? '' : 's'} on ${order.ref}.`, 'ok');
    } catch (e) {
      const msg = (e instanceof Error && e.message) || 'Could not record the stock out.';
      showFlash(ok ? `${ok} recorded, then: ${msg}` : msg, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <h3 className={s.cardTitle}>Stock out</h3>
          <p className={s.cardSub}>Take this order out of your stock in one step</p>
        </div>
        <span className={s.ordPanelMeta}>
          {doneCount} of {rows.length} recorded
        </span>
      </div>
      <div className={s.tableWrap}>
        <table className={cx(s.table, s.soTable)}>
          <thead>
            <tr>
              <th>Item</th>
              <th className={s.alignRight}>Quantity</th>
              <th>From product</th>
              <th className={s.alignRight}>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const stock = r.product ? Number(r.product.quantity) || 0 : 0;
              const lacking = !!r.product && !r.recorded && (pending.get(r.product.id)?.qty || 0) > stock;
              return (
                <tr key={`${r.line.description}-${r.index}`}>
                  <td className={s.cellTitle}>{r.line.description}</td>
                  <td className={cx(s.alignRight, s.num)}>{quantityLabel(r.qty, r.line.unit)}</td>
                  <td className={s.soPick}>
                    {r.recorded ? (
                      <span className={s.soProduct}>{r.product?.name}</span>
                    ) : (
                      <Select
                        label={`Product for ${r.line.description}`}
                        value={picks[r.index] || ''}
                        onChange={(v) => setPicks((cur) => ({ ...cur, [r.index]: v }))}
                        options={productOptions}
                      />
                    )}
                  </td>
                  <td className={s.alignRight}>
                    {r.recorded ? (
                      <Pill tone="ok">Recorded</Pill>
                    ) : !r.product ? (
                      <span className={cx(s.small, s.muted)}>Skipped</span>
                    ) : lacking ? (
                      <Pill tone="bad">Only {stock.toLocaleString()} in stock</Pill>
                    ) : (
                      <span className={cx(s.small, s.muted)}>{stock.toLocaleString()} in stock</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className={s.soFoot}>
        {allDone ? (
          <span className={s.soDone}>
            <Icon name="checkCircle" size={16} /> Stock out recorded for this order
          </span>
        ) : (
          <span className={cx(s.small, s.muted)}>
            {[
              ready.length ? `Removes ${ready.length} product${ready.length === 1 ? '' : 's'} from stock, linked to ${order.ref}` : '',
              short.length ? `${short.length} short: record stock in first` : '',
            ]
              .filter(Boolean)
              .join(' · ') || 'Pick the product each item came from'}
          </span>
        )}
        {!allDone ? (
          <button type="button" className={s.btnPrimary} onClick={recordAll} disabled={busy || !ready.length}>
            <Icon name="arrowUp" size={16} /> {busy ? 'Recording…' : 'Record stock out'}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function DocumentsCard({ order }: { order: SupplierOrder }) {
  const inv = order.invoice;
  if (!inv) return null;
  const quote = resolvePortalDocumentUrl(inv.attachmentUrl);
  const final = resolvePortalDocumentUrl(inv.finalInvoiceUrl);
  const delivery = resolvePortalDocumentUrl(inv.deliveryNoteUrl);
  if (!quote && !final && !delivery) return null;
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h3 className={s.cardTitle}>Documents</h3>
      </div>
      <div className={cx(s.cardBody, s.stack)} style={{ gap: '0.75em' }}>
        {quote ? (
          <DocLink title="Quotation / proforma" sub={`${inv.reference || 'Quotation'} · ${money(order.amount, order.currency)}`} href={quote} />
        ) : null}
        {final ? <DocLink title="Final tax invoice" sub="Attached by you" href={final} /> : null}
        {delivery ? <DocLink title="Goods received note" sub="Delivery confirmed" href={delivery} /> : null}
      </div>
    </section>
  );
}

/** Proof-of-payment files the facility's accountant uploaded: the main one plus any per-instalment proofs. */
function paymentProofs(order: SupplierOrder) {
  const inv = order.invoice;
  if (!inv) return [];
  const out: { href: string; sub: string }[] = [];
  const seen = new Set<string>();
  const main = resolvePortalDocumentUrl(inv.paymentProofUrl);
  if (main) {
    seen.add(main);
    out.push({ href: main, sub: `Uploaded by ${order.facility}${inv.paidAt ? ` · ${shortDate(inv.paidAt)}` : ''}` });
  }
  for (const x of inv.installments || []) {
    const href = resolvePortalDocumentUrl(x.paymentProofUrl);
    if (!href || seen.has(href)) continue;
    seen.add(href);
    out.push({ href, sub: `${money(x.amount, order.currency)}${x.paidAt ? ` · ${shortDate(x.paidAt)}` : ''}` });
  }
  return out;
}

/** The server accepts the supplier's delivery note once payment is settled or released on credit. */
function deliverySettled(order: SupplierOrder) {
  const status = String(order.invoice?.status || '');
  return ['paid', 'creditPurchase'].includes(status);
}

function PaymentCard({ order }: { order: SupplierOrder }) {
  const inv = order.invoice;
  const [sending, setSending] = useState(false);
  if (!inv || !order.payment) return null;
  const pct = order.amount > 0 ? Math.min(100, Math.round((order.amountPaid / order.amount) * 100)) : 0;
  const deadline = inv.paymentDeadline || inv.dueDate;
  const channel = paymentChannelLabel(inv.paymentChannel);
  const proofs = paymentProofs(order);
  const receipt = resolvePortalDocumentUrl(inv.receiptUrl);
  const received = order.amountPaid > 0;
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h3 className={s.cardTitle}>Payment</h3>
        <Pill tone={PAYMENT_META[order.payment].tone}>{PAYMENT_META[order.payment].label}</Pill>
      </div>
      <div className={cx(s.cardBody, s.stack)} style={{ gap: '1em' }}>
        <div className={s.kvGrid}>
          <KV label="Quotation total" value={money(order.amount, order.currency)} />
          <KV label="Received" value={money(order.amountPaid, order.currency)} />
          <KV label="Balance due" value={money(order.balance, order.currency)} />
          {inv.paidAt ? <KV label="Paid on" value={shortDate(inv.paidAt)} /> : deadline ? <KV label="Payment deadline" value={shortDate(deadline)} /> : null}
          {channel && received ? <KV label="Method" value={channel} /> : null}
        </div>
        <div className={s.progress} aria-label={`${pct}% paid`}>
          <div className={s.progressBar} style={{ width: `${pct}%`, background: 'var(--sp-ok)' }} />
        </div>
        {inv.status === 'creditPurchase' ? (
          <p className={cx(s.small, s.muted)}>Credit purchase: paid on the agreed credit terms.</p>
        ) : null}
        {proofs.length ? (
          <div className={s.stack} style={{ gap: '0.5em' }}>
            {proofs.map((p) => (
              <DocLink key={p.href} title="Proof of payment" sub={p.sub} href={p.href} />
            ))}
          </div>
        ) : received ? (
          <p className={cx(s.small, s.muted)}>No proof of payment uploaded by the facility yet.</p>
        ) : null}
        {received ? (
          <div className={s.payReceipt}>
            {receipt ? (
              <DocLink
                title="Receipt sent"
                sub={`${receiptNumber(order)}${inv.receiptSentAt ? ` · ${shortDate(inv.receiptSentAt)}` : ''}`}
                href={receipt}
              />
            ) : (
              <div className={s.payReceiptText}>
                <span className={s.strong}>Receipt</span>
                <span className={cx(s.small, s.muted)}>Optional: send {order.facility} a receipt for this payment</span>
              </div>
            )}
            <button type="button" className={s.btn} onClick={() => setSending(true)}>
              <Icon name="receipt" size={16} /> {receipt ? 'Send again' : 'Send receipt'}
            </button>
          </div>
        ) : null}
      </div>
      {sending ? <ReceiptModal order={order} onClose={() => setSending(false)} /> : null}
    </section>
  );
}

/* ── Receipt ─────────────────────────────────────────────────────────────── */

function ReceiptModal({ order, onClose }: { order: SupplierOrder; onClose: () => void }) {
  const { sendSupplierReceipt, user, state } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'' | 'download' | 'send'>('');
  const inv = order.invoice;

  const issuer = {
    companyName: String(user?.companyName || state.company?.name || 'Supplier'),
    logoUrl: user?.logoUrl || state.company?.logoUrl,
    contactName: user?.fullName,
    phone: user?.phone,
    email: user?.email,
    location: user?.location,
  };

  async function download() {
    setBusy('download');
    try {
      const file = await buildReceiptPdf(order, issuer, note);
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not build the receipt.', 'error');
    } finally {
      setBusy('');
    }
  }

  async function send() {
    if (!inv) return;
    setBusy('send');
    try {
      const file = await buildReceiptPdf(order, issuer, note);
      const res = await apiUploadMedia(file);
      if (!res?.secure_url) throw new Error('Upload failed — no file address returned.');
      await sendSupplierReceipt(inv.id, res.secure_url);
      showFlash(`Receipt sent to ${order.facility}.`, 'ok');
      onClose();
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not send the receipt.', 'error');
    } finally {
      setBusy('');
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      width={520}
      title="Send a payment receipt"
      subtitle={`${receiptNumber(order)} · ${order.facility}`}
      footer={
        <>
          <button type="button" className={s.btn} onClick={download} disabled={!!busy}>
            <Icon name="download" size={16} /> {busy === 'download' ? 'Preparing…' : 'Download'}
          </button>
          <button type="button" className={s.btnPrimary} onClick={send} disabled={!!busy}>
            <Icon name="receipt" size={16} /> {busy === 'send' ? 'Sending…' : 'Send to facility'}
          </button>
        </>
      }
    >
      <div className={s.totals} style={{ justifySelf: 'stretch', width: 'auto' }}>
        <div className={s.totalRow}>
          <span className={s.muted}>Order total</span>
          <span>{money(order.amount, order.currency)}</span>
        </div>
        <div className={s.totalRow}>
          <span className={s.muted}>Balance remaining</span>
          <span>{money(order.balance, order.currency)}</span>
        </div>
        <div className={cx(s.totalRow, s.totalGrand)}>
          <span>Amount received</span>
          <span>{money(order.amountPaid, order.currency)}</span>
        </div>
      </div>
      <Field label="Note on the receipt" optional>
        <textarea className={s.textarea} placeholder="e.g. Thank you for your prompt payment" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <p className={cx(s.small, s.muted)}>
        The receipt is generated as a PDF with your company details. {order.facility}&apos;s accountants are notified and can open it from the order.
      </p>
    </Modal>
  );
}

/* ── Confirm delivery ────────────────────────────────────────────────────── */

function ConfirmDeliveryPanel({ order }: { order: SupplierOrder }) {
  const { attachDeliveryNote } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const inv = order.invoice;
  if (!inv) return null;

  if (!deliverySettled(order)) {
    return (
      <Callout tone="neutral" icon="truck" title={`Waiting for ${order.facility} to settle payment`}>
        You can confirm delivery here once the facility pays or releases the order on credit. Until then, they confirm receipt by uploading the goods received note.
      </Callout>
    );
  }

  async function submit() {
    if (!file || !inv) return;
    setBusy(true);
    setProgress(0);
    try {
      const res = await apiUploadMedia(file, { onProgress: setProgress });
      if (!res?.secure_url) throw new Error('Upload failed — no file address returned.');
      await attachDeliveryNote(inv.id, res.secure_url);
      showFlash(`Delivery confirmed. ${order.ref} is completed.`, 'ok');
      setFile(null);
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not confirm the delivery. Please try again.', 'error');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <section className={cx(s.card, s.quoteCard)}>
      <div className={s.cardHead}>
        <div>
          <h3 className={s.cardTitle}>Confirm delivery</h3>
          <p className={s.cardSub}>Upload the delivery note signed by {order.facility} to complete this order</p>
        </div>
      </div>
      <div className={cx(s.cardBody, s.stack)} style={{ gap: '1em' }}>
        {file ? (
          <div className={s.docChip}>
            <span className={s.docIcon}>
              <Icon name="file" />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className={s.strong} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {file.name}
              </div>
              <div className={cx(s.small, s.muted)}>{(file.size / 1024 / 1024).toFixed(2)} MB</div>
            </div>
            <button type="button" className={s.iconBtn} onClick={() => setFile(null)} aria-label="Remove file" disabled={busy}>
              <Icon name="x" />
            </button>
          </div>
        ) : (
          <PdfDropzone onFile={(f) => validatePdfUpload(f, showFlash) && setFile(f)} title="Drop the signed delivery note (PDF) or click to browse" />
        )}
        {progress != null ? <UploadProgress percent={progress} /> : null}
        <div className={s.soFoot} style={{ padding: 0, border: 0 }}>
          <span className={cx(s.small, s.muted)}>The facility can also confirm it by uploading their goods received note</span>
          <button type="button" className={s.btnPrimary} disabled={!file || busy} onClick={submit}>
            <Icon name="checkCircle" size={16} /> {busy ? 'Confirming…' : 'Confirm delivery'}
          </button>
        </div>
      </div>
    </section>
  );
}

/* ── Final invoice ───────────────────────────────────────────────────────── */

function FinalInvoicePanel({ order }: { order: SupplierOrder }) {
  const { attachFinalInvoice } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const inv = order.invoice;

  if (!inv) return null;

  function pick(f: File) {
    if (validatePdfUpload(f, showFlash)) setFile(f);
  }

  async function submit() {
    if (!file || !inv) return;
    setBusy(true);
    setProgress(0);
    try {
      const res = await apiUploadMedia(file, { onProgress: setProgress });
      if (!res?.secure_url) throw new Error('Upload failed — no file address returned.');
      await attachFinalInvoice(inv.id, res.secure_url);
      showFlash('Tax invoice attached. The facility has been notified.', 'ok');
      setFile(null);
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not attach the invoice. Please try again.', 'error');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <section className={s.card} style={{ borderColor: 'color-mix(in srgb, var(--sp-warn) 40%, var(--ec-border))' }}>
      <div className={s.cardHead}>
        <div>
          <h3 className={s.cardTitle}>Attach the final tax invoice</h3>
          <p className={s.cardSub}>Approved for {money(order.amount, order.currency)}</p>
        </div>
      </div>
      <div className={cx(s.cardBody, s.stack)} style={{ gap: '1em' }}>
        {file ? (
          <div className={s.docChip}>
            <span className={s.docIcon}>
              <Icon name="file" />
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className={s.strong} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {file.name}
              </div>
              <div className={cx(s.small, s.muted)}>{(file.size / 1024 / 1024).toFixed(2)} MB</div>
            </div>
            <button type="button" className={s.iconBtn} onClick={() => setFile(null)} aria-label="Remove file" disabled={busy}>
              <Icon name="x" />
            </button>
          </div>
        ) : (
          <PdfDropzone onFile={pick} title="Drop the tax invoice (PDF) or click to browse" />
        )}
        {progress != null ? <UploadProgress percent={progress} /> : null}
        <div className={s.row} style={{ justifyContent: 'flex-end' }}>
          <button type="button" className={s.btnPrimary} disabled={!file || busy} onClick={submit}>
            <Icon name="upload" size={16} /> {busy ? 'Attaching…' : 'Attach invoice'}
          </button>
        </div>
      </div>
    </section>
  );
}

/* ── Quotation composer ──────────────────────────────────────────────────── */

type ComposeMode = 'create' | 'upload';

const PAYMENT_TERMS = ['Payment on delivery', 'Net 15 days', 'Net 30 days', 'Net 60 days', 'Advance payment'];
const VALIDITY = [7, 15, 30, 60, 90];

function QuotationComposer({ order, currency }: { order: SupplierOrder; currency: string }) {
  const { submitSupplierProforma, user, state, catalog } = useSupplierWorkspace();
  const { showFlash } = useFlash();
  const [mode, setMode] = useState<ComposeMode>('create');
  const [reference, setReference] = useState(defaultQuotationRef(order.id));
  const [notes, setNotes] = useState('');
  const [vat, setVat] = useState(true);
  const [validityDays, setValidityDays] = useState(30);
  const [leadTime, setLeadTime] = useState('');
  const [paymentTerms, setPaymentTerms] = useState(PAYMENT_TERMS[2]);
  const [uploadAmount, setUploadAmount] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  /** Prefill unit prices from the supplier's own product list when the names match. */
  const [lines, setLines] = useState<QuoteLine[]>(() =>
    order.lines.map((l) => {
      const match = catalog.find((c) => c.name.trim().toLowerCase() === String(l.description || '').trim().toLowerCase());
      return {
        description: l.description,
        unit: l.unit,
        requested: Number(l.quantity) || 0,
        supply: Number(l.quantity) || 0,
        unitPrice: match && Number(match.price) > 0 ? Number(match.price) : 0,
      };
    })
  );

  const totals = quoteTotals(lines, vat);
  const anyPartial = lines.some((l) => l.supply < l.requested);

  function setLine(i: number, patch: Partial<QuoteLine>) {
    setLines((cur) => cur.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }

  function composeNotes() {
    const parts = [] as string[];
    if (mode === 'create') {
      parts.push(`Payment terms: ${paymentTerms}`);
      if (leadTime.trim()) parts.push(`Delivery lead time: ${leadTime.trim()}`);
      parts.push(`Valid for ${validityDays} days`);
    }
    if (notes.trim()) parts.push(notes.trim());
    return parts.join(' · ');
  }

  async function submit() {
    if (!reference.trim()) {
      showFlash('Add a quotation reference.', 'warn');
      return;
    }
    if (!lines.some((l) => l.supply > 0)) {
      showFlash('Quote at least one item with a supply quantity above zero.', 'warn');
      return;
    }
    let amount = 0;
    if (mode === 'create') {
      const missing = lines.find((l) => l.supply > 0 && !(l.unitPrice > 0));
      if (missing) {
        showFlash(`Enter a unit price for “${missing.description}”.`, 'warn');
        return;
      }
      amount = totals.total;
    } else {
      amount = Number(uploadAmount);
      if (!file) {
        showFlash('Attach your quotation PDF.', 'warn');
        return;
      }
      if (!(amount > 0)) {
        showFlash('Enter the quotation total amount.', 'warn');
        return;
      }
    }

    setBusy(true);
    setProgress(0);
    showFlash(mode === 'create' ? 'Generating your quotation…' : 'Uploading your quotation…', 'loading');
    try {
      const doc =
        mode === 'create'
          ? await buildQuotationPdf(
              order,
              lines,
              { reference: reference.trim(), currency, vat, validityDays, leadTime, paymentTerms, notes },
              {
                companyName: String(user?.companyName || state.company?.name || 'Supplier'),
                logoUrl: user?.logoUrl || state.company?.logoUrl,
                contactName: user?.fullName,
                phone: user?.phone,
                email: user?.email,
                location: user?.location,
              }
            )
          : file;
      if (!doc) throw new Error('No document to upload.');
      const res = await apiUploadMedia(doc, { onProgress: setProgress });
      if (!res?.secure_url) throw new Error('Upload failed — no file address returned.');
      await submitSupplierProforma(order.id, {
        reference: reference.trim(),
        amount,
        currency,
        attachmentUrl: res.secure_url,
        notes: composeNotes(),
        lines: lines.map((l) => ({ suppliedQuantity: Math.max(0, Number(l.supply) || 0) })),
      });
      showFlash('Quotation sent. The facility will review it and you will be notified.', 'ok');
    } catch (e) {
      showFlash((e instanceof Error && e.message) || 'Could not send the quotation. Please try again.', 'error');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const fileChip = file ? (
    <div className={s.docChip}>
      <span className={s.docIcon}>
        <Icon name="file" />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className={s.strong} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {file.name}
        </div>
        <div className={cx(s.small, s.muted)}>{(file.size / 1024 / 1024).toFixed(2)} MB</div>
      </div>
      <button type="button" className={s.iconBtn} onClick={() => setFile(null)} aria-label="Remove file" disabled={busy}>
        <Icon name="x" />
      </button>
    </div>
  ) : null;

  return (
    <section className={cx(s.card, s.quoteCard)}>
      <div className={s.cardHead}>
        <h3 className={s.cardTitle}>Your quotation</h3>
        <Segmented
          label="How to provide the quotation"
          value={mode}
          onChange={setMode}
          items={[
            { key: 'create', label: 'Create here' },
            { key: 'upload', label: 'Upload PDF' },
          ]}
        />
      </div>
      <div className={cx(s.cardBody, s.quoteBody)}>
        <div className={cx(s.tableWrap, s.quoteTableWrap)}>
          <table className={cx(s.table, s.quoteTable)}>
            <thead>
              <tr>
                <th>Item</th>
                <th className={s.alignRight}>Requested</th>
                <th className={s.alignRight}>You supply</th>
                {mode === 'create' ? (
                  <>
                    <th className={s.alignRight}>Unit price</th>
                    <th className={s.alignRight}>Amount</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={`${l.description}-${i}`}>
                  <td className={s.cellTitle}>{l.description}</td>
                  <td className={cx(s.alignRight, s.num, s.muted)}>
                    {l.requested.toLocaleString()} {l.unit || 'units'}
                  </td>
                  <td className={s.alignRight}>
                    <input
                      className={cx(s.input, s.quoteInput, l.supply < l.requested && s.quoteInputShort)}
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={Number.isFinite(l.supply) ? l.supply : 0}
                      onChange={(e) => setLine(i, { supply: Math.max(0, Number(e.target.value) || 0) })}
                      aria-label={`Supply quantity for ${l.description}`}
                    />
                  </td>
                  {mode === 'create' ? (
                    <>
                      <td className={s.alignRight}>
                        <input
                          className={cx(s.input, s.quoteInput)}
                          type="number"
                          min={0}
                          inputMode="decimal"
                          placeholder="0"
                          value={l.unitPrice || ''}
                          onChange={(e) => setLine(i, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                          aria-label={`Unit price for ${l.description} (${currency})`}
                        />
                      </td>
                      <td className={cx(s.alignRight, s.num, s.strong)}>{money(l.supply * l.unitPrice, currency)}</td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {anyPartial ? (
          <p className={s.quoteNote}>
            <Icon name="alert" size={16} /> Some items are quoted below the requested quantity.
          </p>
        ) : null}

        {mode === 'create' ? (
          <div className={s.quoteSummary}>
            <div className={s.formGrid}>
              <Field label="Reference">
                <input className={s.input} value={reference} onChange={(e) => setReference(e.target.value)} />
              </Field>
              <Field label="Payment terms">
                <Select label="Payment terms" value={paymentTerms} onChange={setPaymentTerms} options={PAYMENT_TERMS.map((t) => ({ value: t, label: t }))} />
              </Field>
              <Field label="Valid for">
                <Select
                  label="Valid for"
                  value={String(validityDays)}
                  onChange={(v) => setValidityDays(Number(v))}
                  options={VALIDITY.map((d) => ({ value: String(d), label: `${d} days` }))}
                />
              </Field>
              <Field label="Lead time" optional>
                <input className={s.input} placeholder="e.g. 3 days" value={leadTime} onChange={(e) => setLeadTime(e.target.value)} />
              </Field>
            </div>
            <div className={s.totals}>
              <Switch checked={vat} onChange={setVat} label="Add VAT (18%)" />
              <div className={s.totalRow}>
                <span className={s.muted}>Subtotal</span>
                <span>{money(totals.subtotal, currency)}</span>
              </div>
              {vat ? (
                <div className={s.totalRow}>
                  <span className={s.muted}>VAT</span>
                  <span>{money(totals.tax, currency)}</span>
                </div>
              ) : null}
              <div className={cx(s.totalRow, s.totalGrand)}>
                <span>Total</span>
                <span>{money(totals.total, currency)}</span>
              </div>
            </div>
          </div>
        ) : (
          <>
            {fileChip || <PdfDropzone onFile={(f) => validatePdfUpload(f, showFlash) && setFile(f)} title="Drop your quotation (PDF) or click to browse" />}
            <div className={s.formGrid}>
              <Field label="Reference">
                <input className={s.input} value={reference} onChange={(e) => setReference(e.target.value)} />
              </Field>
              <Field label={`Total incl. taxes (${currency})`}>
                <input
                  className={s.input}
                  type="number"
                  min={0}
                  inputMode="decimal"
                  placeholder="0"
                  value={uploadAmount}
                  onChange={(e) => setUploadAmount(e.target.value)}
                />
              </Field>
            </div>
          </>
        )}

        <Field label="Note to the facility" optional>
          <textarea
            className={s.textarea}
            placeholder="Substitutions, brand or pack size…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>

        {progress != null ? <UploadProgress percent={progress} /> : null}
        <div className={s.quoteActions}>
          <button type="button" className={s.btnPrimary} onClick={submit} disabled={busy}>
            <Icon name="checkCircle" size={16} /> {busy ? 'Sending…' : 'Send quotation'}
          </button>
        </div>
      </div>
    </section>
  );
}
