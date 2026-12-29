/*
 * One bill in a window over the page it was opened from.
 * The purchase request is on the left, so the accountant can check what was asked for and approved;
 * on the right they approve the quotation, record a payment, or follow it to the end.
 */
import { useRef, useState, type ReactNode } from 'react';
import { apiUploadMedia } from '../../../api/client.ts';
import { useFlash } from '../../../context/FlashContext.tsx';
import { RequisitionLetter, downloadRequisitionPdf } from '../../../components/RequisitionPdfModal.tsx';
import { resolvePortalDocumentUrl } from '../../../components/InvoiceDocumentActions.tsx';
import { Callout, DocLink, EmptyState, Field, Icon, PdfDropzone, Pill, Select, UploadProgress, cx, styles as s } from '../workspace/ui.tsx';
import { DetailHeader, DetailPage } from '../supervisor/detailParts.tsx';
import { Ring } from '../workspace/charts.tsx';
import rc from '../workspace/charts.module.css';
import {
  BILL_STEPS,
  OWED_STAGES,
  PAYMENT_METHODS,
  STAGE_META,
  buildPayments,
  dateTime,
  dueState,
  dueText,
  estimateGap,
  methodLabel,
  money,
  plural,
  shortDate,
  stepOf,
  toInputDate,
  type Bill,
  type PaymentEntry,
  type PaymentMethod,
} from './accountantModel.ts';
import { useAccountantWorkspace } from './useAccountantWorkspace.ts';
import a from './accountant.module.css';

const PROOF_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const PROOF_MAX = 10 * 1024 * 1024;

function proofError(file: File): string {
  if (!PROOF_TYPES.includes(file.type)) return 'Choose a PDF, JPG or PNG file.';
  if (file.size > PROOF_MAX) return 'The file is over 10 MB.';
  return '';
}

function errorText(err: unknown, fallback: string) {
  return (err instanceof Error && err.message) || fallback;
}

async function uploadFile(file: File, onProgress: (p: number) => void): Promise<string> {
  const res = await apiUploadMedia(file, { onProgress });
  const url = res?.secure_url || res?.url || '';
  if (!url) throw new Error('The upload did not return a file link. Try again.');
  return url;
}

export default function BillDetail({ bill: b, onBack }: { bill: Bill; onBack: () => void }) {
  const { state } = useAccountantWorkspace();
  const stage = STAGE_META[b.stage];
  const owed = OWED_STAGES.includes(b.stage);
  const due = dueState(b);
  const quotation = resolvePortalDocumentUrl(b.docs.quotation);
  /* Oldest first, so the list reads like a statement. */
  const payments = buildPayments([b]).reverse();

  return (
    <DetailPage backLabel={`Bill ${b.ref}`} onBack={onBack} scrollKey={b.id}>
      <DetailHeader
        name={b.supplierName}
        title={b.supplierName}
        meta={[
          <span key="r" className={s.ref}>
            {b.ref}
          </span>,
          b.reqRef ? (
            <span key="q" className={s.ref}>
              {b.reqRef}
            </span>
          ) : null,
          b.title,
          `Received ${shortDate(b.issuedAt)}`,
        ]}
        pills={
          <>
            <Pill tone={stage.tone}>{stage.label}</Pill>
            {owed && due === 'late' ? <Pill tone="bad">{dueText(b)}</Pill> : null}
            {owed && due === 'soon' ? <Pill tone="warn">{dueText(b)}</Pill> : null}
          </>
        }
        actions={
          <>
            {quotation ? (
              <a className={s.btn} href={quotation} target="_blank" rel="noreferrer">
                <Icon name="file" size={16} /> Open quotation
              </a>
            ) : null}
            {b.req ? (
              <button type="button" className={s.btn} onClick={() => b.req && downloadRequisitionPdf(b.req)}>
                <Icon name="download" size={16} /> Download request
              </button>
            ) : null}
          </>
        }
      />

      {b.stage === 'outside' ? (
        <Callout tone="neutral" icon="info" title={stage.label}>
          {stage.hint}. There is nothing to approve or pay here.
        </Callout>
      ) : b.stage === 'rejected' ? (
        <Callout tone="bad" icon="ban" title="This quotation was rejected">
          {String(b.invoice.notes || b.req?.supervisorNote || '').trim() || 'No reason was recorded.'}
        </Callout>
      ) : (
        <Stepper bill={b} />
      )}

      <div className={s.rvGrid}>
        <div className={s.rvLetter} aria-label="Purchase request">
          {b.req ? (
            <RequisitionLetter req={b.req} users={state.users} company={state.company} />
          ) : (
            <EmptyState icon="file" title="No purchase request" body="This invoice is not linked to a request in e-Cunga." />
          )}
        </div>
        <div className={s.rvSide}>
          {b.stage === 'review' ? <ReviewPanel bill={b} onDone={onBack} /> : null}
          {owed ? <PayPanel key={`${b.id}-${b.stage}-${b.amountPaid}`} bill={b} /> : null}
          {/* Nothing paid yet: the pay panel already shows the total. Credit still shows its pay-by date. */}
          {b.amountPaid > 0 || b.stage === 'credit' || b.stage === 'paid' ? <PaymentSummary bill={b} payments={payments} /> : null}
          {/* One payment: a full drop zone. Several: each row of the payment list has its own upload. */}
          {payments.length === 1 && !payments[0].proof ? <ProofPanel bill={b} payment={payments[0]} /> : null}
          {/* While in review the decision panel already links the quotation. */}
          {b.stage === 'review' ? null : <DocumentsCard bill={b} payments={payments} />}
        </div>
      </div>
    </DetailPage>
  );
}

function Stepper({ bill }: { bill: Bill }) {
  const idx = stepOf(bill.stage);
  const done = bill.stage === 'paid';
  return (
    <div className={cx(s.card, s.stepper, a.steps4)} aria-label="Bill progress">
      {BILL_STEPS.map((label, i) => {
        const isDone = i < idx || (done && i === idx);
        const current = i === idx && !isDone;
        const text = i === 2 && bill.stage === 'credit' ? 'On credit' : i === 2 && bill.stage === 'partial' ? 'Part paid' : label;
        return (
          <div key={label} className={cx(s.step, isDone && s.stepDone, current && s.stepCurrent)}>
            <span className={s.stepDot}>{isDone ? <Icon name="check" size={14} /> : i + 1}</span>
            <span>{text}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ── Approve or reject the quotation ─────────────────────────────────────── */

function ReviewPanel({ bill: b, onDone }: { bill: Bill; onDone: () => void }) {
  const { accountantReviewInvoice } = useAccountantWorkspace();
  const { showFlash } = useFlash();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'approved' | 'rejected' | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const gap = estimateGap(b);
  const quotation = resolvePortalDocumentUrl(b.docs.quotation);

  async function decide(decision: 'approved' | 'rejected') {
    if (decision === 'rejected' && !note.trim()) {
      setError('Tell the supplier and the clerk why, so they can send a new quotation.');
      noteRef.current?.focus();
      return;
    }
    setBusy(decision);
    try {
      await accountantReviewInvoice(b.id, decision, note.trim());
      showFlash(
        decision === 'approved' ? `${b.ref} approved. Pay it now, or later from Payments.` : `${b.ref} rejected. The supplier and the clerk have been told why.`,
        decision === 'approved' ? 'ok' : 'warn'
      );
      /* An approved bill stays open on its payment form; a rejected one has nothing left to do. */
      if (decision === 'rejected') onDone();
    } catch (err) {
      showFlash(errorText(err, 'Could not save your decision. Try again.'), 'error');
    } finally {
      setBusy(null);
    }
  }

  const rows: { label: string; value: ReactNode }[] = [
    { label: 'Quotation', value: <span className={s.strong}>{money(b.amount, b.currency)}</span> },
    ...(b.estimate
      ? [
          {
            label: 'Clerk’s estimate',
            value: (
              <span className={a.gapValue}>
                {money(b.estimate, b.currency)}
                {gap !== null && gap !== 0 ? <span className={cx(a.gapNote, gap > 10 && a.soon)}>{gap > 0 ? `${gap}% over` : `${Math.abs(gap)}% under`}</span> : null}
              </span>
            ),
          },
        ]
      : []),
    { label: 'Requested by', value: [b.clerkName, b.department].filter(Boolean).join(' · ') || 'Not recorded' },
    { label: 'Approved by', value: b.req?.reviewedByName ? `${b.req.reviewedByName}${b.req.reviewedAt ? ` · ${shortDate(b.req.reviewedAt)}` : ''}` : 'Not recorded' },
  ];

  return (
    <section className={cx(s.ordPanel, s.rvPanel)} aria-labelledby="review-title">
      <div className={s.prdPanelHead}>
        <h2 id="review-title" className={s.panelTitle}>
          Your decision
        </h2>
      </div>
      <div className={s.rvBody}>
        <dl className={s.pdList}>
          {rows.map((r) => (
            <div key={r.label} className={s.pdListRow}>
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
        </dl>
        {quotation ? (
          <DocLink title="Supplier’s quotation" sub={`${b.ref} · ${money(b.amount, b.currency)}`} href={quotation} />
        ) : (
          <Callout tone="warn" icon="alert" title="No quotation file attached">
            Ask the supplier for the file before you approve.
          </Callout>
        )}
        <Field label="Note" hint="Needed if you reject. The supplier and the clerk see it">
          <textarea
            ref={noteRef}
            className={cx(s.textarea, s.rvNote, error && s.inputInvalid)}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (error) setError('');
            }}
            disabled={!!busy}
            aria-invalid={Boolean(error)}
          />
          {error ? (
            <span className={s.fieldError} role="alert">
              {error}
            </span>
          ) : null}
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

/* ── Record a payment, or let the supplier deliver on credit ─────────────── */

type PayMode = 'pay' | 'credit';

function PayPanel({ bill: b }: { bill: Bill }) {
  const { markInvoicePaid, markInvoiceCreditPurchase, recordPartialPayment } = useAccountantWorkspace();
  const { showFlash } = useFlash();
  const canCredit = b.stage === 'topay';
  const [mode, setMode] = useState<PayMode>('pay');
  const [amount, setAmount] = useState(String(b.balance));
  const [method, setMethod] = useState<PaymentMethod>((PAYMENT_METHODS.find((m) => m.value === b.method)?.value as PaymentMethod) || 'bank_transfer');
  const [nextDue, setNextDue] = useState(b.dueAt ? b.dueAt.slice(0, 10) : '');
  const [creditBy, setCreditBy] = useState(b.dueAt ? b.dueAt.slice(0, 10) : '');
  const [proof, setProof] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<{ amount?: string; creditBy?: string; proof?: string }>({});
  const [busy, setBusy] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const creditRef = useRef<HTMLInputElement>(null);

  const value = Number(amount);
  const full = value === b.balance;
  const part = value > 0 && value < b.balance;
  const today = toInputDate(new Date());

  async function submit() {
    const next: typeof errors = {};
    if (mode === 'pay') {
      if (!amount.trim() || !Number.isFinite(value) || value <= 0) next.amount = 'Enter the amount you paid.';
      else if (value > b.balance) next.amount = `That is more than the ${money(b.balance, b.currency)} still to pay.`;
    } else if (!creditBy) {
      next.creditBy = 'Choose the date you will pay by.';
    }
    setErrors(next);
    if (next.amount) return amountRef.current?.focus();
    if (next.creditBy) return creditRef.current?.focus();

    setBusy(true);
    try {
      if (mode === 'credit') {
        await markInvoiceCreditPurchase(b.id, { paymentChannel: method, paymentDeadline: creditBy });
        showFlash(`${b.ref} is on credit. The supplier can deliver; pay by ${shortDate(creditBy)}.`, 'ok');
        return;
      }
      let proofUrl = '';
      if (proof) {
        setProgress(0);
        proofUrl = await uploadFile(proof, setProgress);
      }
      if (b.stage === 'topay' && full) {
        await markInvoicePaid(b.id, { paymentChannel: method, paymentProofUrl: proofUrl });
      } else {
        await recordPartialPayment(b.id, {
          amount: value,
          paymentChannel: method,
          paymentProofUrl: proofUrl,
          paymentDeadline: part && nextDue ? nextDue : undefined,
        });
      }
      showFlash(
        full ? `${b.ref} is paid. The supplier has been told.` : `${money(value, b.currency)} recorded. ${money(b.balance - value, b.currency)} is still to pay.`,
        'ok'
      );
    } catch (err) {
      showFlash(errorText(err, 'Could not record the payment. Try again.'), 'error');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  return (
    <section className={cx(s.ordPanel, s.rvPanel)} aria-labelledby="pay-title">
      <div className={s.prdPanelHead}>
        <h2 id="pay-title" className={s.panelTitle}>
          {b.stage === 'topay' ? 'Pay this bill' : 'Record a payment'}
        </h2>
      </div>
      <div className={s.rvBody}>
        <div className={a.payDue}>
          <span className={a.payDueLabel}>Still to pay</span>
          <span className={a.payDueValue}>{money(b.balance, b.currency)}</span>
          {b.amountPaid > 0 ? <span className={a.payDueSub}>{money(b.amountPaid, b.currency)} of {money(b.amount, b.currency)} paid</span> : null}
        </div>

        {canCredit ? (
          <fieldset className={s.rvBlock}>
            <legend className={s.rvLabel}>How is it paid?</legend>
            <div className={s.rvChoices}>
              <label className={cx(s.rvChoice, mode === 'pay' && s.rvChoiceOn)}>
                <input type="radio" name={`mode-${b.id}`} checked={mode === 'pay'} onChange={() => setMode('pay')} disabled={busy} />
                <span className={s.rvChoiceIcon}>
                  <Icon name="wallet" size={18} />
                </span>
                <span className={s.rvChoiceText}>
                  <span className={s.rvChoiceTitle}>Pay now</span>
                  <span className={s.rvChoiceSub}>In full or in part</span>
                </span>
              </label>
              <label className={cx(s.rvChoice, mode === 'credit' && s.rvChoiceOn)}>
                <input type="radio" name={`mode-${b.id}`} checked={mode === 'credit'} onChange={() => setMode('credit')} disabled={busy} />
                <span className={s.rvChoiceIcon}>
                  <Icon name="calendar" size={18} />
                </span>
                <span className={s.rvChoiceText}>
                  <span className={s.rvChoiceTitle}>On credit</span>
                  <span className={s.rvChoiceSub}>Deliver now, pay later</span>
                </span>
              </label>
            </div>
          </fieldset>
        ) : null}

        {mode === 'pay' ? (
          <>
            <Field label="Amount paid" htmlFor={`amt-${b.id}`} hint={part ? `${money(b.balance - value, b.currency)} will still be due` : undefined}>
              <div className={s.inputAffix}>
                <span className={s.affix}>{b.currency}</span>
                <input
                  id={`amt-${b.id}`}
                  ref={amountRef}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={b.balance}
                  step="any"
                  className={cx(s.input, errors.amount && s.inputInvalid)}
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    if (errors.amount) setErrors((x) => ({ ...x, amount: undefined }));
                  }}
                  disabled={busy}
                  aria-invalid={Boolean(errors.amount)}
                />
              </div>
              {!full ? (
                <button type="button" className={cx(s.rvLink, a.fullLink)} onClick={() => setAmount(String(b.balance))} disabled={busy}>
                  Pay the full {money(b.balance, b.currency)}
                </button>
              ) : null}
              {errors.amount ? (
                <span className={s.fieldError} role="alert">
                  {errors.amount}
                </span>
              ) : null}
            </Field>
            <Field label="Paid by" htmlFor={`method-${b.id}`}>
              <Select<PaymentMethod>
                id={`method-${b.id}`}
                label="Paid by"
                value={method}
                onChange={setMethod}
                options={PAYMENT_METHODS.map((m) => ({ value: m.value, label: m.label }))}
                disabled={busy}
              />
            </Field>
            {part ? (
              <Field label="Next payment due" optional htmlFor={`next-${b.id}`} hint="You and the supplier get a reminder 7 days and 1 day before">
                <input id={`next-${b.id}`} type="date" className={s.input} min={today} value={nextDue} onChange={(e) => setNextDue(e.target.value)} disabled={busy} />
              </Field>
            ) : null}
            <Field label="Proof of payment" optional hint={proof ? undefined : 'Bank slip or transfer confirmation. The supplier sees it'}>
              {proof ? (
                <div className={s.docChip}>
                  <span className={s.docIcon}>
                    <Icon name="file" />
                  </span>
                  <div className={a.fileText}>
                    <div className={s.strong}>{proof.name}</div>
                    <div className={cx(s.small, s.muted)}>{Math.max(1, Math.round(proof.size / 1024)).toLocaleString()} KB</div>
                  </div>
                  <button type="button" className={s.btnSm} onClick={() => setProof(null)} disabled={busy}>
                    Remove
                  </button>
                </div>
              ) : (
                <PdfDropzone
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  title="Drop the file here or click to browse"
                  hint="PDF, JPG or PNG · up to 10 MB"
                  disabled={busy}
                  onFile={(f) => {
                    const err = proofError(f);
                    setErrors((x) => ({ ...x, proof: err || undefined }));
                    if (!err) setProof(f);
                  }}
                />
              )}
              {progress !== null ? <UploadProgress percent={progress} /> : null}
              {errors.proof ? (
                <span className={s.fieldError} role="alert">
                  {errors.proof}
                </span>
              ) : null}
            </Field>
          </>
        ) : (
          <>
            <Field label="Pay by" htmlFor={`credit-${b.id}`} hint="You and the supplier get a reminder 7 days and 1 day before">
              <input
                id={`credit-${b.id}`}
                ref={creditRef}
                type="date"
                className={cx(s.input, errors.creditBy && s.inputInvalid)}
                min={today}
                value={creditBy}
                onChange={(e) => {
                  setCreditBy(e.target.value);
                  if (errors.creditBy) setErrors((x) => ({ ...x, creditBy: undefined }));
                }}
                disabled={busy}
                aria-invalid={Boolean(errors.creditBy)}
              />
              {errors.creditBy ? (
                <span className={s.fieldError} role="alert">
                  {errors.creditBy}
                </span>
              ) : null}
            </Field>
            <Select<PaymentMethod>
              label="Will pay by"
              value={method}
              onChange={setMethod}
              options={PAYMENT_METHODS.map((m) => ({ value: m.value, label: m.label }))}
              disabled={busy}
            />
          </>
        )}
      </div>
      <div className={s.rvFoot}>
        <button type="button" className={s.btnPrimary} onClick={submit} disabled={busy}>
          <Icon name="check" size={16} />
          {busy
            ? progress !== null && progress < 100
              ? 'Uploading…'
              : 'Saving…'
            : mode === 'credit'
              ? 'Put on credit'
              : full
                ? 'Record full payment'
                : 'Record part payment'}
        </button>
      </div>
    </section>
  );
}

/* ── What has been paid so far ───────────────────────────────────────────── */

function PaymentSummary({ bill: b, payments }: { bill: Bill; payments: PaymentEntry[] }) {
  const parts = b.installments.filter((i) => i.paid && Number(i.amount) > 0);
  const withoutProof = payments.filter((p) => !p.proof).length;
  const pct = b.amount > 0 ? Math.min(100, Math.round((b.amountPaid / b.amount) * 100)) : 0;
  const rows: { label: string; value: ReactNode }[] = [
    ...(b.balance ? [{ label: 'Still to pay', value: <span className={s.strong}>{money(b.balance, b.currency)}</span> }] : []),
    ...(b.dueAt ? [{ label: 'Pay by', value: `${shortDate(b.dueAt)} · ${dueText(b)}` }] : []),
    ...(b.paidAt && b.stage === 'paid' ? [{ label: 'Paid on', value: shortDate(b.paidAt) }] : []),
    ...(b.method ? [{ label: b.stage === 'credit' && !b.amountPaid ? 'Will pay by' : 'Paid by', value: methodLabel(b.method) || b.method }] : []),
  ];
  return (
    <section className={s.ordPanel}>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>Payment</h2>
      </div>
      <div className={a.payGauge}>
        <Ring parts={[b.amountPaid]} total={b.amount} size="sm" done={pct >= 100} label={`${pct}% of the bill paid`}>
          <span className={rc.ringValue}>{pct}%</span>
        </Ring>
        <div className={a.payGaugeText}>
          <span className={a.payGaugeValue}>{money(b.amountPaid, b.currency)}</span>
          <span className={a.payGaugeSub}>paid of {money(b.amount, b.currency)}</span>
        </div>
      </div>
      <dl className={s.pdList}>
        {rows.map((r) => (
          <div key={r.label} className={s.pdListRow}>
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      {parts.length ? (
        <div className={a.history}>
          <h3 className={a.historyTitle}>
            {plural(payments.length, 'payment')}
            {payments.length > 1 && withoutProof ? <span className={a.historyMissing}> · {withoutProof} without proof</span> : null}
          </h3>
          <ul className={a.historyList}>
            {payments.map((p, i) => {
              const href = resolvePortalDocumentUrl(p.proof);
              return (
                <li key={p.id} className={a.historyRow}>
                  <span className={a.historyWhen}>{p.at ? dateTime(p.at) : `Payment ${i + 1}`}</span>
                  <span className={a.historyAmt}>{money(p.amount, b.currency)}</span>
                  {href ? (
                    <a className={s.rvLink} href={href} target="_blank" rel="noreferrer">
                      Proof
                    </a>
                  ) : payments.length > 1 ? (
                    <AddProofButton bill={b} payment={p} />
                  ) : (
                    <span className={a.historyNone}>No proof</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/* ── Proof of payment after the fact ─────────────────────────────────────── */

/** Uploads a file and attaches it to one payment: the part payment when it has an id, else the bill. */
function useAttachProof(b: Bill, payment: PaymentEntry) {
  const { attachPaymentProof } = useAccountantWorkspace();
  const { showFlash } = useFlash();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');

  async function attach(file: File) {
    const err = proofError(file);
    setError(err);
    if (err) {
      showFlash(err, 'error');
      return;
    }
    try {
      setProgress(0);
      const url = await uploadFile(file, setProgress);
      await attachPaymentProof(b.id, url, payment.installmentId);
      showFlash(`Proof attached to the ${money(payment.amount, b.currency)} payment. The supplier can see it.`, 'ok');
    } catch (e) {
      showFlash(errorText(e, 'Could not attach the file. Try again.'), 'error');
    } finally {
      setProgress(null);
    }
  }

  return { attach, progress, error };
}

function AddProofButton({ bill: b, payment }: { bill: Bill; payment: PaymentEntry }) {
  const input = useRef<HTMLInputElement>(null);
  const { attach, progress } = useAttachProof(b, payment);
  return (
    <>
      <button
        type="button"
        className={cx(s.btnSm, a.historyAdd)}
        onClick={() => input.current?.click()}
        disabled={progress !== null}
        aria-label={`Add proof for the ${money(payment.amount, b.currency)} payment`}
      >
        {progress !== null ? `${Math.round(progress)}%` : 'Add proof'}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void attach(f);
        }}
      />
    </>
  );
}

function ProofPanel({ bill: b, payment }: { bill: Bill; payment: PaymentEntry }) {
  const { attach: onFile, progress, error } = useAttachProof(b, payment);

  return (
    <section className={s.ordPanel}>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>Proof of payment</h2>
        <span className={s.ordPanelMeta}>Missing</span>
      </div>
      <div className={s.cardBody}>
        <PdfDropzone
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          title="Add the bank slip or transfer confirmation"
          hint="PDF, JPG or PNG · up to 10 MB"
          disabled={progress !== null}
          onFile={onFile}
        />
        {progress !== null ? <UploadProgress percent={progress} /> : null}
        {error ? (
          <span className={s.fieldError} role="alert">
            {error}
          </span>
        ) : null}
      </div>
    </section>
  );
}

/* ── Every file on the bill ──────────────────────────────────────────────── */

function DocumentsCard({ bill: b, payments }: { bill: Bill; payments: PaymentEntry[] }) {
  const seen = new Set<string>();
  const proofs = payments.flatMap((p) => {
    const href = resolvePortalDocumentUrl(p.proof);
    if (!href || seen.has(href)) return [];
    seen.add(href);
    return [{ title: 'Proof of payment', sub: `${money(p.amount, b.currency)} · Paid ${shortDate(p.at)}`, href }];
  });
  const docs = [
    { title: 'Quotation', sub: `${b.ref} · ${money(b.amount, b.currency)}`, href: resolvePortalDocumentUrl(b.docs.quotation) },
    { title: 'Final tax invoice', sub: b.invoice.invoiceNumber || 'From the supplier', href: resolvePortalDocumentUrl(b.docs.finalInvoice) },
    { title: 'Delivery note', sub: 'Goods received', href: resolvePortalDocumentUrl(b.docs.deliveryNote) },
    ...proofs,
    { title: 'Supplier receipt', sub: b.invoice.receiptSentAt ? `Sent ${shortDate(b.invoice.receiptSentAt)}` : 'From the supplier', href: resolvePortalDocumentUrl(b.docs.receipt) },
  ];
  const present = docs.filter((d) => d.href);
  /* What is still expected once the bill is approved: the tax invoice and the delivery note. */
  const missing = b.stage === 'review' || b.stage === 'rejected' || b.stage === 'outside' ? [] : docs.slice(1, 3).filter((d) => !d.href);
  if (!present.length && !missing.length) return null;
  return (
    <section className={s.ordPanel}>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>Documents</h2>
        <span className={s.ordPanelMeta}>{plural(present.length, 'file')}</span>
      </div>
      <div className={cx(s.cardBody, s.docList)}>
        {present.map((d) => (
          <DocLink key={d.href} title={d.title} sub={d.sub} href={d.href} />
        ))}
        {missing.map((d) => (
          <div key={d.title} className={cx(s.docChip, a.docMissing)}>
            <span className={s.docIcon}>
              <Icon name="clock" />
            </span>
            <div className={a.fileText}>
              <div className={s.strong}>{d.title}</div>
              <div className={cx(s.small, s.muted)}>Not received yet</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
