import { useI18n } from '../../i18n/I18nContext.tsx';
import HashSectionLink from '../site/HashSectionLink.tsx';
import styles from './ProblemSection.module.css';

/*
 * "The problem": what buying supplies looks like without e-Cunga, just before
 * How it works shows the fix. On desktop the content keeps to the left column;
 * the right column is the lane the requisition card flies down (`lane`).
 */

const PROBLEMS = [
  { key: 'lost', icon: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4' },
  { key: 'stock', icon: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8' },
  { key: 'price', icon: 'M4 6h7v12H4zM13 10h7v8h-7zM7.5 10v4M16.5 13v2' },
  { key: 'trail', icon: 'M6 4h12v16l-3-2-3 2-3-2-3 2zM9 9h6M9 13h4' },
] as const;

export default function ProblemSection({ lane }: { lane: boolean }) {
  const { t } = useI18n();

  return (
    <section className={styles.section} aria-labelledby="problem-title" data-lane={lane}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>{t('home.problem.eyebrow')}</p>
          <h2 id="problem-title" className={styles.title}>
            {t('home.problem.title')}
          </h2>
          <p className={styles.lead}>{t('home.problem.lead')}</p>
        </header>

        <ul className={styles.list}>
          {PROBLEMS.map(({ key, icon }) => (
            <li key={key} className={styles.item}>
              <span className={styles.icon} aria-hidden>
                <svg viewBox="0 0 24 24" width={20} height={20} fill="none">
                  <path d={icon} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <div>
                <h3 className={styles.itemTitle}>{t(`home.problem.${key}Title`)}</h3>
                <p className={styles.itemBody}>{t(`home.problem.${key}Body`)}</p>
              </div>
            </li>
          ))}
        </ul>

        <HashSectionLink to="/#how-it-works" className={styles.link}>
          {t('home.problem.link')} <span aria-hidden>↓</span>
        </HashSectionLink>
      </div>
    </section>
  );
}
