import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './HomeFaq.module.css';

/*
 * The FAQ, on the home page only: native <details> disclosures, so they work
 * without script and with the keyboard. An answer that belongs to another page
 * stays short and links there for the rest (`more`).
 */

const QUESTIONS: { n: number; more?: string }[] = [
  { n: 1 },
  { n: 2 },
  { n: 3 },
  { n: 4, more: '/suppliers' },
  { n: 5, more: '/pricing' },
  { n: 6 },
];

export default function HomeFaq() {
  const { t } = useI18n();

  return (
    <section id="faq" className={styles.section} aria-labelledby="faq-title">
      <div className={styles.inner}>
        <header className={styles.head}>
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
          {QUESTIONS.map(({ n, more }) => (
            <details key={n} className={styles.item}>
              <summary className={styles.question}>
                {t(`home.faq.q${n}`)}
                <svg className={styles.chevron} viewBox="0 0 20 20" width={20} height={20} fill="none" aria-hidden>
                  <path d="m5 8 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </summary>
              <div className={styles.answer}>
                <p>{t(`home.faq.a${n}`)}</p>
                {more ? (
                  <Link to={more} className={styles.more}>
                    {t(`home.faq.more${n}`)} <span aria-hidden>→</span>
                  </Link>
                ) : null}
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
