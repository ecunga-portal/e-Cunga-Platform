import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './PricingHelp.module.css';

/*
 * /pricing closes with a slim help bar right under the plans, not a big
 * call-to-action block: the plan cards already carry the sign-up buttons.
 */

export default function PricingHelp() {
  const { t } = useI18n();

  return (
    <section className={styles.section} aria-labelledby="pricing-help-title">
      <div className={styles.bar}>
        <span className={styles.icon} aria-hidden>
          <svg
            viewBox="0 0 24 24"
            width={22}
            height={22}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 5.5h16v10H9l-5 4v-14Z" />
            <path d="M9.5 9.2a2.5 2.5 0 1 1 3.2 2.4c-.5.2-.7.6-.7 1.1M12 14.2v.1" />
          </svg>
        </span>
        <div className={styles.copy}>
          <h2 id="pricing-help-title" className={styles.title}>
            {t('pricingPage.helpTitle')}
          </h2>
          <p className={styles.body}>{t('pricingPage.helpBody')}</p>
        </div>
        <div className={styles.actions}>
          <Link to="/contact" className={styles.outline}>
            {t('pricingPage.helpTalk')}
          </Link>
          <Link to="/contact?topic=demo" className={styles.link}>
            {t('pricingPage.helpDemo')} <span aria-hidden>→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
