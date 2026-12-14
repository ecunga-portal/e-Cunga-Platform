import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './AboutBand.module.css';

/* A short About band on the home page; the full story lives on /about. */

export default function AboutBand() {
  const { t } = useI18n();

  return (
    <section id="about-us" className={styles.section} aria-labelledby="about-band-title">
      <div className={styles.inner}>
        <div className={styles.headCol}>
          <p className={styles.eyebrow}>{t('home.aboutBand.eyebrow')}</p>
          <h2 id="about-band-title" className={styles.title}>
            {t('home.aboutBand.title')}
          </h2>
          <p className={styles.location}>
            <svg viewBox="0 0 24 24" width={16} height={16} fill="none" aria-hidden>
              <path d="M12 21s-6-5.4-6-10a6 6 0 0 1 12 0c0 4.6-6 10-6 10z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              <circle cx="12" cy="11" r="2" stroke="currentColor" strokeWidth="1.8" />
            </svg>
            {t('aboutPage.location')}
          </p>
        </div>
        <div className={styles.bodyCol}>
          <p className={styles.copy}>{t('home.aboutP1')}</p>
          <p className={styles.copy}>{t('home.aboutP3')}</p>
          <Link to="/about" className={styles.link}>
            {t('home.aboutBand.link')} <span aria-hidden>→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
