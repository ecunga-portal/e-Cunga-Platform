import type { ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './FeatureBento.module.css';

/*
 * Features as a bento grid: each tile pairs one outcome with a small HTML/CSS
 * illustration of the screen behind it. Sample data stays illustrative.
 */

type Tile = { key: string; wide?: boolean; art: ReactNode };

function StockArt() {
  const { t } = useI18n();
  const rows = [
    { name: t('home.bento.artGloves'), level: 82, low: false },
    { name: t('home.hero.lowStockItem'), level: 18, low: true },
    { name: t('home.bento.artGauze'), level: 56, low: false },
  ];
  return (
    <div className={styles.panel}>
      {rows.map((row) => (
        <div key={row.name} className={styles.stockRow}>
          <span className={styles.stockName}>{row.name}</span>
          <span className={styles.meter}>
            <span
              className={row.low ? `${styles.meterFill} ${styles.meterLow}` : styles.meterFill}
              data-level={row.level}
            />
          </span>
          <span className={row.low ? `${styles.pill} ${styles.pillWarning}` : `${styles.pill} ${styles.pillSuccess}`}>
            {row.low ? t('home.hero.lowStock') : t('home.bento.artInStock')}
          </span>
        </div>
      ))}
    </div>
  );
}

function ApprovalArt() {
  const { t } = useI18n();
  return (
    <div className={styles.panel}>
      <p className={styles.mono}>REQ-0142</p>
      <p className={styles.panelTitle}>{t('home.bento.artRequestTitle')}</p>
      <div className={styles.buttons}>
        <span className={styles.fakeOutline}>{t('home.bento.artReject')}</span>
        <span className={styles.fakeSolid}>{t('home.bento.artApprove')}</span>
      </div>
    </div>
  );
}

function ProformaArt() {
  const { t } = useI18n();
  const rows = [
    { name: t('home.heroCompareSupplierA'), width: 78 },
    { name: t('home.heroCompareSupplierB'), width: 54, picked: true },
    { name: t('home.heroCompareSupplierC'), width: 92 },
  ];
  return (
    <div className={styles.panel}>
      {rows.map((row) => (
        <div key={row.name} className={row.picked ? `${styles.offer} ${styles.offerPicked}` : styles.offer}>
          <span className={styles.offerName}>{row.name}</span>
          <span className={styles.offerBar} data-width={row.width} />
          <span className={row.picked ? styles.offerCheck : undefined}>
            {row.picked ? (
              <svg viewBox="0 0 20 20" width={12} height={12} fill="none">
                <path d="m5 10.5 3.2 3L15 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

function PaymentArt() {
  const { t } = useI18n();
  const steps = [
    { label: t('home.bento.artProforma'), done: true },
    { label: t('home.bento.artInvoice'), done: true },
    { label: t('home.bento.artPaid'), done: false },
  ];
  return (
    <div className={`${styles.panel} ${styles.track}`}>
      {steps.map((step, i) => (
        <div key={step.label} className={styles.trackStep}>
          <span className={step.done ? styles.dotDone : styles.dotNow}>
            {step.done ? (
              <svg viewBox="0 0 20 20" width={12} height={12} fill="none" aria-hidden>
                <path d="m5 10.5 3.2 3L15 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : null}
          </span>
          <span className={styles.trackLabel}>{step.label}</span>
          {i < steps.length - 1 ? <span className={styles.trackLine} /> : null}
        </div>
      ))}
    </div>
  );
}

function ReportArt() {
  return (
    <div className={`${styles.panel} ${styles.chart}`}>
      {[40, 64, 52, 78, 60, 88].map((h, i) => (
        <span key={i} className={styles.bar} data-height={h} />
      ))}
    </div>
  );
}

function ExpiryArt() {
  const { t } = useI18n();
  return (
    <div className={`${styles.panel} ${styles.expiry}`}>
      <span className={styles.calendar}>
        <svg viewBox="0 0 24 24" width={20} height={20} fill="none" aria-hidden>
          <path d="M5 6h14v13H5zM5 10h14M9 4v4M15 4v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span>
        <span className={styles.panelTitle}>{t('home.bento.artExpiryItem')}</span>
        <span className={`${styles.pill} ${styles.pillWarning}`}>{t('home.bento.artExpiresSoon')}</span>
      </span>
    </div>
  );
}

function MessageArt() {
  const { t } = useI18n();
  return (
    <div className={`${styles.panel} ${styles.chat}`}>
      <span className={styles.bubble}>{t('home.bento.artMessageIn')}</span>
      <span className={`${styles.bubble} ${styles.bubbleOut}`}>{t('home.bento.artMessageOut')}</span>
    </div>
  );
}

const TILES: Tile[] = [
  { key: 'stock', wide: true, art: <StockArt /> },
  { key: 'approvals', art: <ApprovalArt /> },
  { key: 'proformas', art: <ProformaArt /> },
  { key: 'payments', wide: true, art: <PaymentArt /> },
  { key: 'reports', art: <ReportArt /> },
  { key: 'expiry', art: <ExpiryArt /> },
  { key: 'messages', art: <MessageArt /> },
];

export default function FeatureBento() {
  const { t } = useI18n();

  return (
    <section id="stock" className={styles.section} aria-labelledby="features-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>{t('home.bento.eyebrow')}</p>
          <h2 id="features-title" className={styles.title}>
            {t('home.bento.title')}
          </h2>
          <p className={styles.lead}>{t('home.bento.lead')}</p>
        </header>

        <ul className={styles.grid}>
          {TILES.map((tile) => (
            <li key={tile.key} className={tile.wide ? `${styles.tile} ${styles.tileWide}` : styles.tile}>
              <div className={styles.text}>
                <h3 className={styles.tileTitle}>{t(`home.bento.${tile.key}Title`)}</h3>
                <p className={styles.tileBody}>{t(`home.bento.${tile.key}Body`)}</p>
              </div>
              <div className={styles.art} aria-hidden>
                {tile.art}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
