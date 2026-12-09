import { Outlet, Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext.tsx';
import AuthHeroSocial from '../components/AuthHeroSocial.tsx';
import { EcungaWordmarkLight } from '../components/EcungaLogo.tsx';
import HelpWidget from '../components/HelpWidget.tsx';
import { GlobalFlashBanner } from '../context/FlashContext.tsx';
import '../theme.css';
import styles from './SplitAuthLayout.module.css';

export default function SplitAuthLayout() {
  const { t } = useI18n();

  return (
    <div className={styles.page}>
      <GlobalFlashBanner />
      <div className={styles.shell} role="presentation">
        <div className={styles.hero}>
          <div className={styles.heroInner}>
            <header className={styles.heroTop}>
              <Link to="/" className={styles.heroBrand} aria-label="e-Cunga Portal home">
                <EcungaWordmarkLight />
              </Link>
              <p className={styles.heroTagline}>{t('auth.layoutSplitTagline')}</p>
            </header>
            <footer className={styles.heroBottom}>
              <AuthHeroSocial railClass={styles.socialRail} linkClass={styles.socialLink} />
              <h1 className={styles.heroTitle}>Bill, request, report,<br />approve, supplier connection<br />in your workplace</h1>
              <div className={styles.proofRow} aria-hidden>
                <div className={styles.proofAvatars}>
                  <span className={styles.proofAvatar} />
                  <span className={styles.proofAvatar} />
                </div>
                <p className={styles.proofText}>{t('auth.layoutSplitProof')}</p>
              </div>
            </footer>
          </div>
        </div>
        <div className={styles.formPane}>
          <div className={styles.formInner}>
            <Outlet />
          </div>
        </div>
      </div>
      <HelpWidget />
    </div>
  );
}
