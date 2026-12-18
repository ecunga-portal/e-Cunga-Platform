import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './ShowcaseArt.module.css';

/*
 * Product vignettes for the sign-in panel. Every figure is illustrative
 * sample data, not real usage. Each scene: a main card plus a floating card.
 */

function Check({ size = 12 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden fill="none">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function StockArt() {
  const { t } = useI18n();
  const months = ['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov'];
  return (
    <div className={styles.scene}>
      <div className={styles.card}>
        <p className={styles.cardTitle}>{t('auth.showcaseStockCard')}</p>
        <svg className={styles.chart} viewBox="0 0 300 110" preserveAspectRatio="none" aria-hidden>
          <path className={styles.gridLine} d="M0 30H300M0 60H300M0 90H300" />
          <path className={styles.area} d="M0 80C30 72 50 76 75 66S120 58 150 52 200 60 225 44 270 30 300 22V110H0Z" />
          <path className={styles.lineSoft} d="M0 96C40 92 70 90 100 86S160 88 190 80 250 74 300 70" />
          <path className={styles.line} d="M0 80C30 72 50 76 75 66S120 58 150 52 200 60 225 44 270 30 300 22" />
        </svg>
        <div className={styles.axis} aria-hidden>
          {months.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
      </div>
      <div className={`${styles.float} ${styles.floatRight} ${styles.ringCard}`}>
        <svg viewBox="0 0 100 100" className={styles.ring} aria-hidden>
          <circle className={styles.ringTrack} cx="50" cy="50" r="40" />
          <circle className={styles.ringValue} cx="50" cy="50" r="40" pathLength="100" strokeDasharray="86 100" />
        </svg>
        <div className={styles.ringLabel}>
          <span>{t('auth.showcaseInStock')}</span>
          <strong>86%</strong>
        </div>
      </div>
    </div>
  );
}

export function ApprovalArt() {
  const { t } = useI18n();
  const steps = [
    { key: 'auth.flowRequested', done: true },
    { key: 'auth.flowApproved', done: true },
    { key: 'auth.flowProforma', done: false },
  ];
  return (
    <div className={styles.scene}>
      <div className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <p className={styles.mono}>REQ-0142</p>
            <p className={styles.cardStrong}>{t('auth.flowItem')}</p>
          </div>
          <span className={styles.badgeOk}>{t('auth.flowStatus')}</span>
        </div>
        <ol className={styles.steps}>
          {steps.map((s) => (
            <li key={s.key} className={s.done ? styles.stepDone : styles.stepNext}>
              <span className={styles.stepIcon}>{s.done ? <Check /> : null}</span>
              {t(s.key)}
            </li>
          ))}
        </ol>
      </div>
      <div className={`${styles.float} ${styles.floatTopRight} ${styles.toast}`}>
        <span className={styles.toastIcon}>
          <Check size={14} />
        </span>
        <div>
          <strong>{t('auth.showcaseApprovedToast')}</strong>
          <span>{t('auth.showcaseJustNow')}</span>
        </div>
      </div>
    </div>
  );
}

export function ProformaArt() {
  const { t } = useI18n();
  const quotes = [
    { name: 'Supplier A', price: 'FRW 412,000', best: false },
    { name: 'Supplier B', price: 'FRW 398,000', best: true },
    { name: 'Supplier C', price: 'FRW 430,000', best: false },
  ];
  return (
    <div className={styles.scene}>
      <div className={styles.card}>
        <p className={styles.cardTitle}>{t('auth.showcaseProformas')}</p>
        <ul className={styles.quotes}>
          {quotes.map((q) => (
            <li key={q.name} className={q.best ? styles.quoteBest : styles.quote}>
              <span className={styles.avatar} aria-hidden>
                {q.name.slice(-1)}
              </span>
              <span className={styles.quoteName}>{q.name}</span>
              {q.best ? <span className={styles.badgePlum}>{t('auth.showcaseLowest')}</span> : null}
              <span className={styles.quotePrice}>{q.price}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className={`${styles.float} ${styles.floatBottomLeft} ${styles.chip}`}>
        <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden fill="none">
          <path d="M7 3h7l5 5v13H7z M14 3v5h5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        {t('auth.showcaseQuotesIn')}
      </div>
    </div>
  );
}

export function PaymentArt() {
  const { t } = useI18n();
  return (
    <div className={styles.scene}>
      <div className={styles.card}>
        <div className={styles.cardHead}>
          <p className={styles.cardTitle}>{t('auth.showcasePayment')}</p>
          <span className={styles.badgeOk}>{t('auth.showcasePaid')}</span>
        </div>
        <p className={styles.amount}>FRW 398,000</p>
        <dl className={styles.rows}>
          <div>
            <dt>{t('auth.showcaseSupplier')}</dt>
            <dd>Supplier B</dd>
          </div>
          <div>
            <dt>{t('auth.showcaseOrder')}</dt>
            <dd className={styles.mono}>REQ-0142</dd>
          </div>
        </dl>
      </div>
      <div className={`${styles.float} ${styles.floatRight} ${styles.closed}`}>
        <span className={styles.closedIcon}>
          <Check size={22} />
        </span>
        <strong>{t('auth.showcaseClosed')}</strong>
      </div>
    </div>
  );
}
