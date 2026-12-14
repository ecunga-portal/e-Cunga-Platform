import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './ClosingCta.module.css';

/* The last call to action on the home page: a plum card above the (navy) footer. */

export default function ClosingCta() {
  const { t } = useI18n();

  return (
    <section className={styles.section} aria-labelledby="closing-cta-title">
      <div className={styles.card}>
        <h2 id="closing-cta-title" className={styles.title}>
          {t('home.cta.title')}
        </h2>
        <p className={styles.lead}>{t('home.cta.lead')}</p>
        <div className={styles.actions}>
          <Link to="/register" className={styles.btnLight}>
            {t('home.cta.primary')}
          </Link>
          <Link to="/contact" className={styles.btnGhost}>
            {t('home.cta.secondary')}
          </Link>
        </div>
      </div>
    </section>
  );
}
