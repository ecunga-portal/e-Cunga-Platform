import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { apiUploadMedia } from '../../../api/client.ts';
import { validatePdfUpload } from '../../../utils/uploadValidation.ts';
import { resolvePortalDocumentUrl } from '../../../components/InvoiceDocumentActions.tsx';
import { useShellSearchQuery } from '../../../hooks/useShellSearchQuery.ts';
import {
  Avatar,
  Callout,
  DocLink,
  Drawer,
  EmptyState,
  Field,
  Icon,
  PageHeader,
  PdfDropzone,
  Pill,
  Tabs,
  UploadProgress,
  cx,
  styles as s,
} from './ui.tsx';
import {
  PAYMENT_META,
  PRIORITY_META,
  STAGE_META,
  defaultQuotationRef,
  money,
  relativeTime,
  shortDate,
  stageIndex,
  ts,
  type OrderStage,
  type SupplierOrder,
} from './supplierModel.ts';
import { buildQuotationPdf, downloadOrderSheet, quoteTotals, type QuoteLine } from './supplierPdf.ts';
import { useSupplierWorkspace } from './useSupplierWorkspace.ts';

type TabKey = 'active' | OrderStage | 'all';

const TAB_LABELS: { key: TabKey; label: string }[] = [
  { key: 'active', label: 'Open orders' },
  { key: 'new', label: 'New' },
  { key: 'quoted', label: 'Under review' },
  { key: 'approved', label: 'Invoice due' },
  { key: 'invoiced', label: 'Invoiced' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'all', label: 'All orders' },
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

/* ── Order row (also used on the overview) ───────────────────────────────── */

export function OrderRow({ order, unread, onOpen }: { order: SupplierOrder; unread: boolean; onOpen: () => void }) {
  const stage = STAGE_META[order.stage];
  const pr = PRIORITY_META[order.priority] || PRIORITY_META.normal;
  const urgent = order.priority === 'critical' || order.priority === 'high';
  return (
    <button type="button" className={cx(s.orderRow, unread && s.orderRowUnread)} onClick={onOpen}>
      <Avatar name={order.facility} src={order.facilityLogo} />
      <div className={s.orderMain}>
        <span className={s.orderFacility}>
          {unread ? <span className={s.newDot} aria-label="Unread" /> : null}
          {order.facility}
        </span>
        <span className={s.orderMeta}>
          <span className={s.ref}>{order.ref}</span>
          {order.department ? ` · ${order.department}` : ''} · {order.lines.length} item{order.lines.length === 1 ? '' : 's'}
        </span>
      </div>
      <span className={s.orderItems} title={order.itemSummary}>
        {order.itemSummary}
      </span>
      <span className={s.row} style={{ justifyContent: 'flex-end' }}>
        {urgent ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}
        <Pill tone={stage.tone}>{stage.short}</Pill>
      </span>
      <span className={s.orderWhen}>{relativeTime(order.receivedAt)}</span>
    </button>
  );
}

/* ── Page ────────────────────────────────────────────────────────────────── */

export default function SupplierOrders() {
  const { orders, isUnread, markOrderSeen } = useSupplierWorkspace();
  const [params, setParams] = useSearchParams();
  const shellQuery = useShellSearchQuery();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'priority'>('newest');

  const tabParam = params.get('stage');
  const tab: TabKey = isTabKey(tabParam) ? tabParam : 'active';
  const openId = params.get('order') || '';

  function setTab(next: TabKey) {
    const p = new URLSearchParams(params);
    if (next === 'active') p.delete('stage');
    else p.set('stage', next);
    setParams(p, { replace: true });
  }

  function openOrder(id: string) {
    const p = new URLSearchParams(params);
    p.set('order', id);
    setParams(p);
  }

  function closeOrder() {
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

  const tabItems = TAB_LABELS.map((t) => ({ ...t, count: counts[t.key] }));

  return (
    <div className={s.page}>
      <PageHeader
        eyebrow="Order management"
        title="Purchase orders"
        subtitle="Requests sent to you by health facilities. Open an order to send your quotation, then attach the tax invoice once it is approved."
      />

      <section className={s.card}>
        <div style={{ padding: '0 1.5em' }}>
          <Tabs items={tabItems} value={tab} onChange={setTab} label="Order stage" />
        </div>
        <div className={s.toolbar}>
          <div className={s.searchWrap}>
            <Icon name="search" />
            <input
              className={s.input}
              type="search"
              placeholder="Search facility, order number or item"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search orders"
            />
          </div>
          <select className={s.select} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort orders">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="priority">Most urgent first</option>
          </select>
          <span className={cx(s.muted, s.small)} style={{ marginLeft: 'auto' }}>
            {visible.length} order{visible.length === 1 ? '' : 's'}
          </span>
        </div>

        {visible.length ? (
          <div className={s.orderList}>
            {visible.map((o) => (
              <OrderRow key={o.id} order={o} unread={isUnread(o.id, o.stage)} onOpen={() => openOrder(o.id)} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon="inbox"
            title={query || shellQuery ? 'No orders match your search' : tab === 'new' ? 'No new purchase orders' : 'Nothing here yet'}
            body={
              query || shellQuery
                ? 'Try a different facility name, order number or item.'
                : 'When a health facility sends you a purchase order, it appears here and you are notified.'
            }
          />
        )}
      </section>

      {selected ? <OrderDrawer key={selected.id} order={selected} onClose={closeOrder} /> : null}
    </div>
  );
}

/* ── Order drawer ────────────────────────────────────────────────────────── */

const STEPS = ['Order received', 'Quotation sent', 'Quotation approved', 'Invoice attached', 'Completed'];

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

function OrderDrawer({ order, onClose }: { order: SupplierOrder; onClose: () => void }) {
  const { state, user, currency } = useSupplierWorkspace();
  const stage = STAGE_META[order.stage];
  const pr = PRIORITY_META[order.priority] || PRIORITY_META.normal;
  const inv = order.invoice;
  const companyName = String(user?.companyName || state.company?.name || 'Supplier');
  const [downloading, setDownloading] = useState(false);

  async function downloadSheet() {
    setDownloading(true);
    try {
      await downloadOrderSheet(order, companyName, user?.logoUrl || state.company?.logoUrl);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={order.facility}
      subtitle={`${order.ref} · received ${shortDate(order.receivedAt)}`}
      headerExtra={
        <div className={s.row} style={{ marginTop: '0.35em' }}>
          <Pill tone={stage.tone}>{stage.label}</Pill>
          <Pill tone={pr.tone}>{pr.label}</Pill>
          {order.payment ? <Pill tone={PAYMENT_META[order.payment].tone}>{PAYMENT_META[order.payment].label}</Pill> : null}
        </div>
      }
      footer={
        <>
          <button type="button" className={s.btn} onClick={downloadSheet} disabled={downloading}>
            <Icon name="printer" size={16} /> {downloading ? 'Preparing…' : 'Download order sheet'}
          </button>
          <button type="button" className={s.btnPrimary} onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <Stepper order={order} />

      {order.stage === 'cancelled' ? (
        <Callout tone="bad" icon="ban" title={inv?.status === 'rejected' ? 'Quotation declined by the facility' : 'Order cancelled by the facility'}>
          {order.cancelReason || 'No reason was given.'}
        </Callout>
      ) : order.stage !== 'new' ? (
        <Callout tone={stage.tone} icon={order.stage === 'completed' ? 'checkCircle' : 'info'} title={stage.label}>
          {stage.hint}
        </Callout>
      ) : null}

      <section className={s.card}>
        <div className={s.cardHead}>
          <h3 className={s.cardTitle}>Order details</h3>
        </div>
        <div className={s.cardBody}>
          <div className={s.kvGrid}>
            <KV label="Health facility" value={order.facility} />
            <KV label="Department / ward" value={order.department || '—'} />
            <KV label="Delivery location" value={order.location || '—'} />
            <KV label="Approved by" value={order.requester || '—'} />
            <KV label="Order received" value={shortDate(order.receivedAt)} />
            <KV label="Priority" value={pr.label} />
          </div>
          {order.req.clerkJustification ? (
            <div style={{ marginTop: '1.1em' }}>
              <div className={s.kvLabel}>Clinical justification</div>
              <p style={{ marginTop: '0.25em' }}>{order.req.clerkJustification}</p>
            </div>
          ) : null}
        </div>
      </section>

      {order.stage === 'new' ? (
        <QuotationComposer order={order} currency={currency} />
      ) : (
        <>
          <ItemsCard order={order} />
          {order.stage === 'approved' ? <FinalInvoicePanel order={order} /> : null}
          <DocumentsCard order={order} />
          {order.payment && inv ? <PaymentCard order={order} /> : null}
          {order.stage === 'invoiced' ? (
            <Callout tone="neutral" icon="truck" title="Delivery happens outside e-Cunga">
              Deliver the items together with your delivery note. The facility&apos;s store confirms receipt in e-Cunga and the order closes automatically.
            </Callout>
          ) : null}
        </>
      )}
    </Drawer>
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
        <div>
          <h3 className={s.cardTitle}>Requested items</h3>
          <p className={s.cardSub}>
            {order.lines.length} line{order.lines.length === 1 ? '' : 's'}
          </p>
        </div>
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
        {delivery ? <DocLink title="Goods received note" sub="Uploaded by the facility" href={delivery} /> : null}
      </div>
    </section>
  );
}

function PaymentCard({ order }: { order: SupplierOrder }) {
  const inv = order.invoice;
  if (!inv || !order.payment) return null;
  const pct = order.amount > 0 ? Math.min(100, Math.round((order.amountPaid / order.amount) * 100)) : 0;
  const deadline = inv.paymentDeadline || inv.dueDate;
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
          {deadline ? <KV label="Payment deadline" value={shortDate(deadline)} /> : null}
        </div>
        <div className={s.progress} aria-label={`${pct}% paid`}>
          <div className={s.progressBar} style={{ width: `${pct}%`, background: 'var(--sp-ok)' }} />
        </div>
        {inv.status === 'creditPurchase' ? (
          <p className={cx(s.small, s.muted)}>The facility recorded this as a credit purchase — payment follows the agreed credit terms.</p>
        ) : null}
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
          <p className={s.cardSub}>
            Quotation {inv.reference || ''} was approved for {money(order.amount, order.currency)}. Upload your official (EBM) invoice for the approved items.
          </p>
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
          <PdfDropzone onFile={pick} title="Drop the tax invoice PDF here or click to browse" />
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

  return (
    <section className={s.card} style={{ borderColor: 'color-mix(in srgb, var(--ec-primary) 30%, var(--ec-border))' }}>
      <div className={s.cardHead}>
        <div>
          <h3 className={s.cardTitle}>Prepare your quotation</h3>
          <p className={s.cardSub}>Confirm what you can supply and at what price. The facility reviews it before approving.</p>
        </div>
      </div>
      <div className={cx(s.cardBody, s.stack)}>
        <div className={s.choiceGrid} role="radiogroup" aria-label="How to provide the quotation">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'create'}
            className={cx(s.choice, mode === 'create' && s.choiceActive)}
            onClick={() => setMode('create')}
          >
            <Icon name="edit" size={20} />
            <span>
              <span className={s.strong}>Create in e-Cunga</span>
              <br />
              <span className={cx(s.small, s.muted)}>Enter prices and we generate a branded PDF quotation.</span>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'upload'}
            className={cx(s.choice, mode === 'upload' && s.choiceActive)}
            onClick={() => setMode('upload')}
          >
            <Icon name="upload" size={20} />
            <span>
              <span className={s.strong}>Upload my own document</span>
              <br />
              <span className={cx(s.small, s.muted)}>Attach a quotation PDF from your own system.</span>
            </span>
          </button>
        </div>

        <div className={cx(s.tableWrap, s.card)} style={{ boxShadow: 'none' }}>
          <table className={cx(s.table, s.quoteTable)}>
            <thead>
              <tr>
                <th>Item</th>
                <th className={s.alignRight}>Requested</th>
                <th className={s.alignRight}>You supply</th>
                {mode === 'create' ? (
                  <>
                    <th className={s.alignRight}>Unit price ({currency})</th>
                    <th className={s.alignRight}>Amount</th>
                  </>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={`${l.description}-${i}`}>
                  <td>
                    <div className={s.cellTitle}>{l.description}</div>
                    <div className={s.cellSub}>{l.unit || 'units'}</div>
                  </td>
                  <td className={cx(s.alignRight, s.num)}>{l.requested.toLocaleString()}</td>
                  <td className={s.alignRight}>
                    <input
                      className={cx(s.input, s.quoteInput)}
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
                          aria-label={`Unit price for ${l.description}`}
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
          <Callout tone="warn" icon="alert" title="Partial supply">
            You are quoting less than requested for some items. The facility will see the difference.
          </Callout>
        ) : null}

        {mode === 'create' ? (
          <>
            <div className={s.formGrid}>
              <Field label="Payment terms">
                <select className={s.select} style={{ width: '100%' }} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)}>
                  {PAYMENT_TERMS.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="Quotation valid for">
                <select className={s.select} style={{ width: '100%' }} value={validityDays} onChange={(e) => setValidityDays(Number(e.target.value))}>
                  {VALIDITY.map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Delivery lead time" optional>
                <input className={s.input} placeholder="e.g. 3 working days" value={leadTime} onChange={(e) => setLeadTime(e.target.value)} />
              </Field>
              <Field label="VAT">
                <label className={s.row} style={{ minHeight: '2.8em', cursor: 'pointer' }}>
                  <input type="checkbox" checked={vat} onChange={(e) => setVat(e.target.checked)} style={{ width: '1.15em', height: '1.15em' }} />
                  Add VAT at 18%
                </label>
              </Field>
            </div>
            <div className={s.totals}>
              <div className={s.totalRow}>
                <span className={s.muted}>Subtotal</span>
                <span>{money(totals.subtotal, currency)}</span>
              </div>
              {vat ? (
                <div className={s.totalRow}>
                  <span className={s.muted}>VAT (18%)</span>
                  <span>{money(totals.tax, currency)}</span>
                </div>
              ) : null}
              <div className={cx(s.totalRow, s.totalGrand)}>
                <span>Total</span>
                <span>{money(totals.total, currency)}</span>
              </div>
            </div>
          </>
        ) : (
          <>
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
              <PdfDropzone onFile={(f) => validatePdfUpload(f, showFlash) && setFile(f)} title="Drop your quotation PDF here or click to browse" />
            )}
            <Field label={`Quotation total (${currency})`} hint="Total amount on your document, including taxes.">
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
          </>
        )}

        <div className={s.formGrid}>
          <Field label="Quotation reference">
            <input className={s.input} value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <Field label="Note to the facility" optional span2>
            <textarea
              className={s.textarea}
              placeholder="Substitutions, brand or pack-size details, storage conditions…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </div>

        {progress != null ? <UploadProgress percent={progress} /> : null}
        <div className={s.spread}>
          <span className={cx(s.small, s.muted)}>
            {mode === 'create' ? 'A PDF quotation is generated and shared with the facility.' : 'Your PDF is shared with the facility as is.'}
          </span>
          <button type="button" className={s.btnPrimary} onClick={submit} disabled={busy}>
            <Icon name="checkCircle" size={16} /> {busy ? 'Sending…' : 'Send quotation'}
          </button>
        </div>
      </div>
    </section>
  );
}
