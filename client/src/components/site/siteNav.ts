/*
 * The public site's links. The home page is the product overview (reached from
 * the logo, so it has no header link); every header link opens its own page,
 * one per audience or question: Facilities, Suppliers, Pricing, About us,
 * Contact. The footer repeats them as a sitemap, plus a few home sections.
 * Labels are marketing.nav.<key>.
 */

export interface NavLinkItem {
  key: string;
  /** A path, or `/#id` for a home-page section (scrolls there). */
  to: string;
}

export interface NavColumn {
  key: string;
  items: NavLinkItem[];
}

const FACILITIES: NavLinkItem = { key: 'facilities', to: '/facilities' };
const SUPPLIERS: NavLinkItem = { key: 'suppliers', to: '/suppliers' };
const PRICING: NavLinkItem = { key: 'pricing', to: '/pricing' };
const ABOUT: NavLinkItem = { key: 'about', to: '/about' };
const CONTACT: NavLinkItem = { key: 'contact', to: '/contact' };

export const HEADER_LINKS: NavLinkItem[] = [FACILITIES, SUPPLIERS, PRICING, ABOUT, CONTACT];

/** The header link for the page at `pathname`, if any. */
export const activeHeaderLink = (pathname: string) =>
  HEADER_LINKS.find((link) => pathname === link.to || pathname.startsWith(`${link.to}/`)) ?? null;

export const FOOTER_COLUMNS: NavColumn[] = [
  {
    key: 'product',
    items: [
      { key: 'howItWorks', to: '/#how-it-works' },
      { key: 'features', to: '/#features' },
      FACILITIES,
      SUPPLIERS,
      PRICING,
    ],
  },
  {
    key: 'company',
    items: [ABOUT, CONTACT, { key: 'faq', to: '/#faq' }],
  },
];
