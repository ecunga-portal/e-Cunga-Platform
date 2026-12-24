/*
 * One purchase request in a window over the page it was opened from.
 * The request letter is on the left; on the right the supervisor decides (while it waits for them)
 * or follows its progress to payment.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useFlash } from '../../../context/FlashContext.tsx';
import { RequisitionLetter, downloadRequisitionPdf } from '../../../components/RequisitionPdfModal.tsx';
import { resolvePortalDocumentUrl } from '../../../components/InvoiceDocumentActions.tsx';
import type { StockItem } from '../../../types/portal.ts';
import { Callout, DocLink, Field, Icon, Pill, Select, cx, styles as s } from '../workspace/ui.tsx';
import { DetailHeader, DetailPage } from './detailParts.tsx';
import {
  PAYMENT_META,
  PRIORITY_META,
  PURCHASE_STEPS,
  STAGE_META,
  STOCK_LEVEL_META,
  dateTime,
  daysWaiting,
  money,
  plural,
  shortDate,
  stepIndex,
  stockLevel,
  type Purchase,
} from './supervisorModel.ts';
import { BASE, useSupervisorWorkspace } from './useSupervisorWorkspace.ts';

export default function PurchaseDetail({ purchase: p, onBack }: { purchase: Purchase; onBack: () => void }) {
  const { state } = useSupervisorWorkspace();
  const reviewing = p.stage === 'review';
  const [lines, setLines] = useState(() => (p.req.lines || []).map((l) => ({ ...l, keep: true })));
  const pr = PRIORITY_META[p.priority] || PRIORITY_META.normal;
  const urgent = p.priority === 'critical' || p.priority === 'high';

  /* The letter follows the supervisor's changes, so what they download is what they approve. */
  const letterReq = useMemo(
    () => (reviewing ? { ...p.req, lines: lines.filter((l) => l.keep && Number(l.quantity) > 0).map(({ keep: _keep, ...l }) => l) } : p.req),
    [p.req, lines, reviewing]
  );

  return (
    <DetailPage backLabel={`Request ${p.ref}`} onBack={onBack} scrollKey={p.id}>
      <DetailHeader
        name={p.clerkName}
        title={p.title}
        meta={[<span key="r" className={s.ref}>{p.ref}</span>, p.clerkName, p.department, reviewing ? `Waiting ${plural(daysWaiting(p), 'day')}` : shortDate(p.requestedAt)]}
        pills={
          urgent || p.payment ? (
            <>
              {urgent ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}
              {p.payment ? <Pill tone={PAYMENT_META[p.payment].tone}>{PAYMENT_META[p.payment].label}</Pill> : null}
            </>
          ) : undefined
        }
        actions={
          <button type="button" className={s.btn} onClick={() => downloadRequisitionPdf(letterReq)}>
            <Icon name="download" size={16} /> Download letter
          </button>
        }
      />

      {reviewing ? null : (
        <>
          <Stepper purchase={p} />
          {p.stage === 'rejected' ? (
            <Callout tone="bad" icon="ban" title="You rejected this request">
              {String(p.req.supervisorNote || '').trim() || 'No reason was given.'}
            </Callout>
          ) : p.stage === 'cancelled' ? (
            <Callout tone="neutral" icon="ban" title="This request was cancelled" />
          ) : (
            <Callout tone="neutral" icon="info" title={STAGE_META[p.stage].label}>
              {STAGE_META[p.stage].hint}
              {p.req.supervisorNote ? ` · Your note: “${p.req.supervisorNote}”` : ''}
            </Callout>
          )}
        </>
      )}

      <div className={s.rvGrid}>
        <div className={s.rvLetter} aria-label="Request letter">
          <RequisitionLetter req={letterReq} users={state.users} company={state.company} />
        </div>
        <div className={s.rvSide}>
          {reviewing ? (
            <DecisionPanel purchase={p} lines={lines} setLines={setLines} stock={state.stockItems || []} onDecided={onBack} />
          ) : (
            <>
              <FollowUp purchase={p} />
              {p.payment && p.invoice ? <PaymentCard purchase={p} /> : null}
              <DocumentsCard purchase={p} />
            </>
          )}
        </div>
      </div>
    </DetailPage>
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

/* ── Edit the items, choose who supplies them, approve or reject ─────────── */

type EditLine = Purchase['req']['lines'][number] & { keep: boolean };
type Source = 'portal' | 'outside';

function findStock(name: string, stock: StockItem[]) {
  const n = name.trim().toLowerCase();
  if (!n) return undefined;
  return stock.find((i) => i.name.trim().toLowerCase() === n) || stock.find((i) => n.includes(i.name.trim().toLowerCase()) || i.name.trim().toLowerCase().includes(n));
}

function DecisionPanel({
  purchase: p,
  lines,
  setLines,
  stock,
  onDecided,
}: {
  purchase: Purchase;
  lines: EditLine[];
  setLines: (next: EditLine[]) => void;
  stock: StockItem[];
  onDecided: () => void;
}) {
  const { suppliers, reviewRequisition } = useSupervisorWorkspace();
  const { showFlash } = useFlash();
  const [source, setSource] = useState<Source>(suppliers.length ? 'portal' : 'outside');
  const [supplierId, setSupplierId] = useState(suppliers.length === 1 ? suppliers[0].id : '');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ supplier?: string; note?: string; items?: string }>({});
  const [busy, setBusy] = useState<'approved' | 'rejected' | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const supplierRef = useRef<HTMLDivElement>(null);

  const options = useMemo(
    () => suppliers.map((u) => ({ value: u.id, label: u.companyName || u.fullName || u.email, hint: u.fullName !== u.companyName ? u.fullName : undefined })),
    [suppliers]
  );
  const original = p.req.lines || [];
  const kept = lines.filter((l) => l.keep && Number(l.quantity) > 0);
  const changed = lines.some((l, i) => !l.keep || Number(l.quantity) !== Number(original[i]?.quantity));

  function update(i: number, patch: Partial<EditLine>) {
    setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    if (errors.items) setErrors((e) => ({ ...e, items: undefined }));
  }

  async function decide(decision: 'approved' | 'rejected') {
    const next: typeof errors = {};
    if (decision === 'approved' && !kept.length) next.items = 'Keep at least one item, or reject the request.';
    if (decision === 'approved' && source === 'portal' && !supplierId) next.supplier = 'Choose the supplier.';
    if (decision === 'rejected' && !note.trim()) next.note = 'Tell the clerk why, so they can fix it and send it again.';
    setErrors(next);
    if (next.items) return;
    if (next.supplier) {
      supplierRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
      return;
    }
    if (next.note) {
      noteRef.current?.focus();
      return;
    }
    setBusy(decision);
    try {
      const sendLines = decision === 'approved' && changed ? lines.map(({ keep, ...l }) => ({ ...l, quantity: keep ? Number(l.quantity) || 0 : 0 })) : undefined;
      await reviewRequisition(p.id, decision, note.trim(), decision === 'approved' && source === 'portal' ? supplierId : undefined, sendLines);
      showFlash(
        decision === 'rejected'
          ? `${p.ref} rejected. The clerk has been told why.`
          : source === 'portal'
            ? `${p.ref} approved and sent to the supplier.`
            : `${p.ref} approved. The clerk will buy it outside e-Cunga.`,
        decision === 'approved' ? 'ok' : 'warn'
      );
      onDecided();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not save your decision. Try again.', 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={cx(s.ordPanel, s.rvPanel)} aria-labelledby="decide-title">
      <div className={s.prdPanelHead}>
        <h2 id="decide-title" className={s.panelTitle}>
          Your decision
        </h2>
      </div>

      <div className={s.rvBody}>
        <div className={s.rvBlock}>
          <div className={s.rvBlockHead}>
            <span className={s.rvLabel}>Items</span>
            {changed ? (
              <button type="button" className={s.rvLink} onClick={() => setLines(original.map((l) => ({ ...l, keep: true })))} disabled={!!busy}>
                Undo changes
              </button>
            ) : (
              <span className={s.rvHint}>Change a quantity if needed</span>
            )}
          </div>
          <ul className={s.rvItems}>
            {lines.map((l, i) => {
              const item = findStock(l.description, stock);
              const level = item ? stockLevel(item) : null;
              return (
                <li key={`${l.description}-${i}`} className={cx(s.rvItem, !l.keep && s.rvItemOff)}>
                  <span className={s.rvItemText}>
                    <span className={s.rvItemName}>{l.description}</span>
                    <span className={s.rvItemSub}>
                      {item ? `In stock: ${(Number(item.quantity) || 0).toLocaleString()} ${item.unit}` : 'Not in stock'}
                      {level && level !== 'ok' ? <span className={s.rvItemWarn}> · {STOCK_LEVEL_META[level].label}</span> : null}
                    </span>
                  </span>
                  {l.keep ? (
                    <>
                      <span className={s.rvQty}>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          className={s.input}
                          value={String(l.quantity ?? '')}
                          onChange={(e) => update(i, { quantity: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)) })}
                          aria-label={`Quantity of ${l.description}`}
                          disabled={!!busy}
                        />
                        <span className={s.rvUnit}>{l.unit}</span>
                      </span>
                      <button type="button" className={s.iconBtn} onClick={() => update(i, { keep: false })} aria-label={`Remove ${l.description}`} disabled={!!busy}>
                        <Icon name="trash" size={16} />
                      </button>
                    </>
                  ) : (
                    <button type="button" className={s.rvLink} onClick={() => update(i, { keep: true })} disabled={!!busy}>
                      Put back
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {errors.items ? <span className={s.fieldError} role="alert">{errors.items}</span> : null}
        </div>

        <fieldset className={s.rvBlock}>
          <legend className={s.rvLabel}>Who supplies it?</legend>
          <div className={s.rvChoices}>
            <label className={cx(s.rvChoice, source === 'portal' && s.rvChoiceOn, !suppliers.length && s.rvChoiceOff)}>
              <input type="radio" name={`source-${p.id}`} checked={source === 'portal'} onChange={() => setSource('portal')} disabled={!suppliers.length || !!busy} />
              <span className={s.rvChoiceIcon}>
                <Icon name="truck" size={18} />
              </span>
              <span className={s.rvChoiceText}>
                <span className={s.rvChoiceTitle}>Our supplier</span>
                <span className={s.rvChoiceSub}>{suppliers.length ? 'Sends the quotation here' : 'None connected yet'}</span>
              </span>
            </label>
            <label className={cx(s.rvChoice, source === 'outside' && s.rvChoiceOn)}>
              <input type="radio" name={`source-${p.id}`} checked={source === 'outside'} onChange={() => setSource('outside')} disabled={!!busy} />
              <span className={s.rvChoiceIcon}>
                <Icon name="external" size={18} />
              </span>
              <span className={s.rvChoiceText}>
                <span className={s.rvChoiceTitle}>Buy outside</span>
                <span className={s.rvChoiceSub}>The clerk buys it elsewhere</span>
              </span>
            </label>
          </div>
          {source === 'portal' ? (
            <div ref={supplierRef}>
              <Select
                label="Supplier"
                value={supplierId}
                onChange={(v) => {
                  setSupplierId(v);
                  setErrors((e) => ({ ...e, supplier: undefined }));
                }}
                options={options}
                placeholder="Choose a supplier"
                disabled={!!busy}
              />
              {errors.supplier ? <span className={s.fieldError} role="alert">{errors.supplier}</span> : null}
            </div>
          ) : !suppliers.length ? (
            <span className={s.rvHint}>
              <Link to={`${BASE}/suppliers?tab=find`}>Find a supplier</Link> to send requests on e-Cunga.
            </span>
          ) : null}
        </fieldset>

        <Field label="Note to the clerk" hint="Needed if you reject">
          <textarea
            ref={noteRef}
            className={cx(s.textarea, s.rvNote, errors.note && s.inputInvalid)}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (errors.note) setErrors((x) => ({ ...x, note: undefined }));
            }}
            disabled={!!busy}
            aria-invalid={Boolean(errors.note)}
          />
          {errors.note ? <span className={s.fieldError} role="alert">{errors.note}</span> : null}
        </Field>
      </div>

      <div className={s.rvFoot}>
        <button type="button" className={s.btnDanger} onClick={() => decide('rejected')} disabled={!!busy}>
          <Icon name="x" size={16} /> {busy === 'rejected' ? 'Rejecting…' : 'Reject'}
        </button>
        <button type="button" className={s.btnPrimary} onClick={() => decide('approved')} disabled={!!busy}>
          <Icon name="check" size={16} /> {busy === 'approved' ? 'Approving…' : 'Approve'}
        </button>
      </div>
    </section>
  );
}

/* ── After the decision ──────────────────────────────────────────────────── */

function FollowUp({ purchase: p }: { purchase: Purchase }) {
  const rows: { label: string; value: ReactNode }[] = [
    { label: 'Supplier', value: p.supplierName || (p.external ? 'Bought outside' : 'Not chosen') },
    { label: 'Value', value: p.amount ? money(p.amount, p.currency) : 'Not given' },
    { label: 'Decided by', value: p.req.reviewedByName || 'Not recorded' },
    { label: 'Decided', value: p.req.reviewedAt ? dateTime(p.req.reviewedAt) : 'Not recorded' },
    ...(p.invoice?.reference ? [{ label: 'Quotation', value: <span className={s.ref}>{p.invoice.reference}</span> }] : []),
  ];
  return <ListCard title="Purchase" rows={rows} />;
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
  ];
  return <ListCard title="Payment" rows={rows} />;
}

function ListCard({ title, rows }: { title: string; rows: { label: string; value: ReactNode }[] }) {
  return (
    <section className={s.ordPanel}>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>{title}</h2>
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

function DocumentsCard({ purchase: p }: { purchase: Purchase }) {
  const inv = p.invoice;
  if (!inv) return null;
  const docs = [
    { title: 'Quotation', sub: `${inv.reference || 'Quotation'} · ${money(Number(inv.amount) || 0, p.currency)}`, href: resolvePortalDocumentUrl(inv.attachmentUrl) },
    { title: 'Final tax invoice', sub: inv.invoiceNumber || 'From the supplier', href: resolvePortalDocumentUrl(inv.finalInvoiceUrl) },
    { title: 'Goods received note', sub: 'Delivery confirmed', href: resolvePortalDocumentUrl(inv.deliveryNoteUrl) },
    { title: 'Proof of payment', sub: inv.paidAt ? `Paid ${shortDate(inv.paidAt)}` : 'From the accountant', href: resolvePortalDocumentUrl(inv.paymentProofUrl) },
    { title: 'Supplier receipt', sub: inv.receiptSentAt ? `Sent ${shortDate(inv.receiptSentAt)}` : 'From the supplier', href: resolvePortalDocumentUrl(inv.receiptUrl) },
  ].filter((d) => d.href);
  if (!docs.length) return null;
  return (
    <section className={s.ordPanel}>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>Documents</h2>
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
