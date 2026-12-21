/* One purchase request in a list (Approvals, Purchases). Same grid as the supplier's order rows. */
import { ActionButton, Avatar, Pill, RowActions, cx, styles as s } from '../workspace/ui.tsx';
import { PRIORITY_META, STAGE_META, compactMoney, relativeTime, type Purchase } from './supervisorModel.ts';

export function PurchaseListHead({ who, when }: { who: string; when: string }) {
  return (
    <div className={cx(s.ordRow, s.ordRowStatic, s.ordHead)} aria-hidden="true">
      <span />
      <span>{who}</span>
      <span className={s.ordItems}>Items</span>
      <span className={s.ordHeadRight}>Status</span>
      <span className={s.ordHeadRight}>{when}</span>
      <span className={s.ordHeadRight}>Actions</span>
    </div>
  );
}

/**
 * `who` picks the face of the row: the clerk who asked (approvals) or the supplier
 * handling it (purchases, once one is chosen).
 */
export function PurchaseRow({
  purchase: p,
  who,
  actionLabel = 'View',
  compact = false,
  hideStage = false,
  onOpen,
}: {
  purchase: Purchase;
  who: 'clerk' | 'supplier';
  actionLabel?: string;
  /** For narrow panels on detail pages: no items column and no action button (the title opens it). */
  compact?: boolean;
  /** When every row in the list is in the same stage (Approvals → Waiting for you), the tag says nothing. */
  hideStage?: boolean;
  onOpen: () => void;
}) {
  const stage = STAGE_META[p.stage];
  const pr = PRIORITY_META[p.priority] || PRIORITY_META.normal;
  const urgent = p.priority === 'critical' || p.priority === 'high';
  const name = who === 'supplier' ? p.supplierName || (p.external ? 'Outside supplier' : 'No supplier yet') : p.clerkName;
  const when = who === 'supplier' ? p.updatedAt : p.requestedAt;
  return (
    <div className={cx(s.ordRow, s.ordRowStatic, compact && s.ordRowCompact)}>
      <span className={s.ordAvatarWrap}>
        <Avatar name={name} className={s.ordAvatar} />
      </span>
      <button type="button" className={s.ordMain} onClick={onOpen}>
        <span className={s.ordFacility}>{p.title}</span>
        <span className={s.ordMeta}>
          <span className={s.ref}>{p.ref}</span> · {name}
          {p.amount ? ` · ${compactMoney(p.amount, p.currency)}` : ''}
        </span>
      </button>
      {compact ? null : (
        <span className={s.ordItems} title={p.itemSummary}>
          {p.itemSummary}
        </span>
      )}
      <span className={s.ordTags}>
        {urgent && (p.stage === 'review' || who === 'clerk') ? <Pill tone={pr.tone}>{pr.label}</Pill> : null}
        {hideStage ? null : <Pill tone={stage.tone}>{stage.short}</Pill>}
      </span>
      <span className={s.ordWhen}>{relativeTime(when)}</span>
      {compact ? null : (
        <RowActions>
          <ActionButton icon={actionLabel === 'Review' ? 'checkCircle' : 'eye'} label={actionLabel} onClick={onOpen} />
        </RowActions>
      )}
    </div>
  );
}
