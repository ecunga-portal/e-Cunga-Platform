import type { ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './FeatureBento.module.css';

/*
 * What e-Cunga does for a facility, as a bento grid: each tile pairs one
 * outcome with a small HTML/CSS illustration of the screen behind it, ending
 * with a full-width tile on finding suppliers. Sample data stays illustrative.
 */

type Tile = { key: string; wide?: boolean; full?: boolean; art: ReactNode };

function StockArt() {
  const { t } = useI18n();
  const rows = [
    { name: t('home.bento.artGloves'), level: 82, low: false },
    { name: t('home.hero.lowStockItem'), level: 18, low: true },
    { name: t('home.bento.artGauze'), level: 56, low: false },
  ];
  // The low row restocks as it scrolls into view (--arrive 0 → 1, set by usePageJourney): the bar
  // fills and "Low stock" turns into "In stock". Without the journey it shows restocked.
  return (
    <div className={styles.panel}>
      {rows.map((row) =>
        row.low ? (
          <div key={row.name} className={`${styles.stockRow} ${styles.restock}`} data-journey="stock">
            <span className={styles.stockName}>{row.name}</span>
            <span className={styles.meter}>
              <span className={`${styles.meterFill} ${styles.meterRestock}`} />
            </span>
            <span className={styles.pillSwap}>
              <span className={`${styles.pill} ${styles.pillWarning} ${styles.pillBefore}`}>{t('home.hero.lowStock')}</span>
              <span className={`${styles.pill} ${styles.pillSuccess} ${styles.pillAfter}`}>{t('home.bento.artInStock')}</span>
            </span>
          </div>
        ) : (
          <div key={row.name} className={styles.stockRow}>
            <span className={styles.stockName}>{row.name}</span>
            <span className={styles.meter}>
              <span className={styles.meterFill} data-level={row.level} />
            </span>
            <span className={`${styles.pill} ${styles.pillSuccess}`}>{t('home.bento.artInStock')}</span>
          </div>
        )
      )}
    </div>
  );
}

// The last bar (this month) is where the requisition from How it works lands: it grows as the card
// arrives (--arrive, set by usePageJourney). Without the journey it shows full height.
const BARS = [40, 64, 52, 78, 60];

function ReportArt() {
  return (
    <div className={`${styles.panel} ${styles.chart}`}>
      {BARS.map((h, i) => (
        <span key={i} className={styles.bar} data-height={h} />
      ))}
      <span className={styles.bar} data-journey="report" />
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

// Supervisors finding suppliers in the marketplace (illustrative names only).
function SupplierArt() {
  const { t } = useI18n();
  const rows = [
    { name: t('home.bento.artSupplierA'), cat: t('home.bento.artSupplierACat'), connected: false },
    { name: t('home.bento.artSupplierB'), cat: t('home.bento.artSupplierBCat'), connected: true },
  ];
  return (
    <div className={`${styles.panel} ${styles.suppliers}`}>
      {rows.map((row) => (
        <div key={row.name} className={styles.supplierRow}>
          <span className={styles.avatar}>{row.name.slice(-1)}</span>
          <span>
            <span className={styles.panelTitle}>{row.name}</span>
            <span className={styles.supplierMeta}>
              {row.cat}
              <span className={`${styles.pill} ${styles.pillInfo}`}>{t('home.bento.artVerified')}</span>
            </span>
          </span>
          {row.connected ? (
            <span className={`${styles.pill} ${styles.pillSuccess}`}>{t('home.bento.artConnected')}</span>
          ) : (
            <span className={styles.connect}>{t('home.bento.artConnect')}</span>
          )}
        </div>
      ))}
    </div>
  );
}

/* Approvals, proformas and payments are shown step by step in How it works. */
const TILES: Tile[] = [
  { key: 'stock', wide: true, art: <StockArt /> },
  { key: 'reports', art: <ReportArt /> },
  { key: 'expiry', art: <ExpiryArt /> },
  { key: 'messages', wide: true, art: <MessageArt /> },
  { key: 'suppliers', full: true, art: <SupplierArt /> },
];

export default function FeatureBento() {
  const { t } = useI18n();

  return (
    <section id="features" className={styles.section} aria-labelledby="features-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <h2 id="features-title" className={styles.title}>
            {t('home.bento.title')}
          </h2>
          <p className={styles.lead}>{t('home.bento.lead')}</p>
        </header>

        <ul className={styles.grid}>
          {TILES.map((tile) => (
            <li
              key={tile.key}
              className={[styles.tile, tile.wide && styles.tileWide, tile.full && styles.tileFull].filter(Boolean).join(' ')}
            >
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
