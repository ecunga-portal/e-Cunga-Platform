import { useI18n } from '../../i18n/I18nContext.tsx';
import { NavGlyph, type NavGlyphName } from '../site/NavGlyph.tsx';
import styles from './SectorSection.module.css';

/*
 * Sectors: one card per sector. The product is the same for all of them, so
 * there are no per-sector pages. On desktop the travelling requisition glides
 * along the track above the cards; the card it is over gets `data-current`.
 */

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

        <div className={styles.track} data-journey="sector-track" aria-hidden />

        <ul className={styles.grid}>
          {SECTORS.map((sector) => (
            <li key={sector.id} className={styles.card} data-journey-sector={sector.id}>
              <span className={styles.icon}>
                <NavGlyph name={sector.icon} />
              </span>
              <h3 className={styles.cardTitle}>{t(`home.card${sector.card}Title`)}</h3>
              <p className={styles.cardBody}>{t(`home.card${sector.card}Body`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
