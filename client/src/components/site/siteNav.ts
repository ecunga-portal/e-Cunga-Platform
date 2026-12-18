/*
 * The public site's links. The site is one landing page: every header link
 * scrolls to one of its sections (and highlights while that section is in
 * view). The footer repeats them as a sitemap, plus the few real pages.
 * Labels are marketing.nav.<key>.
 */

export interface NavLinkItem {
  key: string;
  /** A path, or `/#id` for a landing-page section (scrolls there). */
  to: string;
}

export interface NavColumn {
  key: string;
  items: NavLinkItem[];
}

const HOW_IT_WORKS: NavLinkItem = { key: 'howItWorks', to: '/#how-it-works' };
const FEATURES: NavLinkItem = { key: 'features', to: '/#features' };
const PRICING: NavLinkItem = { key: 'pricing', to: '/#pricing' };
const FAQ: NavLinkItem = { key: 'faq', to: '/#faq' };
const CONTACT: NavLinkItem = { key: 'contact', to: '/#contact' };

export const HEADER_LINKS: NavLinkItem[] = [HOW_IT_WORKS, FEATURES, PRICING, FAQ, CONTACT];

/** Section id of a `/#id` link. */
export const sectionId = (link: NavLinkItem) => link.to.split('#')[1] ?? '';

export const FOOTER_COLUMNS: NavColumn[] = [
  {
    key: 'product',
    items: [HOW_IT_WORKS, FEATURES, { key: 'suppliers', to: '/#for-suppliers' }, PRICING],
  },
  {
    key: 'company',
    items: [{ key: 'about', to: '/about' }, CONTACT, FAQ],
  },
];
