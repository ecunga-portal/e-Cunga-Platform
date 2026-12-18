import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import ScrollToTop from '../components/site/ScrollToTop.tsx';
import SiteFooter from '../components/site/SiteFooter.tsx';
import SiteHeader from '../components/site/SiteHeader.tsx';
import SiteHelpWidget from '../components/site/SiteHelpWidget.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import '../theme.css';
import styles from './MainLayout.module.css';

export default function MainLayout() {
  const { t } = useI18n();

  useEffect(() => {
    const desc = t('shell.seo.richDescription');
    const updateMeta = (name: string, content: string) => {
      let el = document.querySelector(`meta[name="${name}"]`) || document.querySelector(`meta[property="${name}"]`);
      if (el) el.setAttribute('content', content);
    };
    updateMeta('description', desc);
    updateMeta('og:description', desc);
    updateMeta('twitter:description', desc);
  }, [t]);

  return (
    <div className={styles.page}>
      <ScrollToTop />
      <SiteHeader />

      <main className={styles.main}>
        <Outlet />
      </main>

      <SiteFooter />
      <SiteHelpWidget />
    </div>
  );
}
