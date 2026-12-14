import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { NavGlyph, type NavGlyphName } from '../site/NavGlyph.tsx';
import styles from './SectorSection.module.css';

/* Sectors: one card per sector, each linking to its /ecosystem/:id page. */

const SECTORS: { id: string; card: string; icon: NavGlyphName }[] = [
  { id: 'healthcare', card: 'Health', icon: 'health' },
  { id: 'hotel', card: 'Hotel', icon: 'hotel' },
  { id: 'retail', card: 'Retail', icon: 'retail' },
  { id: 'gov', card: 'Public', icon: 'institution' },
];

export default function SectorSection() {
  const { t } = useI18n();

  return (
    <section id="sectors" className={styles.section} aria-labelledby="sectors-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>{t('home.sectors.eyebrow')}</p>
          <h2 id="sectors-title" className={styles.title}>
            {t('home.sectors.title')}
          </h2>
          <p className={styles.lead}>{t('home.sectors.lead')}</p>
        </header>

        <ul className={styles.grid}>
          {SECTORS.map((sector) => (
            <li key={sector.id}>
              <Link to={`/ecosystem/${sector.id}`} className={styles.card}>
                <span className={styles.icon}>
                  <NavGlyph name={sector.icon} />
                </span>
                <h3 className={styles.cardTitle}>{t(`home.card${sector.card}Title`)}</h3>
                <p className={styles.cardBody}>{t(`home.card${sector.card}Body`)}</p>
                <span className={styles.more}>
                  {t('home.sectors.more')} <span aria-hidden>→</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
