/* The list of bills every accountant page shows: supplier, what it pays for, when, how much, status, action. */
import { ActionButton, Pill, RowActions, cx, styles as s } from '../workspace/ui.tsx';
import {
  STAGE_META,
  compactMoney,
  daysWaiting,
  dueState,
  dueText,
  estimateGap,
  methodLabel,
  money,
  plural,
  relativeTime,
  shortDate,
  type Bill,
} from './accountantModel.ts';
import a from './accountant.module.css';

/**
 * `review`: quotations waiting for approval (how long, and how far from the clerk's estimate).
 * `owed`: bills with money still to pay (pay-by date and balance).
 * `paid`: settled bills (when and how they were paid).
 * `all`: any bill (last change and amount).
 */
export type BillView = 'review' | 'owed' | 'paid' | 'all';

const DATE_HEAD: Record<BillView, string> = { review: 'Waiting', owed: 'Pay by', paid: 'Paid on', all: 'Updated' };
const AMOUNT_HEAD: Record<BillView, string> = { review: 'Quotation', owed: 'Still to pay', paid: 'Paid', all: 'Amount' };

export function BillTable({
  bills,
  view,
  onOpen,
  hideSupplier = false,
  compact = false,
}: {
  bills: Bill[];
  view: BillView;
  onOpen: (bill: Bill) => void;
  /** On a supplier's own page every row has the same supplier. */
  hideSupplier?: boolean;
  /** Narrow panels: no status column. */
  compact?: boolean;
}) {
  return (
    <div className={cx(a.bills, compact && a.billsCompact)} role="table" aria-label="Bills">
      <div className={cx(a.billRow, a.billHead)} role="row">
        <span role="columnheader">{hideSupplier ? 'Bill' : 'Supplier'}</span>
        <span role="columnheader" className={a.billFor}>
          For
        </span>
        <span role="columnheader">{DATE_HEAD[view]}</span>
        <span role="columnheader" className={a.right}>
          {AMOUNT_HEAD[view]}
        </span>
        {compact ? null : <span role="columnheader">Status</span>}
        <span role="columnheader" className={a.right}>
          Actions
        </span>
      </div>
      {bills.map((b) => (
        <BillRow key={b.id} bill={b} view={view} onOpen={() => onOpen(b)} hideSupplier={hideSupplier} compact={compact} />
      ))}
    </div>
  );
}

function BillRow({ bill: b, view, onOpen, hideSupplier, compact }: { bill: Bill; view: BillView; onOpen: () => void; hideSupplier: boolean; compact: boolean }) {
  const stage = STAGE_META[b.stage];
  const due = dueState(b);
  const gap = estimateGap(b);
  const action =
    b.stage === 'review'
      ? { icon: 'checkCircle' as const, label: 'Review' }
      : b.stage === 'topay' || b.stage === 'partial' || b.stage === 'credit'
        ? { icon: 'wallet' as const, label: 'Pay' }
        : { icon: 'eye' as const, label: 'View' };

  return (
    <div className={a.billRow} role="row">
      <button type="button" className={a.billMain} onClick={onOpen} role="cell">
        <span className={a.billName}>{hideSupplier ? b.title : b.supplierName}</span>
        <span className={a.billMeta}>
          <span className={s.ref}>{b.ref}</span>
          {b.reqRef ? (
            <>
              {' · '}
              <span className={s.ref}>{b.reqRef}</span>
            </>
          ) : null}
        </span>
      </button>

      <span className={a.billFor} role="cell">
        <span className={a.billForTitle}>{hideSupplier ? b.itemSummary || '—' : b.title}</span>
        {!hideSupplier && (b.itemSummary || b.department) ? (
          <span className={a.billSub} title={b.itemSummary}>
            {[b.department, b.itemCount ? plural(b.itemCount, 'item') : ''].filter(Boolean).join(' · ')}
          </span>
        ) : null}
      </span>

      <span className={a.billWhen} role="cell">
        {view === 'review' ? (
          <span className={cx(daysWaiting(b) >= 3 && a.late)}>{daysWaiting(b) ? plural(daysWaiting(b), 'day') : 'Today'}</span>
        ) : view === 'owed' ? (
          b.dueAt ? (
            <>
              <span className={cx(due === 'late' && a.late, due === 'soon' && a.soon)}>{shortDate(b.dueAt)}</span>
              <span className={cx(a.billSub, due === 'late' && a.late, due === 'soon' && a.soon)}>{dueText(b)}</span>
            </>
          ) : (
            <span className={a.billSub}>No date set</span>
          )
        ) : view === 'paid' ? (
          <span>{b.paidAt ? shortDate(b.paidAt) : '—'}</span>
        ) : (
          <span>{relativeTime(b.updatedAt)}</span>
        )}
      </span>

      <span className={cx(a.billAmount, a.right)} role="cell">
        {view === 'owed' ? (
          <>
            <span className={a.amt}>{money(b.balance, b.currency)}</span>
            {b.amountPaid > 0 ? <span className={a.billSub}>of {compactMoney(b.amount, b.currency)}</span> : null}
          </>
        ) : view === 'paid' ? (
          <>
            <span className={a.amt}>{money(b.amountPaid, b.currency)}</span>
            {b.method ? <span className={a.billSub}>{methodLabel(b.method)}</span> : null}
          </>
        ) : (
          <>
            <span className={a.amt}>{money(b.amount, b.currency)}</span>
            {view === 'review' && gap !== null && Math.abs(gap) >= 1 ? (
              <span className={cx(a.billSub, gap > 10 && a.soon)}>
                {gap > 0 ? `${gap}% over` : `${Math.abs(gap)}% under`} estimate
              </span>
            ) : view === 'all' && b.balance > 0 ? (
              <span className={a.billSub}>{compactMoney(b.balance, b.currency)} to pay</span>
            ) : null}
          </>
        )}
      </span>

      {compact ? null : (
        <span className={a.billStatus} role="cell">
          <Pill tone={stage.tone}>{stage.short}</Pill>
        </span>
      )}

      <span className={a.billAct} role="cell">
        <RowActions>
          <ActionButton icon={action.icon} label={action.label} onClick={onOpen} />
        </RowActions>
      </span>
    </div>
  );
}

/** Rows a search box matches on: supplier, references, request title, items, clerk and department. */
export function billMatches(b: Bill, needles: string[]): boolean {
  if (!needles.length) return true;
  const hay = [b.supplierName, b.ref, b.reqRef, b.title, b.itemSummary, b.clerkName, b.department, b.invoice.reference].join(' ').toLowerCase();
  return needles.every((n) => hay.includes(n));
}
