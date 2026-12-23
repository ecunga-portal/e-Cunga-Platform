import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './FacilityHeroArt.module.css';

/*
 * The /facilities hero illustration: a facility's stock overview, with stock
 * levels, a low-stock and an expiry alert, and a floating chip for the restock
 * request the low row raised. Different from the home hero (the requisition
 * card), and it shows what a facility keeps an eye on. Decorative; the data is
 * illustrative.
 */

const ROWS = [
  { name: 'home.bento.artGloves', level: 'high', status: 'ok' },
  { name: 'home.hero.lowStockItem', level: 'low', status: 'low' },
  { name: 'home.bento.artExpiryItem', level: 'mid', status: 'expiry' },
  { name: 'home.bento.artGauze', level: 'mid', status: 'ok' },
] as const;

const STATUS = {
  ok: { key: 'home.bento.artInStock', tone: styles.success },
  low: { key: 'home.hero.lowStock', tone: styles.warning },
  expiry: { key: 'home.bento.artExpiresSoon', tone: styles.danger },
};

export default function FacilityHeroArt() {
  const { t } = useI18n();

  return (
    <div className={styles.art}>
      <div className={styles.panel}>
        <div className={styles.head}>
          <p className={styles.title}>{t('facilitiesPage.art.title')}</p>
          <span className={styles.alerts}>
            <span className={styles.alertDot} />
            {t('facilitiesPage.art.alerts')}
          </span>
        </div>
        <ul className={styles.rows}>
          {ROWS.map((row) => (
            <li key={row.name} className={styles.row} data-status={row.status}>
              <span className={styles.name}>{t(row.name)}</span>
              <span className={styles.meter}>
                <span className={styles.fill} data-level={row.level} />
              </span>
              <span className={`${styles.pill} ${STATUS[row.status].tone}`}>{t(STATUS[row.status].key)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.chip}>
        <span className={styles.chipIcon}>
          <svg viewBox="0 0 20 20" width={14} height={14} fill="none">
            <path d="m5 10.5 3.2 3L15 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span>
          <span className={styles.chipCode}>REQ-0143</span> · {t('facilitiesPage.art.restock')}
        </span>
      </div>
    </div>
  );
}
