import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { NavGlyph, type NavGlyphName } from '../site/NavGlyph.tsx';
import styles from './AudienceSection.module.css';

/*
 * The home page's fork: one card per audience, each opening its own page
 * (/facilities, /suppliers). The whole card is the link. The first card is
 * plum, so the band reads like the other sections that hold plum cards.
 */

const AUDIENCES: { key: 'facilities' | 'suppliers'; to: string; icon: NavGlyphName }[] = [
  { key: 'facilities', to: '/facilities', icon: 'health' },
  { key: 'suppliers', to: '/suppliers', icon: 'truck' },
];

export default function AudienceSection() {
  const { t } = useI18n();

  return (
    <section className={styles.section} aria-labelledby="audience-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <h2 id="audience-title" className={styles.title}>
            {t('home.audience.title')}
          </h2>
          <p className={styles.lead}>{t('home.audience.lead')}</p>
        </header>

        <ul className={styles.grid}>
          {AUDIENCES.map(({ key, to, icon }) => (
            <li key={key}>
              <Link to={to} className={styles.card}>
                <span className={styles.icon} aria-hidden>
                  <NavGlyph name={icon} />
                </span>
                <h3 className={styles.cardTitle}>{t(`home.audience.${key}Title`)}</h3>
                <p className={styles.cardBody}>{t(`home.audience.${key}Body`)}</p>
                <span className={styles.more}>
                  {t(`home.audience.${key}Link`)} <span aria-hidden>→</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
