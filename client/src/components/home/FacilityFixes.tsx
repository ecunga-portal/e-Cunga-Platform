import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './FacilityFixes.module.css';

/*
 * /facilities: each problem with buying supplies today next to how e-Cunga
 * fixes it, one row per problem (before on the left, after on the right;
 * stacked on phones). Only fixes the product really has.
 */

const ROWS = [
  { key: 'lost', icon: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4' },
  { key: 'stock', icon: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8' },
  { key: 'price', icon: 'M4 6h7v12H4zM13 10h7v8h-7zM7.5 10v4M16.5 13v2' },
  { key: 'trail', icon: 'M6 4h12v16l-3-2-3 2-3-2-3 2zM9 9h6M9 13h4' },
] as const;

export default function FacilityFixes() {
  const { t } = useI18n();

  return (
    <section className={styles.section} aria-labelledby="fixes-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <h2 id="fixes-title" className={styles.title}>
            {t('facilitiesPage.fixesTitle')}
          </h2>
          <p className={styles.lead}>{t('facilitiesPage.fixesLead')}</p>
        </header>

        <div className={styles.labels} aria-hidden>
          <span>{t('facilitiesPage.before')}</span>
          <span />
          <span>{t('facilitiesPage.after')}</span>
        </div>

        <ul className={styles.rows}>
          {ROWS.map(({ key, icon }) => (
            <li key={key} className={styles.row}>
              <div className={styles.before}>
                <span className={styles.icon} aria-hidden>
                  <svg viewBox="0 0 24 24" width={20} height={20} fill="none">
                    <path d={icon} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <h3 className={styles.cardTitle}>
                    <span className={styles.srOnly}>{t('facilitiesPage.before')}: </span>
                    {t(`home.problem.${key}Title`)}
                  </h3>
                  <p className={styles.cardBody}>{t(`home.problem.${key}Body`)}</p>
                </div>
              </div>

              <span className={styles.arrow} aria-hidden>
                <svg viewBox="0 0 24 24" width={20} height={20} fill="none">
                  <path d="M5 12h14m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>

              <div className={styles.after}>
                <span className={styles.check} aria-hidden>
                  <svg viewBox="0 0 20 20" width={16} height={16} fill="none">
                    <path d="m5 10.5 3.2 3L15 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <h3 className={styles.cardTitle}>
                    <span className={styles.srOnly}>{t('facilitiesPage.after')}: </span>
                    {t(`facilitiesPage.fix.${key}Title`)}
                  </h3>
                  <p className={styles.cardBody}>{t(`facilitiesPage.fix.${key}Body`)}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
