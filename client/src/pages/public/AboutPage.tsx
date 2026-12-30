import { Link } from 'react-router-dom';
import { NavGlyph, type NavGlyphName } from '../../components/site/NavGlyph.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import AboutTeam from './AboutTeam.tsx';
import styles from './AboutPage.module.css';

/*
 * /about: who eCunga is, why it exists, and who it serves.
 * All copy comes from what the company already says about itself
 * (the home page's About text); no invented numbers or customers.
 * The team section (AboutTeam) lists real people from teamMembers.ts only.
 * The "who we serve" cards lead to /facilities and /suppliers, and the page
 * closes quietly on white (no card), unlike the other pages' closings.
 */

const GOALS: { key: string; icon: NavGlyphName }[] = [
  { key: 'Transparency', icon: 'info' },
  { key: 'Simple', icon: 'flow' },
  { key: 'Reliable', icon: 'health' },
];

export default function AboutPage() {
  const { t } = useI18n();

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.inner}>
          <h1 className={styles.title}>{t('aboutPage.title')}</h1>
          <p className={styles.lead}>{t('aboutPage.lead')}</p>
          <p className={styles.location}>
            <svg viewBox="0 0 24 24" width={16} height={16} fill="none" aria-hidden>
              <path d="M12 20s6-4.9 6-10a6 6 0 1 0-12 0c0 5.1 6 10 6 10Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              <circle cx="12" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.8" />
            </svg>
            {t('aboutPage.location')}
          </p>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="about-story">
        <div className={`${styles.inner} ${styles.story}`}>
          <header className={styles.storyHead}>
            <h2 id="about-story" className={styles.h2}>
              {t('aboutPage.storyTitle')}
            </h2>
          </header>
          <div className={styles.storyBody}>
            <p className={styles.reveal}>{t('aboutPage.storyP1')}</p>
            <p className={styles.reveal}>{t('aboutPage.storyP2')}</p>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionWarm}`} aria-labelledby="about-goals">
        <div className={styles.inner}>
          <header className={styles.sectionHead}>
            <h2 id="about-goals" className={styles.h2}>
              {t('aboutPage.goalsTitle')}
            </h2>
          </header>
          <ul className={styles.goals}>
            {GOALS.map((g) => (
              <li key={g.key} className={`${styles.goal} ${styles.reveal}`}>
                <span className={styles.goalIcon}>
                  <NavGlyph name={g.icon} />
                </span>
                <h3 className={styles.h3}>{t(`aboutPage.goal${g.key}Title`)}</h3>
                <p className={styles.muted}>{t(`aboutPage.goal${g.key}Body`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="about-who">
        <div className={styles.inner}>
          <header className={styles.sectionHead}>
            <h2 id="about-who" className={styles.h2}>
              {t('aboutPage.whoTitle')}
            </h2>
          </header>
          <div className={styles.who}>
            <article className={`${styles.whoCard} ${styles.reveal}`}>
              <span className={styles.goalIcon}>
                <NavGlyph name="institution" />
              </span>
              <h3 className={styles.h3}>{t('aboutPage.whoOrgTitle')}</h3>
              <p className={styles.muted}>{t('aboutPage.whoOrgBody')}</p>
              <Link to="/facilities" className={styles.textLink}>
                {t('home.audience.facilitiesLink')} <span aria-hidden>→</span>
              </Link>
            </article>
            <article className={`${styles.whoCard} ${styles.reveal}`}>
              <span className={styles.goalIcon}>
                <NavGlyph name="retail" />
              </span>
              <h3 className={styles.h3}>{t('aboutPage.whoSupplierTitle')}</h3>
              <p className={styles.muted}>{t('aboutPage.whoSupplierBody')}</p>
              <Link to="/suppliers" className={styles.textLink}>
                {t('home.audience.suppliersLink')} <span aria-hidden>→</span>
              </Link>
            </article>
          </div>
        </div>
      </section>

      <AboutTeam />

      <section className={styles.ctaBand} aria-labelledby="about-cta">
        <div className={`${styles.inner} ${styles.ctaInner}`}>
          <h2 id="about-cta" className={styles.ctaTitle}>
            {t('aboutPage.ctaTitle')}
          </h2>
          <p className={styles.ctaBody}>{t('aboutPage.ctaBody')}</p>
          <div className={styles.ctaActions}>
            <Link to="/contact?topic=demo" className={styles.btnPrimary}>
              {t('aboutPage.ctaPrimary')}
            </Link>
            <Link to="/register" className={styles.ctaLink}>
              {t('aboutPage.ctaSecondary')} <span aria-hidden>→</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
