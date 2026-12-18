import { Link } from 'react-router-dom';
import { NavGlyph, type NavGlyphName } from '../../components/site/NavGlyph.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './AboutPage.module.css';

/*
 * /about: who e-Cunga is, why it exists, and who it serves.
 * All copy comes from what the company already says about itself
 * (the home page's About text); no invented numbers, team or customers.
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
          <p className={styles.eyebrow}>{t('aboutPage.eyebrow')}</p>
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
            <p className={styles.eyebrow}>{t('aboutPage.storyEyebrow')}</p>
            <h2 id="about-story" className={styles.h2}>
              {t('aboutPage.storyTitle')}
            </h2>
          </header>
          <div className={styles.storyBody}>
            <p className={styles.reveal}>{t('home.aboutP1')}</p>
            <p className={styles.reveal}>{t('home.aboutP2')}</p>
            <p className={styles.reveal}>{t('home.aboutP3')}</p>
            <p className={styles.reveal}>{t('home.aboutP4')}</p>
          </div>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionWarm}`} aria-labelledby="about-goals">
        <div className={styles.inner}>
          <header className={styles.sectionHead}>
            <p className={styles.eyebrow}>{t('aboutPage.goalsEyebrow')}</p>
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
            <p className={styles.eyebrow}>{t('aboutPage.whoEyebrow')}</p>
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
              <Link to="/register" className={styles.textLink}>
                {t('aboutPage.whoOrgCta')} <span aria-hidden>→</span>
              </Link>
            </article>
            <article className={`${styles.whoCard} ${styles.reveal}`}>
              <span className={styles.goalIcon}>
                <NavGlyph name="retail" />
              </span>
              <h3 className={styles.h3}>{t('aboutPage.whoSupplierTitle')}</h3>
              <p className={styles.muted}>{t('aboutPage.whoSupplierBody')}</p>
              <Link to="/register?as=supplier" className={styles.textLink}>
                {t('aboutPage.whoSupplierCta')} <span aria-hidden>→</span>
              </Link>
            </article>
          </div>
        </div>
      </section>

      <section className={styles.ctaBand} aria-labelledby="about-cta">
        <div className={`${styles.inner} ${styles.ctaInner}`}>
          <h2 id="about-cta" className={styles.ctaTitle}>
            {t('aboutPage.ctaTitle')}
          </h2>
          <p className={styles.ctaBody}>{t('aboutPage.ctaBody')}</p>
          <div className={styles.ctaActions}>
            <Link to="/contact?topic=demo" className={styles.btnLight}>
              {t('aboutPage.ctaPrimary')}
            </Link>
            <Link to="/register" className={styles.btnGhost}>
              {t('aboutPage.ctaSecondary')}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
