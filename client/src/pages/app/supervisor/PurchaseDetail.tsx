/* One purchase request, from the clerk's request to payment. Approvals and Purchases both open it. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { RequisitionPdfModal, downloadRequisitionPdf } from '../../../components/RequisitionPdfModal.tsx';
import { resolvePortalDocumentUrl } from '../../../components/InvoiceDocumentActions.tsx';
import type { StockItem } from '../../../types/portal.ts';
import { Avatar, Callout, DocLink, Field, Icon, Pill, Select, cx, styles as s } from '../workspace/ui.tsx';
import {
  PAYMENT_META,
  PRIORITY_META,
  PURCHASE_STEPS,
  STAGE_META,
  STOCK_LEVEL_META,
  compactMoney,
  dateTime,
  daysWaiting,
  money,
  plural,
  relativeTime,
  shortDate,
  stepIndex,
  stockLevel,
  type Purchase,
} from './supervisorModel.ts';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

export default function PurchaseDetail({ purchase: p, backLabel, onBack }: { purchase: Purchase; backLabel: string; onBack: () => void }) {
  const { state } = useSupervisorWorkspace();
  const topRef = useRef<HTMLDivElement>(null);
  const decideRef = useRef<HTMLDivElement>(null);
  const [letterOpen, setLetterOpen] = useState(false);
  useEffect(() => {
    topRef.current?.scrollIntoView({ block: 'start' });
  }, [p.id]);

  const stage = STAGE_META[p.stage];
  const pr = PRIORITY_META[p.priority] || PRIORITY_META.normal;
  const urgent = p.priority === 'critical' || p.priority === 'high';
  const quoted = Boolean(p.invoice);
  const reviewing = p.stage === 'review';

  const details: { label: string; value: ReactNode }[] = [
    { label: 'Request number', value: <span className={cx(s.ref, s.pdRef)}>{p.ref}</span> },
    { label: 'Requested by', value: p.clerkName },
    { label: 'Department / ward', value: p.department || '—' },
    { label: 'Delivery location', value: p.location || '—' },
    { label: 'Priority', value: <Pill tone={pr.tone}>{pr.label}</Pill> },
    { label: 'Requested', value: dateTime(p.requestedAt) },
    ...(reviewing
      ? []
      : [
          { label: 'Supplier', value: p.supplierName || (p.external ? 'Outside supplier' : '—') },
          { label: 'Decided by', value: p.req.reviewedByName || '—' },
          { label: 'Decided', value: dateTime(p.req.reviewedAt) },
        ]),
    ...(p.invoice?.reference ? [{ label: 'Quotation', value: <span className={cx(s.ref, s.pdRef)}>{p.invoice.reference}</span> }] : []),
  ];

  return (
    <div className={cx(s.page, s.odPage)} ref={topRef}>
      <button type="button" className={s.pdBack} onClick={onBack}>
        <Icon name="chevronRight" size={16} className={s.pdBackIcon} /> {backLabel}
      </button>

      <header className={s.pdHead}>
        <Avatar name={p.clerkName} className={s.pdAvatar} />
        <div className={s.pdTitleBlock}>
          <h1 className={s.title}>{p.title}</h1>
          <p className={s.pdMeta}>
            <span className={s.ref}>{p.ref}</span>
            <span aria-hidden="true">·</span>
            <span>{p.clerkName}</span>
            {p.department ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{p.department}</span>
              </>
            ) : null}
          </p>
          {/* The stage is shown by the progress steps below; only what they don't say gets a tag here */}
          {urgent || p.payment ? (
            <div className={s.pdPills}>
              {urgent ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}
              {p.payment ? <Pill tone={PAYMENT_META[p.payment].tone}>{PAYMENT_META[p.payment].label}</Pill> : null}
            </div>
          ) : null}
        </div>
        <div className={s.pdActions}>
          <button type="button" className={reviewing ? s.btn : s.btnPrimary} onClick={() => setLetterOpen(true)}>
            <Icon name="file" size={16} /> Request letter
          </button>
          {reviewing ? (
            <button type="button" className={s.btn} onClick={() => decideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              <Icon name="checkCircle" size={16} /> Make a decision
            </button>
          ) : null}
        </div>
      </header>

      <section className={cx(s.figRow, reviewing && s.figRow3)} aria-label="Request summary">
        <div className={cx(s.fig, p.amount > 0 && s.figDark)}>
          <span className={s.figTop}>
            <span className={s.figLabel}>{quoted ? 'Quoted value' : 'Estimated cost'}</span>
          </span>
          <span className={s.figValue}>{p.amount ? compactMoney(p.amount, p.currency) : <span className={s.figNone}>Not given</span>}</span>
          <span className={s.figSub}>{p.amount ? money(p.amount, p.currency) : 'The clerk left it blank'}</span>
        </div>
        <div className={s.fig}>
          <span className={s.figTop}>
            <span className={s.figLabel}>Items</span>
          </span>
          <span className={s.figValue}>{p.itemCount}</span>
          <span className={s.figSub}>On the request</span>
        </div>
        {reviewing ? (
          /* Nothing is paid before a decision; how long it has waited is what matters now */
          <div className={s.fig}>
            <span className={s.figTop}>
              <span className={s.figLabel}>Waiting for you</span>
            </span>
            <span className={s.figValue}>{plural(daysWaiting(p), 'day')}</span>
            <span className={s.figSub}>Since {shortDate(p.requestedAt)}</span>
          </div>
        ) : (
          <>
          <div className={s.fig}>
            <span className={s.figTop}>
              <span className={s.figLabel}>Paid</span>
            </span>
            <span className={s.figValue}>{p.payment ? compactMoney(p.amountPaid, p.currency) : <span className={s.figNone}>Nothing yet</span>}</span>
            <span className={s.figSub}>{p.payment ? `${money(p.balance, p.currency)} still due` : 'No invoice yet'}</span>
          </div>
          <div className={s.fig}>
            <span className={s.figTop}>
              <span className={s.figLabel}>Requested</span>
            </span>
            <span className={cx(s.figValue, s.pdFigDate)}>{shortDate(p.requestedAt)}</span>
            <span className={s.figSub}>{relativeTime(p.requestedAt)}</span>
          </div>
          </>
        )}
      </section>

      <Stepper purchase={p} />

      {p.stage === 'rejected' ? (
        <Callout tone="bad" icon="ban" title="You rejected this request">
          {String(p.req.supervisorNote || '').trim() || 'No reason was given.'}
        </Callout>
      ) : p.stage === 'cancelled' ? (
        <Callout tone="neutral" icon="ban" title="This request was cancelled" />
      ) : !reviewing ? (
        <Callout tone="neutral" icon="info" title={stage.label}>
          {stage.hint}
          {p.req.supervisorNote ? ` · Your note: “${p.req.supervisorNote}”` : ''}
        </Callout>
      ) : null}

      <div className={s.mainGrid}>
        <div className={s.stack}>
          {reviewing ? (
            <div ref={decideRef} className={s.odAnchor}>
              <DecisionPanel purchase={p} onDecided={onBack} />
            </div>
          ) : null}
          <ItemsCard purchase={p} stock={state.stockItems || []} />
          <DocumentsCard purchase={p} />
        </div>

        <div className={s.stack}>
          <section className={s.ordPanel}>
            <div className={s.prdPanelHead}>
              <h2 className={s.panelTitle}>Request details</h2>
            </div>
            <dl className={s.pdList}>
              {details.map((d) => (
                <div key={d.label} className={s.pdListRow}>
                  <dt>{d.label}</dt>
                  <dd>{d.value}</dd>
                </div>
              ))}
            </dl>
            {p.req.clerkJustification ? (
              <div className={s.pdDescription}>
                <span className={s.pdDescLabel}>Why it is needed</span>
                <p>{p.req.clerkJustification}</p>
              </div>
            ) : null}
          </section>
          {p.payment && p.invoice ? <PaymentCard purchase={p} /> : null}
        </div>
      </div>

      <RequisitionPdfModal
        isOpen={letterOpen}
        req={letterOpen ? p.req : null}
        onClose={() => setLetterOpen(false)}
        onDownload={downloadRequisitionPdf}
        users={state.users}
        company={state.company}
      />
    </div>
  );
}

function Stepper({ purchase }: { purchase: Purchase }) {
  const idx = stepIndex(purchase);
  const stopped = purchase.stage === 'rejected' || purchase.stage === 'cancelled';
  return (
    <div className={cx(s.card, s.stepper)} aria-label="Request progress">
      {PURCHASE_STEPS.map((label, i) => {
        const done = i < idx || (purchase.stage === 'done' && i === idx) || (stopped && i === 0);
        const current = i === idx && !done && !stopped;
        const failed = stopped && i === 1;
        return (
          <div key={label} className={cx(s.step, done && s.stepDone, current && s.stepCurrent, failed && s.stepCancelled)}>
            <span className={s.stepDot}>{done ? <Icon name="check" size={14} /> : failed ? <Icon name="x" size={14} /> : i + 1}</span>
            <span>{failed ? (purchase.stage === 'rejected' ? 'Rejected' : 'Cancelled') : label}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ── Approve or reject ───────────────────────────────────────────────────── */

const OUTSIDE = '__outside__';

function DecisionPanel({ purchase: p, onDecided }: { purchase: Purchase; onDecided: () => void }) {
  const { suppliers, reviewRequisition } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [supplierId, setSupplierId] = useState(suppliers.length === 1 ? suppliers[0].id : '');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ supplier?: string; note?: string }>({});
  const [busy, setBusy] = useState<'approved' | 'rejected' | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);

  const options = useMemo(
    () => [
      ...suppliers.map((u) => ({ value: u.id, label: u.companyName || u.fullName || u.email, hint: u.fullName !== u.companyName ? u.fullName : undefined })),
      { value: OUTSIDE, label: 'Outside supplier', hint: 'The clerk uploads the quotation' },
    ],
    [suppliers]
  );

  async function decide(decision: 'approved' | 'rejected') {
    const next: typeof errors = {};
    if (decision === 'approved' && !supplierId) next.supplier = 'Choose who should quote, or pick “Outside supplier”.';
    if (decision === 'rejected' && !note.trim()) next.note = 'Tell the clerk why, so they can fix and resend it.';
    setErrors(next);
    if (next.note) {
      noteRef.current?.focus();
      return;
    }
    if (next.supplier) return;
    setBusy(decision);
    try {
      await reviewRequisition(p.id, decision, note.trim(), decision === 'approved' && supplierId !== OUTSIDE ? supplierId : undefined);
      showFlash(decision === 'approved' ? `${p.ref} approved and sent for a quotation.` : `${p.ref} rejected. The clerk has been told why.`, decision === 'approved' ? 'ok' : 'warn');
      onDecided();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not save your decision. Try again.', 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={s.ordPanel} aria-labelledby="decide-title">
      <div className={s.prdPanelHead}>
        <h2 id="decide-title" className={s.panelTitle}>
          Your decision
        </h2>
      </div>
      <div className={s.setBody}>
        <Field
          label="Who should quote?"
          hint={
            suppliers.length ? (
              'The supplier gets the request and sends a quotation back.'
            ) : (
              <>
                No supplier is connected yet. <Link to={`${BASE}/suppliers?tab=find`}>Find a supplier</Link> or use an outside supplier.
              </>
            )
          }
        >
          <Select label="Supplier" value={supplierId} onChange={(v) => { setSupplierId(v); setErrors((e) => ({ ...e, supplier: undefined })); }} options={options} placeholder="Choose a supplier" disabled={!!busy} />
          {errors.supplier ? <span className={s.fieldError} role="alert">{errors.supplier}</span> : null}
        </Field>
        <Field label="Note to the clerk" hint="Optional when you approve, required when you reject">
          <textarea
            ref={noteRef}
            className={cx(s.textarea, errors.note && s.inputInvalid)}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (errors.note) setErrors((x) => ({ ...x, note: undefined }));
            }}
            placeholder="For example: approved for one month of stock only"
            disabled={!!busy}
            aria-invalid={Boolean(errors.note)}
          />
          {errors.note ? <span className={s.fieldError} role="alert">{errors.note}</span> : null}
        </Field>
      </div>
      <div className={s.setFoot}>
        <button type="button" className={s.btnDanger} onClick={() => decide('rejected')} disabled={!!busy}>
          <Icon name="x" size={16} /> {busy === 'rejected' ? 'Rejecting…' : 'Reject'}
        </button>
        <button type="button" className={s.btnPrimary} onClick={() => decide('approved')} disabled={!!busy}>
          <Icon name="check" size={16} /> {busy === 'approved' ? 'Approving…' : 'Approve and send'}
        </button>
      </div>
    </section>
  );
}

/* ── Items, with what is in stock today ─────────────────────────────────── */

function findStock(name: string, stock: StockItem[]) {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  return stock.find((i) => i.name.trim().toLowerCase() === n) || stock.find((i) => n.includes(i.name.trim().toLowerCase()) || i.name.trim().toLowerCase().includes(n));
}

function ItemsCard({ purchase: p, stock }: { purchase: Purchase; stock: StockItem[] }) {
  const lines = p.req.lines || [];
  const showCost = lines.some((l) => Number(l.estimatedCost) > 0);
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h3 className={s.cardTitle}>Requested items</h3>
        <span className={s.ordPanelMeta}>{plural(lines.length, 'item')}</span>
      </div>
      <div className={s.tableWrap}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Item</th>
              <th className={s.alignRight}>Requested</th>
              <th className={s.alignRight}>In stock now</th>
              {showCost ? <th className={s.alignRight}>Estimate</th> : null}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const item = findStock(l.description, stock);
              const level = item ? stockLevel(item) : null;
              return (
                <tr key={`${l.description}-${i}`}>
                  <td className={s.cellTitle}>{l.description}</td>
                  <td className={cx(s.alignRight, s.num)}>
                    {(Number(l.quantity) || 0).toLocaleString()} {l.unit}
                  </td>
                  <td className={cx(s.alignRight, s.num)}>
                    {item && level ? (
                      <span className={s.stockCell}>
                        {(Number(item.quantity) || 0).toLocaleString()} {item.unit}
                        {level !== 'ok' ? <Pill tone={STOCK_LEVEL_META[level].tone}>{STOCK_LEVEL_META[level].label}</Pill> : null}
                      </span>
                    ) : (
                      <span className={s.muted}>Not stocked</span>
                    )}
                  </td>
                  {showCost ? <td className={cx(s.alignRight, s.num)}>{Number(l.estimatedCost) > 0 ? money(Number(l.estimatedCost), p.currency) : '—'}</td> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DocumentsCard({ purchase: p }: { purchase: Purchase }) {
  const inv = p.invoice;
  if (!inv) return null;
  const docs = [
    { title: 'Quotation', sub: `${inv.reference || 'Quotation'} · ${money(Number(inv.amount) || 0, p.currency)}`, href: resolvePortalDocumentUrl(inv.attachmentUrl) },
    { title: 'Final tax invoice', sub: inv.invoiceNumber || 'From the supplier', href: resolvePortalDocumentUrl(inv.finalInvoiceUrl) },
    { title: 'Goods received note', sub: 'Delivery confirmed', href: resolvePortalDocumentUrl(inv.deliveryNoteUrl) },
    { title: 'Proof of payment', sub: inv.paidAt ? `Paid ${shortDate(inv.paidAt)}` : 'Uploaded by the accountant', href: resolvePortalDocumentUrl(inv.paymentProofUrl) },
    { title: 'Supplier receipt', sub: inv.receiptSentAt ? `Sent ${shortDate(inv.receiptSentAt)}` : 'From the supplier', href: resolvePortalDocumentUrl(inv.receiptUrl) },
  ].filter((d) => d.href);
  if (!docs.length) return null;
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h3 className={s.cardTitle}>Documents</h3>
        <span className={s.ordPanelMeta}>{plural(docs.length, 'file')}</span>
      </div>
      <div className={cx(s.cardBody, s.docList)}>
        {docs.map((d) => (
          <DocLink key={d.title} title={d.title} sub={d.sub} href={d.href} />
        ))}
      </div>
    </section>
  );
}

function PaymentCard({ purchase: p }: { purchase: Purchase }) {
  const inv = p.invoice;
  if (!inv) return null;
  const due = inv.paymentDeadline || inv.dueDate;
  const rows: { label: string; value: ReactNode }[] = [
    { label: 'Invoice total', value: money(p.amount, p.currency) },
    { label: 'Paid', value: money(p.amountPaid, p.currency) },
    { label: 'Still due', value: <span className={s.strong}>{money(p.balance, p.currency)}</span> },
    ...(due ? [{ label: 'Due by', value: shortDate(due) }] : []),
    ...(inv.paidAt ? [{ label: 'Paid on', value: shortDate(inv.paidAt) }] : []),
    ...(inv.paymentChannel ? [{ label: 'Paid by', value: inv.paymentChannel }] : []),
    ...(inv.installments?.length ? [{ label: 'Instalments', value: `${inv.installments.filter((x) => x.paid).length} of ${inv.installments.length} paid` }] : []),
  ];
  return (
    <section className={s.ordPanel}>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>Payment</h2>
        {p.payment ? <Pill tone={PAYMENT_META[p.payment].tone}>{PAYMENT_META[p.payment].label}</Pill> : null}
      </div>
      <dl className={s.pdList}>
        {rows.map((r) => (
          <div key={r.label} className={s.pdListRow}>
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
