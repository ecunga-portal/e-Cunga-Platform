import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import BrandLockup from './BrandLockup.tsx';
import HomeTopLink from './HomeTopLink.tsx';
import NavItemLink from './NavItemLink.tsx';
import { NavGlyph } from './NavGlyph.tsx';
import { COMPANY, PRODUCT, SOLUTIONS, type NavLinkItem, type NavMenu } from './siteNav.ts';
import styles from './SiteHeader.module.css';

/*
 * Public-site header: a floating glass bar with Product ▾ · Solutions ▾ ·
 * Pricing · Company ▾, a language toggle, "Sign in" and one "Get started".
 * - Menus open on hover or click; arrows, Escape and Tab work from the keyboard.
 * - On the home page the entry for the section in view is highlighted.
 * - A plum pill slides to the hovered or active entry.
 * - The bar tightens and gains a shadow once the page scrolls.
 * - Below 1024px everything moves into a drop-down sheet, grouped by menu.
 */

type NavEntry = { kind: 'menu'; menu: NavMenu } | { kind: 'link'; key: string; to: string };

const NAV: NavEntry[] = [
  { kind: 'menu', menu: PRODUCT },
  { kind: 'menu', menu: SOLUTIONS },
  { kind: 'link', key: 'pricing', to: '/pricing' },
  { kind: 'menu', menu: COMPANY },
];

const SECTION_IDS = ['how-it-works', 'stock', 'roles', 'sectors', 'for-suppliers', 'faq'];

function entryKey(entry: NavEntry) {
  return entry.kind === 'menu' ? entry.menu.key : entry.key;
}

/** Which top-level entry is "current" for this page / section. */
function activeEntry(pathname: string, section: string | null): string | null {
  if (pathname === '/') {
    if (section === 'how-it-works' || section === 'stock' || section === 'roles') return 'product';
    if (section === 'sectors' || section === 'for-suppliers') return 'solutions';
    if (section === 'faq') return 'company';
    return null;
  }
  if (pathname.startsWith('/ecosystem')) return 'solutions';
  if (pathname.startsWith('/pricing')) return 'pricing';
  if (pathname.startsWith('/about') || pathname.startsWith('/contact')) return 'company';
  return null;
}

function Chevron() {
  return (
    <svg className={styles.chevron} viewBox="0 0 16 16" width={14} height={14} fill="none" aria-hidden>
      <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LanguageToggle() {
  const { language, setLanguage, t } = useI18n();
  const options = [
    { id: 'eng', short: 'EN', name: t('marketing.nav.english') },
    { id: 'kiny', short: 'RW', name: t('marketing.nav.kinyarwanda') },
  ];
  return (
    <div className={styles.lang} role="group" aria-label={t('marketing.nav.language')}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          className={language === o.id ? `${styles.langBtn} ${styles.langBtnOn}` : styles.langBtn}
          aria-pressed={language === o.id}
          title={o.name}
          onClick={() => setLanguage(o.id)}
        >
          <span aria-hidden>{o.short}</span>
          <span className={styles.srOnly}>{o.name}</span>
        </button>
      ))}
    </div>
  );
}

export default function SiteHeader() {
  const { t } = useI18n();
  const { pathname, key: locationKey } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [section, setSection] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const sheetBtnRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef(0);

  const activeKey = activeEntry(pathname, section);
  const label = (item: NavLinkItem) => t(item.labelKey ?? `marketing.nav.${item.key}`);

  // Scroll state: tighten the bar, and on the home page track which section is in view.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 8);
      if (pathname !== '/') {
        setSection(null);
        return;
      }
      const line = window.innerHeight * 0.35;
      let current: string | null = null;
      for (const id of SECTION_IDS) {
        const rect = document.getElementById(id)?.getBoundingClientRect();
        if (rect && rect.top <= line && rect.bottom > line) current = id;
      }
      setSection(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [pathname]);

  // ---------- Sliding pill ----------
  const movePill = useCallback((target: HTMLElement | null) => {
    const pill = pillRef.current;
    if (!pill) return;
    if (!target) {
      pill.dataset.visible = 'false';
      return;
    }
    // Measured against the nav (the pill's container); menu triggers sit in positioned <li>s.
    const left = target.getBoundingClientRect().left - (navRef.current?.getBoundingClientRect().left ?? 0);
    pill.style.width = `${target.offsetWidth}px`;
    pill.style.transform = `translateX(${left}px)`;
    pill.dataset.visible = 'true';
  }, []);

  const entryEl = useCallback(
    (key: string | null) => (key ? navRef.current?.querySelector<HTMLElement>(`[data-nav="${key}"]`) ?? null : null),
    []
  );

  useLayoutEffect(() => {
    const place = () => movePill(entryEl(openMenu ?? activeKey));
    place();
    // Entries move when the window (or the font) changes size.
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [openMenu, activeKey, entryEl, movePill, t]);

  // ---------- Desktop menus ----------
  const open = (key: string) => {
    window.clearTimeout(closeTimer.current);
    setOpenMenu(key);
  };
  const closeSoon = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpenMenu(null), 140);
  };
  const closeMenus = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    setOpenMenu(null);
  }, []);

  useEffect(() => {
    if (!openMenu) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      entryEl(openMenu)?.focus();
      closeMenus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) closeMenus();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [openMenu, closeMenus, entryEl]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const focusItems = (menuKey: string, which: 'first' | 'last') => {
    requestAnimationFrame(() => {
      const items = document.querySelectorAll<HTMLElement>(`#menu-${menuKey} a`);
      (which === 'first' ? items[0] : items[items.length - 1])?.focus();
    });
  };

  const onTriggerKey = (e: ReactKeyboardEvent, menuKey: string) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      open(menuKey);
      focusItems(menuKey, e.key === 'ArrowDown' ? 'first' : 'last');
    }
  };

  const onPanelKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('a'));
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  // ---------- Mobile sheet ----------
  useEffect(() => {
    setSheetOpen(false);
    closeMenus();
  }, [locationKey, closeMenus]);

  useEffect(() => {
    if (!sheetOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSheetOpen(false);
        sheetBtnRef.current?.focus();
      }
    };
    const mq = window.matchMedia('(min-width: 1024px)');
    const onWide = () => mq.matches && setSheetOpen(false);
    document.addEventListener('keydown', onKey);
    mq.addEventListener('change', onWide);
    document.documentElement.dataset.siteMenuOpen = 'true';
    return () => {
      document.removeEventListener('keydown', onKey);
      mq.removeEventListener('change', onWide);
      delete document.documentElement.dataset.siteMenuOpen;
    };
  }, [sheetOpen]);

  const closeSheet = () => setSheetOpen(false);

  const panelLink = (item: NavLinkItem) => (
    <NavItemLink item={item} className={styles.panelLink} onClick={closeMenus}>
      <span className={styles.panelIcon}>
        <NavGlyph name={item.icon} />
      </span>
      <span className={styles.panelText}>
        <span className={styles.panelTitle}>{label(item)}</span>
        <span className={styles.panelDesc}>{t(`marketing.nav.${item.key}Desc`)}</span>
      </span>
    </NavItemLink>
  );

  const entryClass = (key: string) =>
    activeKey === key || openMenu === key ? `${styles.link} ${styles.linkActive}` : styles.link;

  return (
    <header className={styles.header} data-scrolled={scrolled || sheetOpen} data-open={sheetOpen}>
      <div className={styles.bar}>
        <HomeTopLink className={styles.logo} aria-label={t('marketing.nav.homeAria')}>
          <BrandLockup size="lg" />
        </HomeTopLink>

        <nav ref={navRef} className={styles.nav} aria-label={t('marketing.nav.primaryAria')}>
          <span ref={pillRef} className={styles.pill} aria-hidden data-visible="false" />
          <ul className={styles.links} onMouseLeave={() => !openMenu && movePill(entryEl(activeKey))}>
            {NAV.map((entry) => {
              const key = entryKey(entry);
              if (entry.kind === 'link') {
                return (
                  <li key={key} onMouseEnter={(e) => movePill(e.currentTarget.firstElementChild as HTMLElement)}>
                    <Link to={entry.to} className={entryClass(key)} data-nav={key}>
                      {t(`marketing.nav.${key}`)}
                    </Link>
                  </li>
                );
              }
              const { menu } = entry;
              const isOpen = openMenu === key;
              return (
                <li
                  key={key}
                  className={styles.menuItem}
                  onMouseEnter={() => open(key)}
                  onMouseLeave={closeSoon}
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) closeMenus();
                  }}
                >
                  <button
                    type="button"
                    className={entryClass(key)}
                    data-nav={key}
                    aria-expanded={isOpen}
                    aria-controls={`menu-${key}`}
                    onClick={() => (isOpen ? closeMenus() : open(key))}
                    onKeyDown={(e) => onTriggerKey(e, key)}
                  >
                    {t(`marketing.nav.${key}`)}
                    <Chevron />
                  </button>
                  <div
                    id={`menu-${key}`}
                    className={menu.wide ? `${styles.panel} ${styles.panelWide}` : styles.panel}
                    hidden={!isOpen}
                    onKeyDown={onPanelKey}
                  >
                    {menu.heading ? <p className={styles.panelHeading}>{t(`marketing.nav.${menu.heading}`)}</p> : null}
                    <ul className={styles.panelList}>
                      {menu.items.map((item) => (
                        <li key={item.key}>{panelLink(item)}</li>
                      ))}
                    </ul>
                    {menu.footer ? <div className={styles.panelFooter}>{panelLink(menu.footer)}</div> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className={styles.actions}>
          <LanguageToggle />
          <Link to="/login" className={styles.signIn}>
            {t('marketing.signIn')}
          </Link>
          <Link to="/register" className={styles.cta}>
            {t('marketing.getStarted')}
          </Link>
        </div>

        <button
          ref={sheetBtnRef}
          type="button"
          className={styles.menuBtn}
          aria-expanded={sheetOpen}
          aria-controls="site-menu"
          aria-label={sheetOpen ? t('marketing.nav.closeMenu') : t('marketing.nav.openMenu')}
          onClick={() => setSheetOpen((v) => !v)}
        >
          <span className={styles.burger} aria-hidden>
            <i />
            <i />
          </span>
        </button>
      </div>

      <div id="site-menu" className={styles.sheet} hidden={!sheetOpen}>
        <nav aria-label={t('marketing.nav.primaryAria')} className={styles.sheetNav}>
          {NAV.map((entry) => {
            if (entry.kind === 'link') {
              return (
                <Link
                  key={entry.key}
                  to={entry.to}
                  onClick={closeSheet}
                  className={activeKey === entry.key ? `${styles.sheetLink} ${styles.sheetLinkActive}` : styles.sheetLink}
                >
                  {t(`marketing.nav.${entry.key}`)}
                </Link>
              );
            }
            return (
              <section key={entry.menu.key} className={styles.sheetGroup}>
                <p className={styles.sheetHeading}>{t(`marketing.nav.${entry.menu.key}`)}</p>
                <ul className={styles.sheetLinks}>
                  {[...entry.menu.items, ...(entry.menu.footer ? [entry.menu.footer] : [])].map((item) => (
                    <li key={item.key}>
                      <NavItemLink item={item} onClick={closeSheet} className={styles.sheetLink}>
                        <span className={styles.sheetIcon}>
                          <NavGlyph name={item.icon} />
                        </span>
                        {label(item)}
                      </NavItemLink>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </nav>
        <div className={styles.sheetFoot}>
          <div className={styles.sheetButtons}>
            <Link to="/register" className={styles.cta} onClick={closeSheet}>
              {t('marketing.getStarted')}
            </Link>
            <Link to="/login" className={styles.outline} onClick={closeSheet}>
              {t('marketing.signIn')}
            </Link>
          </div>
          <LanguageToggle />
        </div>
      </div>
      {sheetOpen ? <div className={styles.scrim} aria-hidden onClick={closeSheet} /> : null}
    </header>
  );
}
