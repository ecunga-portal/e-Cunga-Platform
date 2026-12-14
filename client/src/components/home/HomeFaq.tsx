import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './HomeFaq.module.css';

/* Home FAQ: native <details> disclosures, so they work without script and with the keyboard. */

const QUESTIONS = [1, 2, 3, 4, 5, 6] as const;

export default function HomeFaq() {
  const { t } = useI18n();

  return (
    <section id="faq" className={styles.section} aria-labelledby="faq-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>{t('home.faq.eyebrow')}</p>
          <h2 id="faq-title" className={styles.title}>
            {t('home.faq.title')}
          </h2>
          <p className={styles.lead}>
            {t('home.faq.lead')}{' '}
            <Link to="/contact" className={styles.link}>
              {t('home.faq.contact')}
            </Link>
          </p>
        </header>

        <div className={styles.list}>
          {QUESTIONS.map((n) => (
            <details key={n} className={styles.item}>
              <summary className={styles.question}>
                {t(`home.faq.q${n}`)}
                <svg className={styles.chevron} viewBox="0 0 20 20" width={20} height={20} fill="none" aria-hidden>
                  <path d="m5 8 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </summary>
              <p className={styles.answer}>{t(`home.faq.a${n}`)}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
