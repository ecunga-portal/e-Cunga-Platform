/* Write a purchase request, or change one that is still a draft, waiting or rejected. */
import { useMemo, useState } from 'react';
import { useFlash } from '../../../context/FlashContext.tsx';
import { downloadAoAAsXlsx, buildExcelHeader, type XlsxCell } from '../../../utils/downloadXlsx.ts';
import type { RequisitionLineInput } from '../../../context/PortalStateContext.tsx';
import { Combobox, Field, Icon, Modal, Select, cx, styles as s } from '../workspace/ui.tsx';
import { PRIORITY_OPTIONS, plural, quantityLabel, shortDate, type ClerkRequest } from './clerkModel.ts';
import { useClerkWorkspace } from './useClerkWorkspace.ts';

export interface DraftLine {
  key: string;
  description: string;
  quantity: string;
  unit: string;
  dateValue: string;
}

let lineSeq = 0;
export function newLine(patch: Partial<DraftLine> = {}): DraftLine {
  lineSeq += 1;
  return { key: `l${Date.now()}-${lineSeq}`, description: '', quantity: '1', unit: 'units', dateValue: '', ...patch };
}

type Priority = (typeof PRIORITY_OPTIONS)[number]['value'];

/** Older requests saved "medium" and "urgent"; the API speaks low · normal · high · critical. */
function toPriority(v: unknown): Priority {
  const p = String(v || '');
  if (p === 'medium') return 'normal';
  if (p === 'urgent') return 'critical';
  return (PRIORITY_OPTIONS.some((o) => o.value === p) ? p : 'normal') as Priority;
}

export function RequestFormModal({
  request,
  prefill,
  onClose,
}: {
  /** Leave out to write a new request. */
  request?: ClerkRequest;
  /** Lines to start a new request with, e.g. the low items picked on the Inventory page. */
  prefill?: DraftLine[];
  onClose: () => void;
}) {
  const { stock, department, location, companyName, createRequisition, updateAutoDraftLines, submitAutoDraft } = useClerkWorkspace();
  const { showFlash } = useFlash();
  const editing = Boolean(request);
  const req = request?.req;

  const [lines, setLines] = useState<DraftLine[]>(() =>
    req?.lines?.length
      ? req.lines.map((l) => newLine({ description: l.description, quantity: String(l.quantity ?? 1), unit: l.unit || 'units', dateValue: l.dateValue || '' }))
      : prefill?.length
        ? prefill
        : [newLine()]
  );
  const [priority, setPriority] = useState<Priority>(() => toPriority(req?.priority || 'low'));
  const [reason, setReason] = useState(req?.clerkJustification || '');
  const [deliveryNote, setDeliveryNote] = useState(req?.deliveryNote || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | 'send' | null>(null);

  const nameOptions = useMemo(
    () => stock.map((i) => ({ value: i.name, label: i.name, hint: quantityLabel(Number(i.quantity) || 0, i.unit) })),
    [stock]
  );
  const dept = req?.requestingDepartment || department;

  function update(key: string, patch: Partial<DraftLine>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setError('');
  }

  function pickName(key: string, name: string) {
    const item = stock.find((i) => i.name === name);
    update(key, { description: name, ...(item ? { unit: item.unit || 'units' } : {}) });
  }

  function validLines(): RequisitionLineInput[] | null {
    const out = lines
      .map((l) => ({ description: l.description.trim(), quantity: Math.max(0, Number(l.quantity) || 0), unit: l.unit.trim() || 'units', dateValue: l.dateValue }))
      .filter((l) => l.description);
    if (!out.length) {
      setError('Add at least one item with its name');
      return null;
    }
    const bad = out.findIndex((l) => l.quantity < 1);
    if (bad >= 0) {
      setError(`Enter a quantity for ${out[bad].description}`);
      return null;
    }
    return out;
  }

  async function submit(mode: 'save' | 'send') {
    const valid = validLines();
    if (!valid) return;
    setBusy(mode);
    try {
      if (!req) {
        await createRequisition({
          title: `Materials for ${dept || 'the store'}`,
          lines: valid,
          priority,
          location: location || stock[0]?.location || '',
          requestingDepartment: dept,
          deliveryNote: deliveryNote.trim(),
          clerkJustification: reason.trim(),
        });
        showFlash('Request sent to your supervisor.', 'ok');
      } else {
        const payload = { lines: valid.map((l) => ({ ...l, estimatedCost: 0 })), priority, clerkJustification: reason.trim(), requestingDepartment: dept, deliveryNote: deliveryNote.trim() };
        await updateAutoDraftLines(req.id, payload);
        if (mode === 'send') await submitAutoDraft(req.id);
        showFlash(mode === 'send' ? `${request?.ref} sent to your supervisor.` : 'Changes saved.', 'ok');
      }
      onClose();
    } catch (err) {
      showFlash((err instanceof Error && err.message) || 'Could not save the request.', 'error');
      setBusy(null);
    }
  }

  /** The request as a spreadsheet, with an empty "received" column to fill in when the goods arrive. */
  function downloadExcel() {
    const aoa: XlsxCell[][] = [
      ...buildExcelHeader({ title: 'Purchase request', companyName, period: shortDate(new Date().toISOString()) }),
      ['Department', dept || ''],
      ['Priority', PRIORITY_OPTIONS.find((p) => p.value === priority)?.label || priority],
      ['Reason', reason.trim()],
      ['Delivery note', deliveryNote.trim()],
      [],
      ['No.', 'Item', 'Needed by', 'Quantity requested', 'Quantity received', 'Unit'],
      ...lines.filter((l) => l.description.trim()).map((l, i) => [i + 1, l.description.trim(), l.dateValue ? shortDate(l.dateValue) : '', Number(l.quantity) || 0, '', l.unit]),
    ];
    downloadAoAAsXlsx(`purchase-request-${new Date().toISOString().slice(0, 10)}`, aoa, 'Request');
  }

  const status = req?.status;
  const canSend = !req || status === 'draft' || status === 'rejected';
  const title = !req ? 'New purchase request' : status === 'draft' ? `Finish ${request?.ref}` : status === 'rejected' ? `Fix ${request?.ref}` : `Change ${request?.ref}`;
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      subtitle={dept ? `For ${dept} · your supervisor approves it` : 'Your supervisor approves it'}
      width={760}
      footer={
        <>
          <button type="button" className={cx(s.btn, s.rqFootStart)} onClick={downloadExcel} disabled={!!busy}>
            <Icon name="download" size={16} /> Excel
          </button>
          <button type="button" className={s.btn} onClick={onClose} disabled={!!busy}>
            Cancel
          </button>
          {editing ? (
            <button type="button" className={canSend ? s.btn : s.btnPrimary} onClick={() => submit('save')} disabled={!!busy}>
              {busy === 'save' ? 'Saving…' : 'Save changes'}
            </button>
          ) : null}
          {canSend ? (
            <button type="button" className={s.btnPrimary} onClick={() => submit('send')} disabled={!!busy}>
              {busy === 'send' ? 'Sending…' : editing ? 'Save and send' : 'Send request'}
            </button>
          ) : null}
        </>
      }
    >
      <div className={s.prdForm}>
        {status === 'rejected' && req?.supervisorNote ? (
          <div className={s.rqReject}>
            <Icon name="ban" size={16} />
            <span>
              <span className={s.strong}>Rejected:</span> {req.supervisorNote}
            </span>
          </div>
        ) : null}

        <div className={s.rvBlock}>
          <div className={s.rvBlockHead}>
            <span className={s.rvLabel}>Items</span>
            <span className={s.rvHint}>{plural(lines.filter((l) => l.description.trim()).length, 'item')}</span>
          </div>
          <div className={s.rqLines}>
            <div className={cx(s.rqLine, s.rqLineHead)} aria-hidden="true">
              <span>Item</span>
              <span>Quantity</span>
              <span>Unit</span>
              <span>Needed by</span>
              <span />
            </div>
            {lines.map((l, i) => (
              <div key={l.key} className={s.rqLine}>
                <Combobox label={`Item ${i + 1}`} value={l.description} onChange={(v) => pickName(l.key, v)} options={nameOptions} placeholder="Item name" autoFocus={!editing && i === 0 && !prefill?.length} />
                <input className={s.input} type="number" min={1} inputMode="numeric" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} aria-label={`Quantity of item ${i + 1}`} />
                <input className={s.input} value={l.unit} onChange={(e) => update(l.key, { unit: e.target.value })} aria-label={`Unit of item ${i + 1}`} />
                <input className={s.input} type="date" value={l.dateValue} onChange={(e) => update(l.key, { dateValue: e.target.value })} aria-label={`Date item ${i + 1} is needed`} />
                <button type="button" className={s.iconBtn} onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [newLine()]))} aria-label={`Remove item ${i + 1}`}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </div>
          <div>
            <button type="button" className={s.btnSm} onClick={() => setLines((ls) => [...ls, newLine()])}>
              <Icon name="plus" size={15} /> Add item
            </button>
          </div>
          {error ? <span className={s.fieldError} role="alert">{error}</span> : null}
        </div>

        <div className={s.formGrid}>
          <Field label="Priority">
            <Select label="Priority" value={priority} onChange={setPriority} options={PRIORITY_OPTIONS.map((p) => ({ value: p.value, label: p.label, hint: p.hint }))} />
          </Field>
          <Field label="Delivery note" optional>
            <input className={s.input} value={deliveryNote} maxLength={500} onChange={(e) => setDeliveryNote(e.target.value)} placeholder="e.g. Drop off at the pharmacy store" />
          </Field>
        </div>
        <Field label="Why it is needed" optional>
          <textarea className={cx(s.textarea, s.rvNote)} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Stock runs out before the next delivery" />
        </Field>
      </div>
    </Modal>
  );
}
