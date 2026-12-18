import { useI18n } from '../../i18n/I18nContext.tsx';
import { NavGlyph, type NavGlyphName } from '../site/NavGlyph.tsx';
import styles from './SectorSection.module.css';

/*
 * Sectors: one card per sector. The product is the same for all of them, so
 * there are no per-sector pages. On desktop a slim REQ-0142 chip glides along
 * the track above the cards, its requester changing with each one; the card
 * it is over gets `data-current`, and the last card takes it in. usePageJourney
 * drives it through `--x`, `--show`, `--absorb` and `data-sector` on the chip.
 */

const SECTORS: { id: string; card: string; icon: NavGlyphName; requester: string }[] = [
  { id: 'healthcare', card: 'Health', icon: 'health', requester: 'byHealth' },
  { id: 'hotel', card: 'Hotel', icon: 'hotel', requester: 'byHotel' },
  { id: 'retail', card: 'Retail', icon: 'retail', requester: 'byRetail' },
  { id: 'gov', card: 'Public', icon: 'institution', requester: 'byPublic' },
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

        <div className={styles.track} aria-hidden>
          <span className={styles.chip} data-journey="sector-chip">
            <span className={styles.chipDot} />
            <span className={styles.chipId}>REQ-0142</span>
            {/* Every label is laid out in the same cell, so the chip keeps one width; only the current one shows */}
            <span className={styles.chipLabels}>
              {SECTORS.map((sector, i) => (
                <span key={sector.id} className={styles.chipLabel} data-i={i}>
                  {t(`home.journey.${sector.requester}`)}
                </span>
              ))}
            </span>
          </span>
        </div>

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
