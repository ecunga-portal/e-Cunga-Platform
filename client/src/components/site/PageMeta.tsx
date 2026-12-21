import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';

/*
 * Keeps the document's title, description, canonical link and robots tag in
 * step with the route, for search engines that run JavaScript (Google, Bing).
 * Link previews (WhatsApp, LinkedIn, Slack…) don't run it: they read the
 * Open Graph tags in index.html, which describe the landing page.
 *
 * Public pages get their own title and description. One-time and private
 * screens (password reset, activation, sign-up steps, dashboards) are noindex.
 */

const SITE_URL = 'https://ecunga.com';

type PageKey = 'home' | 'facilities' | 'suppliers' | 'pricing' | 'about' | 'contact' | 'privacy' | 'terms' | 'cookies' | 'security' | 'login' | 'register';

const PAGES: Record<string, PageKey> = {
  '/': 'home',
  '/facilities': 'facilities',
  '/suppliers': 'suppliers',
  '/pricing': 'pricing',
  '/about': 'about',
  '/contact': 'contact',
  '/privacy': 'privacy',
  '/terms': 'terms',
  '/cookies': 'cookies',
  '/security': 'security',
  '/login': 'login',
  '/register': 'register',
};

function setMeta(name: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.name = name;
    document.head.appendChild(tag);
  }
  tag.content = content;
}

function setCanonical(href: string | null) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!href) {
    link?.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = href;
}

export default function PageMeta() {
  const { t } = useI18n();
  const { pathname } = useLocation();

  useEffect(() => {
    const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    const page = PAGES[path];

    if (page) {
      document.title = page === 'home' ? t('seo.home.title') : `${t(`seo.${page}.title`)} - e-Cunga`;
      setMeta('description', t(`seo.${page}.description`));
      setMeta('robots', 'index, follow');
      setCanonical(`${SITE_URL}${path === '/' ? '/' : path}`);
    } else {
      document.title = t('seo.home.title');
      setMeta('description', t('seo.home.description'));
      setMeta('robots', 'noindex, nofollow');
      setCanonical(null);
    }
  }, [pathname, t]);

  return null;
}
