/*
 * One of the clerk's purchase requests in a window: the request letter on the left,
 * and on the right the next thing to do on it, where it stands and its documents.
 */
import { useState, type ReactNode } from 'react';
import { useFlash } from '../../../context/FlashContext.tsx';
import { apiUploadMedia } from '../../../api/client.ts';
import { RequisitionLetter, downloadRequisitionPdf } from '../../../components/RequisitionPdfModal.tsx';
import { ActionButton, Avatar, Callout, DocLink, Field, Icon, Modal, PdfDropzone, Pill, RowActions, Segmented, Switch, cx, styles as s } from '../workspace/ui.tsx';
import { buildQuotationPdf, quoteTotals, type QuoteLine } from '../supplier/supplierPdf.ts';
import { DetailHeader, DetailPage } from '../supervisor/detailParts.tsx';
import {
  PRIORITY_META,
  PURCHASE_STEPS,
  REQUEST_STAGE_META,
  TODO_LABEL,
  dateTime,
  money,
  plural,
  relativeTime,
  shortDate,
  stepIndex,
  type ClerkRequest,
} from './clerkModel.ts';
import { RequestFormModal } from './RequestForm.tsx';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

/** Open a request in a window from any clerk page without leaving it. */
export function useRequestWindow() {
  const { requests } = useClerkWorkspace();
  const [openId, setOpenId] = useState<string | null>(null);
  const request = openId ? requests.find((r) => r.id === openId) : undefined;
  return {
    openRequest: (r: ClerkRequest | string) => setOpenId(typeof r === 'string' ? r : r.id),
    requestWindow: request ? <ClerkRequestDetail key={request.id} request={request} onBack={() => setOpenId(null)} /> : null,
  };
}

export function ClerkRequestDetail({ request: r, onBack }: { request: ClerkRequest; onBack: () => void }) {
  const { state } = useClerkWorkspace();
  const [editing, setEditing] = useState(false);
  const stage = REQUEST_STAGE_META[r.stage];
  const pr = PRIORITY_META[r.priority] || PRIORITY_META.normal;
  const urgent = r.priority === 'critical' || r.priority === 'high';

  return (
    <DetailPage backLabel={`Request ${r.ref}`} onBack={onBack} scrollKey={r.id}>
      <DetailHeader
        avatar={false}
        name={r.title}
        title={r.title}
        meta={[<span key="r" className={s.ref}>{r.ref}</span>, r.department, r.stage === 'draft' ? 'Not sent' : `Sent ${shortDate(r.requestedAt)}`]}
        pills={
          <>
            <Pill tone={stage.tone}>{stage.label}</Pill>
            {urgent ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}
          </>
        }
        actions={
          <button type="button" className={s.btn} onClick={() => downloadRequisitionPdf(r.req)}>
            <Icon name="download" size={16} /> Download letter
          </button>
        }
      />

      {r.stage !== 'draft' ? <Stepper request={r} /> : null}

      <div className={s.rvGrid}>
        <div className={s.rvLetter} aria-label="Request letter">
          <RequisitionLetter req={r.req} users={state.users} company={state.company} />
        </div>
        <div className={s.rvSide}>
          <NextStep request={r} onEdit={() => setEditing(true)} onDeleted={onBack} />
          {r.stage !== 'draft' && r.stage !== 'review' ? <FollowUp request={r} /> : null}
          <DocumentsCard request={r} />
        </div>
      </div>
      {editing ? <RequestFormModal request={r} onClose={() => setEditing(false)} /> : null}
    </DetailPage>
  );
}

function Stepper({ request: r }: { request: ClerkRequest }) {
  const idx = r.stage === 'draft' ? 0 : stepIndex({ stage: r.stage } as Parameters<typeof stepIndex>[0]);
  const stopped = r.stage === 'rejected' || r.stage === 'cancelled';
  return (
    <div className={cx(s.card, s.stepper)} aria-label="Request progress">
      {PURCHASE_STEPS.map((label, i) => {
        const done = i < idx || (r.stage === 'done' && i === idx) || (stopped && i === 0);
        const current = i === idx && !done && !stopped;
        const failed = stopped && i === 1;
        return (
          <div key={label} className={cx(s.step, done && s.stepDone, current && s.stepCurrent, failed && s.stepCancelled)}>
            <span className={s.stepDot}>{done ? <Icon name="check" size={14} /> : failed ? <Icon name="x" size={14} /> : i + 1}</span>
            <span>{failed ? (r.stage === 'rejected' ? 'Rejected' : 'Cancelled') : label}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ── What the clerk does next ────────────────────────────────────────────── */

function NextStep({ request: r, onEdit, onDeleted }: { request: ClerkRequest; onEdit: () => void; onDeleted: () => void }) {
  const { submitAutoDraft, cancelAutoDraft, clerkProformaReview } = useClerkWorkspace();
  const { showFlash } = useFlash();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [upload, setUpload] = useState<'proforma' | 'final' | 'delivery' | null>(null);
  const changeable = r.stage === 'draft' || r.stage === 'review' || r.stage === 'rejected';
  const stage = REQUEST_STAGE_META[r.stage];

  async function run(key: string, work: () => Promise<void>, ok: string, tone: 'ok' | 'warn' = 'ok') {
    setBusy(key);
    try {
      await work();
      showFlash(ok, tone);
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Something went wrong. Try again.', 'error');
    } finally {
      setBusy(null);
    }
  }

  let body: ReactNode = <p className={s.muted}>{stage.hint}</p>;
  let foot: ReactNode = null;

  if (r.todo === 'send') {
    body = <p className={s.muted}>This request has not been sent. Check the items, then send it to your supervisor.</p>;
    foot = (
      <>
        <button type="button" className={s.btn} onClick={onEdit} disabled={!!busy}>
          <Icon name="edit" size={16} /> Edit
        </button>
        <button type="button" className={s.btnPrimary} onClick={() => run('send', () => submitAutoDraft(r.id), `${r.ref} sent to your supervisor.`)} disabled={!!busy}>
          {busy === 'send' ? 'Sending…' : 'Send to supervisor'}
        </button>
      </>
    );
  } else if (r.todo === 'fix') {
    body = (
      <Callout tone="bad" icon="ban" title="Your supervisor rejected it">
        {String(r.req.supervisorNote || '').trim() || 'No reason was given.'}
      </Callout>
    );
    foot = (
      <button type="button" className={s.btnPrimary} onClick={onEdit} disabled={!!busy}>
        <Icon name="edit" size={16} /> Fix and send again
      </button>
    );
  } else if (r.stage === 'review') {
    body = <p className={s.muted}>Your supervisor has not decided yet. You can still change it or take it back.</p>;
    foot = (
      <button type="button" className={s.btn} onClick={onEdit} disabled={!!busy}>
        <Icon name="edit" size={16} /> Change request
      </button>
    );
  } else if (r.todo === 'checkQuote') {
    body = (
      <>
        <p className={s.muted}>The supplier sent a quotation. Check the items and prices, then accept it or send it back.</p>
        {r.proformaUrl ? <DocLink title="Quotation" sub={r.invoice?.reference || 'From the supplier'} href={r.proformaUrl} /> : null}
      </>
    );
    foot = (
      <>
        <button
          type="button"
          className={s.btnDanger}
          onClick={() => run('decline', () => clerkProformaReview(r.id, 'rejected', 'Clerk declined proforma'), 'Quotation sent back to the supplier.', 'warn')}
          disabled={!!busy}
        >
          <Icon name="x" size={16} /> {busy === 'decline' ? 'Sending back…' : 'Decline'}
        </button>
        <button type="button" className={s.btnPrimary} onClick={() => run('accept', () => clerkProformaReview(r.id, 'accepted', 'Clerk accepted proforma'), 'Quotation accepted.')} disabled={!!busy}>
          <Icon name="check" size={16} /> {busy === 'accept' ? 'Accepting…' : 'Accept'}
        </button>
      </>
    );
  } else if (r.todo === 'uploadQuote') {
    body = <p className={s.muted}>Approved to buy outside e-Cunga. Enter the supplier’s prices or upload their quotation, so finance can check it.</p>;
    foot = (
      <button type="button" className={s.btnPrimary} onClick={() => setUpload('proforma')}>
        <Icon name="plus" size={16} /> Add the quotation
      </button>
    );
  } else if (r.todo === 'uploadInvoice') {
    body = <p className={s.muted}>The quotation is in. Upload the supplier’s final invoice next.</p>;
    foot = (
      <button type="button" className={s.btnPrimary} onClick={() => setUpload('final')}>
        <Icon name="upload" size={16} /> Upload invoice
      </button>
    );
  } else if (r.todo === 'uploadDelivery') {
    body = <p className={s.muted}>When the goods arrive, upload the signed delivery note to close the request.</p>;
    foot = (
      <button type="button" className={s.btnPrimary} onClick={() => setUpload('delivery')}>
        <Icon name="upload" size={16} /> Upload delivery note
      </button>
    );
  }

  return (
    <section className={cx(s.ordPanel, s.rvPanel)} aria-labelledby="next-title">
      <div className={s.prdPanelHead}>
        <h2 id="next-title" className={s.panelTitle}>
          {r.todo ? TODO_LABEL[r.todo] : stage.label}
        </h2>
      </div>
      <div className={s.rvBody}>{body}</div>
      {foot || changeable ? (
        <div className={s.rvFoot}>
          {changeable ? (
            <button type="button" className={cx(s.btnGhost, s.rqFootStart)} onClick={() => setConfirmDelete(true)} disabled={!!busy}>
              <Icon name="trash" size={16} /> Delete
            </button>
          ) : null}
          {foot}
        </div>
      ) : null}
      {confirmDelete ? (
        <Modal
          open
          onClose={() => setConfirmDelete(false)}
          title={`Delete ${r.ref}?`}
          width={460}
          footer={
            <>
              <button type="button" className={s.btn} onClick={() => setConfirmDelete(false)} disabled={busy === 'delete'}>
                Keep it
              </button>
              <button
                type="button"
                className={s.btnDanger}
                disabled={busy === 'delete'}
                onClick={async () => {
                  setBusy('delete');
                  try {
                    await cancelAutoDraft(r.id);
                    showFlash(`${r.ref} deleted.`, 'ok');
                    setConfirmDelete(false);
                    onDeleted();
                  } catch (err) {
                    showFlash((err instanceof Error && err.message) || 'Could not delete the request.', 'error');
                    setBusy(null);
                  }
                }}
              >
                {busy === 'delete' ? 'Deleting…' : 'Delete request'}
              </button>
            </>
          }
        >
          <p className={s.muted}>{plural(r.itemCount, 'item')} will be taken off the request. This cannot be undone.</p>
        </Modal>
      ) : null}
      {upload === 'delivery' ? <DeliveryNoteModal request={r} onClose={() => setUpload(null)} /> : null}
      {upload === 'proforma' || upload === 'final' ? <OutsideDocModal request={r} kind={upload} onClose={() => setUpload(null)} /> : null}
    </section>
  );
}

function checkPdf(file: File) {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

async function uploadPdf(file: File) {
  const resp = await apiUploadMedia(file);
  const url = resp?.secure_url || resp?.url;
  if (!url) throw new Error('The upload did not return a file link.');
  return url as string;
}

function DeliveryNoteModal({ request: r, onClose }: { request: ClerkRequest; onClose: () => void }) {
  const { state, attachDeliveryNote } = useClerkWorkspace();
  const { showFlash } = useFlash();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const invoice = r.deliveryNoteInvoice || (state.invoices || []).find((i) => i.requisitionId === r.id && String(i.finalInvoiceUrl || '').trim()) || null;

  async function save() {
    if (!file) return setError('Choose the delivery note PDF');
    if (!invoice) return setError('The delivery note can be added once finance has paid this request');
    setBusy(true);
    try {
      await attachDeliveryNote(invoice.id, await uploadPdf(file));
      showFlash('Delivery note uploaded.', 'ok');
      onClose();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not upload the delivery note.', 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Upload delivery note"
      subtitle={`${r.ref} · ${r.title}`}
      width={520}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={save} disabled={busy}>
            {busy ? 'Uploading…' : 'Upload'}
          </button>
        </>
      }
    >
      <div className={s.prdForm}>
        <PdfDropzone
          disabled={busy}
          title={file ? file.name : 'Drop the signed delivery note here or click to browse'}
          onFile={(f) => {
            if (!checkPdf(f)) return setError('Choose a PDF file');
            setFile(f);
            setError('');
          }}
        />
        {error ? <span className={s.fieldError} role="alert">{error}</span> : null}
      </div>
    </Modal>
  );
}

type QuoteMode = 'enter' | 'upload';

/**
 * A quotation or final invoice from a supplier outside e-Cunga. A quotation can be typed in,
 * line by line like a supplier does in the portal (the window turns it into a PDF), or uploaded
 * as the supplier's own PDF. A final invoice is always the supplier's document.
 */
function OutsideDocModal({ request: r, kind, onClose }: { request: ClerkRequest; kind: 'proforma' | 'final'; onClose: () => void }) {
  const { currency, companyName, user, clerkUploadExternalProforma } = useClerkWorkspace();
  const { showFlash } = useFlash();
  const canEnter = kind === 'proforma';
  const [mode, setMode] = useState<QuoteMode>(canEnter ? 'enter' : 'upload');
  const [supplierName, setSupplierName] = useState(r.supplierName || '');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [reference, setReference] = useState(() => `EXT-${Date.now()}`);
  const [amount, setAmount] = useState(kind === 'final' && r.amount ? String(r.amount) : '');
  const [notes, setNotes] = useState('');
  const [vat, setVat] = useState(true);
  const [lines, setLines] = useState<QuoteLine[]>(() =>
    (r.req.lines || []).map((l) => ({
      description: String(l.description || 'Item'),
      unit: String(l.unit || 'units'),
      requested: Number(l.quantity) || 0,
      supply: Number(l.quantity) || 0,
      unitPrice: 0,
    }))
  );
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<{ amount?: string; file?: string; supplier?: string; lines?: string }>({});
  const [busy, setBusy] = useState(false);
  const noun = kind === 'final' ? 'invoice' : 'quotation';
  const entering = canEnter && mode === 'enter';
  const totals = quoteTotals(lines, vat);

  function setLine(i: number, patch: Partial<QuoteLine>) {
    setLines((cur) => cur.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
    setErrors((x) => ({ ...x, lines: undefined }));
  }

  async function save() {
    const next: typeof errors = {};
    if (entering) {
      if (!supplierName.trim()) next.supplier = 'Enter the supplier name';
      const missing = lines.find((l) => l.supply > 0 && !(l.unitPrice > 0));
      if (!lines.some((l) => l.supply > 0)) next.lines = 'Enter a quantity for at least one item';
      else if (missing) next.lines = `Enter a unit price for ${missing.description}`;
    } else {
      if (!(Number(amount) > 0)) next.amount = 'Enter the total amount';
      if (!file) next.file = `Choose the ${noun} PDF`;
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const doc = entering
        ? await buildQuotationPdf(
            {
              facility: companyName || 'Health facility',
              ref: r.ref,
              department: r.req.requestingDepartment || '',
              location: r.req.location || '',
              requester: r.req.clerkName || user?.fullName || '',
            },
            lines,
            { reference: reference.trim(), currency, vat, validityDays: 0, leadTime: '', paymentTerms: '', notes: [notes.trim(), `Entered by ${user?.fullName || 'the clerk'} from the supplier's quotation`].filter(Boolean).join('. ') },
            { companyName: supplierName.trim(), phone: supplierPhone.trim() || undefined }
          )
        : file;
      if (!doc) throw new Error(`Choose the ${noun} PDF.`);
      const attachmentUrl = await uploadPdf(doc);
      await clerkUploadExternalProforma(r.id, {
        reference: reference.trim(),
        amount: entering ? totals.total : Number(amount),
        currency,
        notes: notes.trim(),
        attachmentUrl,
        type: kind,
        ...(supplierName.trim() ? { supplierName: supplierName.trim() } : {}),
        ...(entering ? { lines: lines.map((l) => ({ suppliedQuantity: Math.max(0, Number(l.supply) || 0) })) } : {}),
      });
      showFlash(kind === 'final' ? 'Invoice uploaded.' : 'Quotation saved. Finance checks it next.', 'ok');
      onClose();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || `Could not save the ${noun}.`, 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={kind === 'final' ? 'Upload final invoice' : 'Add the quotation'}
      subtitle={`${r.ref} · from a supplier outside e-Cunga`}
      width={entering ? 760 : 560}
      footer={
        <>
          {entering ? (
            <span className={s.extTotal}>
              Total <strong>{money(totals.total, currency)}</strong>
            </span>
          ) : null}
          <button type="button" className={s.btn} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.btnPrimary} onClick={save} disabled={busy}>
            {busy ? 'Saving…' : entering ? 'Save quotation' : 'Upload'}
          </button>
        </>
      }
    >
      <div className={s.prdForm}>
        {canEnter ? (
          <Segmented
            label="How to add the quotation"
            value={mode}
            onChange={setMode}
            items={[
              { key: 'enter', label: 'Enter prices' },
              { key: 'upload', label: 'Upload PDF' },
            ]}
          />
        ) : null}

        <div className={s.formGrid}>
          <Field label="Supplier" optional={!entering} htmlFor="ext-supplier">
            <input
              id="ext-supplier"
              className={cx(s.input, errors.supplier && s.inputInvalid)}
              value={supplierName}
              onChange={(e) => {
                setSupplierName(e.target.value);
                setErrors((x) => ({ ...x, supplier: undefined }));
              }}
              placeholder="e.g. Kigali Medical Supplies"
            />
            {errors.supplier ? <span className={s.fieldError} role="alert">{errors.supplier}</span> : null}
          </Field>
          {entering ? (
            <Field label="Supplier phone" optional>
              <input className={s.input} value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} inputMode="tel" />
            </Field>
          ) : (
            <Field label="Reference">
              <input className={s.input} value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
          )}
        </div>

        {entering ? (
          <>
            <div className={cx(s.tableWrap, s.quoteTableWrap)}>
              <table className={cx(s.table, s.quoteTable)}>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className={s.alignRight}>Requested</th>
                    <th className={s.alignRight}>Supplied</th>
                    <th className={s.alignRight}>Unit price</th>
                    <th className={s.alignRight}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => (
                    <tr key={`${l.description}-${i}`}>
                      <td className={s.cellTitle}>{l.description}</td>
                      <td className={cx(s.alignRight, s.num, s.muted)}>
                        {l.requested.toLocaleString()} {l.unit}
                      </td>
                      <td className={s.alignRight}>
                        <input
                          className={cx(s.input, s.quoteInput, l.supply < l.requested && s.quoteInputShort)}
                          type="number"
                          min={0}
                          inputMode="numeric"
                          value={Number.isFinite(l.supply) ? l.supply : 0}
                          onChange={(e) => setLine(i, { supply: Math.max(0, Number(e.target.value) || 0) })}
                          aria-label={`Quantity supplied of ${l.description}`}
                        />
                      </td>
                      <td className={s.alignRight}>
                        <input
                          className={cx(s.input, s.quoteInput)}
                          type="number"
                          min={0}
                          inputMode="decimal"
                          placeholder="0"
                          value={l.unitPrice || ''}
                          onChange={(e) => setLine(i, { unitPrice: Math.max(0, Number(e.target.value) || 0) })}
                          aria-label={`Unit price of ${l.description} (${currency})`}
                        />
                      </td>
                      <td className={cx(s.alignRight, s.num, s.strong)}>{money(l.supply * l.unitPrice, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {errors.lines ? <span className={s.fieldError} role="alert">{errors.lines}</span> : null}
            <div className={s.extSums}>
              <Switch checked={vat} onChange={setVat} label="Add VAT (18%)" />
              <span className={s.extSumRow}>
                <span className={s.muted}>Subtotal</span>
                <span className={s.num}>{money(totals.subtotal, currency)}</span>
              </span>
              {vat ? (
                <span className={s.extSumRow}>
                  <span className={s.muted}>VAT</span>
                  <span className={s.num}>{money(totals.tax, currency)}</span>
                </span>
              ) : null}
            </div>
            <div className={s.formGrid}>
              <Field label="Supplier's reference">
                <input className={s.input} value={reference} onChange={(e) => setReference(e.target.value)} />
              </Field>
              <Field label="Note" optional>
                <input className={s.input} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Delivery in 3 days" />
              </Field>
            </div>
          </>
        ) : (
          <>
            <Field label="Total amount" htmlFor="ext-amount">
              <div className={s.inputAffix}>
                <input
                  id="ext-amount"
                  className={cx(s.input, errors.amount && s.inputInvalid)}
                  type="number"
                  min={0}
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setErrors((x) => ({ ...x, amount: undefined }));
                  }}
                />
                <span className={s.affix}>{currency}</span>
              </div>
              {errors.amount ? <span className={s.fieldError} role="alert">{errors.amount}</span> : null}
            </Field>
            <Field label="Note" optional>
              <input className={s.input} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <PdfDropzone
              disabled={busy}
              title={file ? file.name : `Drop the ${noun} here or click to browse`}
              onFile={(f) => {
                if (!checkPdf(f)) return setErrors((x) => ({ ...x, file: 'Choose a PDF file' }));
                setFile(f);
                setErrors((x) => ({ ...x, file: undefined }));
              }}
            />
            {errors.file ? <span className={s.fieldError} role="alert">{errors.file}</span> : null}
          </>
        )}
      </div>
    </Modal>
  );
}

/* ── Where it stands ─────────────────────────────────────────────────────── */

function FollowUp({ request: r }: { request: ClerkRequest }) {
  const rows: { label: string; value: ReactNode }[] = [
    { label: 'Supplier', value: r.supplierName || (r.external ? 'Outside e-Cunga' : 'Not chosen yet') },
    { label: 'Value', value: r.amount ? money(r.amount, r.currency) : 'Not quoted yet' },
    { label: 'Decided by', value: r.req.reviewedByName || 'Not recorded' },
    { label: 'Decided', value: r.req.reviewedAt ? dateTime(r.req.reviewedAt) : 'Not recorded' },
    ...(r.req.supervisorNote && r.stage !== 'rejected' ? [{ label: 'Supervisor’s note', value: r.req.supervisorNote }] : []),
  ];
  return (
    <section className={s.ordPanel}>
      <div className={s.prdPanelHead}>
        <h2 className={s.panelTitle}>Purchase</h2>
      </div>
      <dl className={s.pdList}>
        {rows.map((row) => (
          <div key={row.label} className={s.pdListRow}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function DocumentsCard({ request: r }: { request: ClerkRequest }) {
  const docs = [
    { title: 'Quotation', sub: r.invoice?.reference || 'From the supplier', href: r.proformaUrl },
    { title: 'Final invoice', sub: r.invoice?.invoiceNumber || 'From the supplier', href: r.finalInvoiceUrl },
    { title: 'Delivery note', sub: 'Goods received', href: r.deliveryNoteUrl },
  ].filter((d) => d.href && !(r.todo === 'checkQuote' && d.title === 'Quotation'));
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

/* ── A request in a list ─────────────────────────────────────────────────── */

export function RequestListHead() {
  return (
    <div className={cx(s.ordRow, s.ordRowStatic, s.ordHead)} aria-hidden="true">
      <span />
      <span>Request</span>
      <span className={s.ordItems}>Items</span>
      <span className={s.ordHeadRight}>Status</span>
      <span className={s.ordHeadRight}>Sent</span>
      <span className={s.ordHeadRight}>Actions</span>
    </div>
  );
}

export function RequestRow({ request: r, compact = false, onOpen }: { request: ClerkRequest; compact?: boolean; onOpen: () => void }) {
  const stage = REQUEST_STAGE_META[r.stage];
  const pr = PRIORITY_META[r.priority] || PRIORITY_META.normal;
  const urgent = r.priority === 'critical' || r.priority === 'high';
  if (compact) {
    return (
      <div className={cx(s.ordRow, s.ordRowStatic, s.clkReqCompact)}>
        <button type="button" className={s.ordMain} onClick={onOpen}>
          <span className={s.ordFacility}>{r.title}</span>
          <span className={s.ordMeta}>
            <span className={s.ref}>{r.ref}</span>
          </span>
        </button>
        <span className={s.ordWhen} title={r.stage === 'draft' ? undefined : dateTime(r.requestedAt)}>
          {r.stage === 'draft' ? 'Not sent' : relativeTime(r.requestedAt)}
        </span>
        <span className={s.ordTags}>
          {urgent && r.stage !== 'done' ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}
          {r.todo ? <Pill tone="brand">{TODO_LABEL[r.todo]}</Pill> : <Pill tone={stage.tone}>{stage.short}</Pill>}
        </span>
      </div>
    );
  }
  return (
    <div className={cx(s.ordRow, s.ordRowStatic)}>
      <span className={s.ordAvatarWrap}>
        <Avatar name={r.supplierName || r.title} className={s.ordAvatar} />
      </span>
      <button type="button" className={s.ordMain} onClick={onOpen}>
        <span className={s.ordFacility}>{r.title}</span>
        <span className={s.ordMeta}>
          <span className={s.ref}>{r.ref}</span>
          {r.supplierName ? ` · ${r.supplierName}` : r.external ? ' · Outside e-Cunga' : ''}
          {r.amount ? ` · ${money(r.amount, r.currency)}` : ''}
        </span>
      </button>
      <span className={s.ordItems} title={r.itemSummary}>
        {plural(r.itemCount, 'item')} · {r.itemSummary}
      </span>
      <span className={s.ordTags}>
        {urgent && r.stage !== 'done' ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}
        {r.todo ? <Pill tone="brand">{TODO_LABEL[r.todo]}</Pill> : <Pill tone={stage.tone}>{stage.short}</Pill>}
      </span>
      <span className={s.ordWhen} title={r.stage === 'draft' ? undefined : dateTime(r.requestedAt)}>
        {r.stage === 'draft' ? 'Not sent' : relativeTime(r.requestedAt)}
      </span>
      <RowActions>
        <ActionButton icon={r.todo ? 'edit' : 'eye'} label={r.todo ? 'Open' : 'View'} onClick={onOpen} />
      </RowActions>
    </div>
  );
}
