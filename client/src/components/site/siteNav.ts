import type { NavGlyphName } from './NavGlyph.tsx';

/*
 * The public site's menus, shared by the header (dropdowns and mobile sheet)
 * and the footer (link columns), so the two always list the same pages.
 * Labels are marketing.nav.<key> unless labelKey says otherwise.
 */

export interface NavLinkItem {
  key: string;
  to: string;
  icon: NavGlyphName;
  /** Translation key for the label, when it isn't marketing.nav.<key>. */
  labelKey?: string;
  /** Home-page section id: the link scrolls there and is highlighted while it's in view. */
  section?: string;
}

export interface NavMenu {
  key: string;
  heading?: string;
  wide?: boolean;
  items: NavLinkItem[];
  /** One link set apart under the list (e.g. For suppliers under the sectors). */
  footer?: NavLinkItem;
}

export const PRODUCT: NavMenu = {
  key: 'product',
  items: [
    { key: 'howItWorks', to: '/#how-it-works', icon: 'flow', section: 'how-it-works' },
    { key: 'features', to: '/#stock', icon: 'grid', section: 'stock' },
    { key: 'roles', to: '/#roles', icon: 'users', section: 'roles' },
  ],
};

export const SOLUTIONS: NavMenu = {
  key: 'solutions',
  heading: 'bySector',
  wide: true,
  items: [
    { key: 'healthcare', to: '/ecosystem/healthcare', icon: 'health', labelKey: 'home.cardHealthTitle' },
    { key: 'hotel', to: '/ecosystem/hotel', icon: 'hotel', labelKey: 'home.cardHotelTitle' },
    { key: 'retail', to: '/ecosystem/retail', icon: 'retail', labelKey: 'home.cardRetailTitle' },
    { key: 'gov', to: '/ecosystem/gov', icon: 'institution', labelKey: 'home.cardPublicTitle' },
  ],
  footer: { key: 'suppliers', to: '/#for-suppliers', icon: 'truck', section: 'for-suppliers' },
};

export const COMPANY: NavMenu = {
  key: 'company',
  items: [
    { key: 'about', to: '/about', icon: 'info' },
    { key: 'contact', to: '/contact', icon: 'chat' },
    { key: 'faq', to: '/#faq', icon: 'help', section: 'faq' },
  ],
};
