import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './RequisitionCard.module.css';

/*
 * The requisition that travels down the home page: REQ-0142 shown at one of
 * five workflow steps, or (`draft`) a new, empty REQ-0143. Every figure is
 * illustrative sample data.
 */

export const FLOW_STEPS = ['request', 'approve', 'compare', 'pay', 'close'] as const;
export type FlowStep = (typeof FLOW_STEPS)[number];

const STATUS: Record<FlowStep, { key: string; tone: string }> = {
  request: { key: 'home.flow.statusPending', tone: styles.toneWarning },
  approve: { key: 'home.flow.statusApproved', tone: styles.toneSuccess },
  compare: { key: 'home.flow.statusQuotes', tone: styles.toneInfo },
  pay: { key: 'home.flow.statusPaid', tone: styles.toneSuccess },
  close: { key: 'home.flow.statusClosed', tone: styles.toneBrand },
};

function Check({ size = 12 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden fill="none">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StepBody({ step, draft }: { step: FlowStep; draft: boolean }) {
  const { t } = useI18n();

  if (draft) {
    return <p className={styles.draftItem}>{t('home.journey.draftItem')}</p>;
  }

  if (step === 'approve') {
    return (
      <div className={styles.approval}>
        <span className={styles.approvalIcon}>
          <Check size={16} />
        </span>
        <div>
          <p className={styles.strong}>{t('home.flow.approvalNote')}</p>
          <p className={styles.muted}>{t('home.flow.approvalSub')}</p>
        </div>
      </div>
    );
  }

  if (step === 'compare') {
    const quotes = [
      { name: 'Supplier A', price: 'FRW 412,000', best: false },
      { name: 'Supplier B', price: 'FRW 398,000', best: true },
      { name: 'Supplier C', price: 'FRW 430,000', best: false },
    ];
    return (
      <ul className={styles.quotes}>
        {quotes.map((q) => (
          <li key={q.name} className={q.best ? styles.quoteBest : styles.quote}>
            <span className={styles.avatar} aria-hidden>
              {q.name.slice(-1)}
            </span>
            <span className={styles.quoteName}>{q.name}</span>
            {q.best ? <span className={styles.lowest}>{t('home.flow.lowest')}</span> : null}
            <span className={styles.quotePrice}>{q.price}</span>
          </li>
        ))}
      </ul>
    );
  }

  if (step === 'pay') {
    return (
      <div className={styles.payment}>
        <p className={styles.muted}>{t('home.flow.paidLabel')}</p>
        <p className={styles.amount}>FRW 398,000</p>
        <p className={styles.muted}>
          {t('home.flow.paidTo')} <span className={styles.strongInline}>Supplier B</span>
        </p>
      </div>
    );
  }

  if (step === 'close') {
    return (
      <div className={styles.closed}>
        <span className={styles.closedIcon}>
          <Check size={22} />
        </span>
        <div>
          <p className={styles.strong}>{t('home.flow.closedTitle')}</p>
          <p className={styles.muted}>{t('home.flow.closedSub')}</p>
        </div>
      </div>
    );
  }

  return (
    <ul className={styles.items}>
      <li>
        <span>{t('home.flow.cardItem')}</span>
        <span className={styles.qty}>{t('home.flow.cardItemQty')}</span>
      </li>
      <li>
        <span>{t('home.flow.cardItem2')}</span>
        <span className={styles.qty}>{t('home.flow.cardItem2Qty')}</span>
      </li>
    </ul>
  );
}

interface RequisitionCardProps {
  step: FlowStep;
  /** Who asked, under the code. Defaults to the pharmacy. */
  requestedBy?: string;
  /** A new requisition with nothing in it yet (REQ-0143, "Draft"). */
  draft?: boolean;
  /** Decorative copies (the travelling card) are hidden from assistive tech. */
  decorative?: boolean;
  className?: string;
}

export default function RequisitionCard({ step, requestedBy, draft = false, decorative = false, className }: RequisitionCardProps) {
  const { t } = useI18n();
  const index = draft ? -1 : FLOW_STEPS.indexOf(step);
  const status = draft ? { key: 'home.journey.draftStatus', tone: styles.toneBrand } : STATUS[step];

  return (
    <div className={`${styles.card} ${className ?? ''}`} aria-hidden={decorative || undefined}>
      <div className={styles.head}>
        <div>
          <p className={styles.code}>{draft ? 'REQ-0143' : 'REQ-0142'}</p>
          <p className={styles.title}>{draft ? t('home.journey.draftTitle') : (requestedBy ?? t('home.flow.cardRequestedBy'))}</p>
        </div>
        <span key={draft ? 'draft' : step} className={`${styles.status} ${status.tone}`}>
          {t(status.key)}
        </span>
      </div>

      <ol className={styles.track} aria-label={t('home.flow.eyebrow')}>
        {FLOW_STEPS.map((s, i) => (
          <li key={s} className={i < index ? styles.trackDone : i === index ? styles.trackNow : styles.trackNext}>
            <span className={styles.trackDot}>{i < index ? <Check size={9} /> : null}</span>
            <span className={styles.trackLabel}>{t(`home.flow.steps.${s}`)}</span>
          </li>
        ))}
      </ol>

      <div className={styles.body}>
        <div key={draft ? 'draft' : step} className={styles.bodyInner}>
          <StepBody step={step} draft={draft} />
        </div>
      </div>
    </div>
  );
}
