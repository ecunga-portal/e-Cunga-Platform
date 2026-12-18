import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import BrandLockup from './BrandLockup.tsx';
import HomeTopLink from './HomeTopLink.tsx';
import NavItemLink from './NavItemLink.tsx';
import { HEADER_LINKS, sectionId } from './siteNav.ts';
import styles from './SiteHeader.module.css';

/*
 * Public-site header: a full-width plum bar (the landing hero's plum) with
 * bold white links How it works · Features · Pricing · FAQ · Contact,
 * "Sign in" and one white "Get started". (The EN/RW
 * toggle comes back once Kinyarwanda is translated.)
 * Every link scrolls to a section of the landing page (from another page it
 * goes there first). No dropdowns.
 * - The link for the section in view is highlighted; a light pill slides to it,
 *   or to the hovered link.
 * - The bar gains a shadow once the page scrolls.
 * - Below 1024px the links move into a drop-down sheet.
 */

export default function SiteHeader() {
  const { t } = useI18n();
  const { pathname, key: locationKey } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const sheetBtnRef = useRef<HTMLButtonElement>(null);

  const [section, setSection] = useState<string | null>(null);
  const activeKey =
    pathname === '/'
      ? (HEADER_LINKS.find((link) => sectionId(link) === section)?.key ?? null)
      : pathname.startsWith('/contact')
        ? 'contact'
        : null;

  // Scroll state: tighten the bar, and on the landing page track which linked section is in view.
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
      for (const link of HEADER_LINKS) {
        const rect = document.getElementById(sectionId(link))?.getBoundingClientRect();
        if (rect && rect.top <= line && rect.bottom > line) current = sectionId(link);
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
    const left = target.getBoundingClientRect().left - (navRef.current?.getBoundingClientRect().left ?? 0);
    pill.style.width = `${target.offsetWidth}px`;
    pill.style.transform = `translateX(${left}px)`;
    pill.dataset.visible = 'true';
  }, []);

  const activeEl = useCallback(
    () => (activeKey ? navRef.current?.querySelector<HTMLElement>(`[data-nav="${activeKey}"]`) ?? null : null),
    [activeKey]
  );

  useLayoutEffect(() => {
    const place = () => movePill(activeEl());
    place();
    // Links move when the window (or the font) changes size.
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [activeEl, movePill, t]);

  // ---------- Mobile sheet ----------
  useEffect(() => {
    setSheetOpen(false);
  }, [locationKey]);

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

  return (
    <header className={styles.header} data-scrolled={scrolled || sheetOpen} data-open={sheetOpen}>
      <div className={styles.bar}>
        <HomeTopLink className={styles.logo} aria-label={t('marketing.nav.homeAria')}>
          <BrandLockup size="lg" tone="inverse" />
        </HomeTopLink>

        <nav ref={navRef} className={styles.nav} aria-label={t('marketing.nav.primaryAria')}>
          <span ref={pillRef} className={styles.pill} aria-hidden data-visible="false" />
          <ul className={styles.links} onMouseLeave={() => movePill(activeEl())}>
            {HEADER_LINKS.map((link) => (
              <li key={link.key} onMouseEnter={(e) => movePill(e.currentTarget.firstElementChild as HTMLElement)}>
                <NavItemLink
                  item={link}
                  className={activeKey === link.key ? `${styles.link} ${styles.linkActive}` : styles.link}
                  dataNav={link.key}
                >
                  {t(`marketing.nav.${link.key}`)}
                </NavItemLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className={styles.actions}>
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
          {HEADER_LINKS.map((link) => (
            <NavItemLink
              key={link.key}
              item={link}
              onClick={closeSheet}
              className={activeKey === link.key ? `${styles.sheetLink} ${styles.sheetLinkActive}` : styles.sheetLink}
            >
              {t(`marketing.nav.${link.key}`)}
            </NavItemLink>
          ))}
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
        </div>
      </div>
      {sheetOpen ? <div className={styles.scrim} aria-hidden onClick={closeSheet} /> : null}
    </header>
  );
}
