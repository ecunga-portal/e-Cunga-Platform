import { forwardRef, type CSSProperties, type ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './HeroScene.module.css';

/*
 * Exploded view of the workspace: a dashboard with its parts (low-stock alert,
 * approval, proformas) pulled apart in depth. The layers spread out on load and
 * a little further as the page scrolls (--hero-p, set by useHomeJourney).
 * Every figure is illustrative sample data.
 */

type LayerVars = CSSProperties & { '--x': string; '--y': string; '--z': string };

function layer(x: number, y: number, z: number): LayerVars {
  return { '--x': `${x}px`, '--y': `${y}px`, '--z': `${z}px` };
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden fill="none">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface HeroSceneProps {
  /** Sits on top of the exploded stack: the requisition card, or the empty slot the travelling card starts from. */
  slot: ReactNode;
}

const HeroScene = forwardRef<HTMLDivElement, HeroSceneProps>(function HeroScene({ slot }, slotRef) {
  const { t } = useI18n();
  const kpis = [
    { label: t('home.hero.kpiStock'), value: '1,284' },
    { label: t('home.hero.kpiRequests'), value: '6' },
    { label: t('home.hero.kpiSuppliers'), value: '18' },
  ];

  return (
    <div className={styles.scene} role="img" aria-label={t('home.hero.sceneAria')}>
      <div className={styles.rig} aria-hidden>
        {/* Base: the dashboard window */}
        <div className={`${styles.layer} ${styles.base}`} style={layer(0, 0, 0)}>
          <div className={styles.chrome}>
            <span />
            <span />
            <span />
            <b className={styles.chromeTitle}>e-Cunga</b>
          </div>
          <div className={styles.baseBody}>
            <div className={styles.sidebar}>
              {[0, 1, 2, 3, 4].map((i) => (
                <i key={i} />
              ))}
            </div>
            <div className={styles.main}>
              <div className={styles.kpis}>
                {kpis.map((k) => (
                  <div key={k.label} className={styles.kpi}>
                    <span>{k.label}</span>
                    <strong>{k.value}</strong>
                  </div>
                ))}
              </div>
              <div className={styles.rows}>
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className={styles.row}>
                    <i />
                    <i />
                    <i />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Low-stock alert, pulled out to the lower left */}
        <div className={`${styles.layer} ${styles.part} ${styles.stock}`} style={layer(-40, 214, 110)}>
          <div className={styles.partHead}>
            <span className={styles.warnBadge}>{t('home.hero.lowStock')}</span>
          </div>
          <p className={styles.partTitle}>{t('home.hero.lowStockItem')}</p>
          <div className={styles.gauge}>
            <span />
          </div>
        </div>

        {/* Supervisor approval, pulled out to the upper right */}
        <div className={`${styles.layer} ${styles.part} ${styles.toast}`} style={layer(300, 36, 170)}>
          <span className={styles.okIcon}>
            <Check />
          </span>
          <div>
            <p className={styles.partTitle}>{t('home.hero.approvedToast')}</p>
            <p className={styles.partMeta}>{t('home.hero.approvedBy')}</p>
          </div>
        </div>

        {/* Supplier proformas, pulled out to the lower right */}
        <div className={`${styles.layer} ${styles.part} ${styles.quotes}`} style={layer(270, 238, 140)}>
          <span className={styles.docIcon} aria-hidden>
            <svg viewBox="0 0 24 24" width={16} height={16} fill="none">
              <path d="M7 3h7l5 5v13H7z M14 3v5h5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          </span>
          <p className={styles.partTitle}>{t('home.hero.quotesIn')}</p>
        </div>
      </div>

      <div ref={slotRef} className={styles.slot} data-journey="hero-slot">
        {slot}
      </div>
    </div>
  );
});

export default HeroScene;
