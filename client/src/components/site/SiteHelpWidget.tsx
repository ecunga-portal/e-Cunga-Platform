import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { CONTACT } from './contactInfo.ts';
import styles from './SiteHelpWidget.module.css';

/*
 * Help on the public site: a floating button that opens a small panel with
 * searchable answers (the home FAQ) and ways to reach the team. The dashboards
 * keep their own components/HelpWidget.
 *
 * Keyboard: Escape or the close button closes it and returns focus to the button;
 * focus moves to the search field when it opens.
 */

const QUESTIONS = [1, 2, 3, 4, 5, 6] as const;

const ICONS = {
  chat: 'M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V6.5ZM8.5 9h7M8.5 12h4.5',
  close: 'M18 6 6 18M6 6l12 12',
  search: 'M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM16 16l4.5 4.5',
  whatsapp:
    'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z',
  mail: 'M3 5h18v14H3zM5.5 7.5l6.5 5 6.5-5',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  chevron: 'm6 9 6 6 6-6',
} as const;

function Icon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden>
      <path d={ICONS[name]} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function SiteHelpWidget() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) fabRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return undefined;
    searchRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        fabRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const answers = useMemo(() => {
    const all = QUESTIONS.map((n) => ({ n, q: t(`home.faq.q${n}`), a: t(`home.faq.a${n}`) }));
    const needle = query.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((item) => `${item.q} ${item.a}`.toLowerCase().includes(needle));
  }, [query, t]);

  return (
    <div ref={rootRef} className={styles.root}>
      {open ? (
        <div id="site-help" className={styles.panel} role="dialog" aria-labelledby="site-help-title">
          <header className={styles.head}>
            <span className={styles.mark}>
              <img src="/favicon.svg" alt="" width={32} height={32} />
            </span>
            <div className={styles.headText}>
              <h2 id="site-help-title" className={styles.title}>
                {t('marketing.help.title')}
              </h2>
              <p className={styles.subtitle}>{t('marketing.help.subtitle')}</p>
            </div>
            <button type="button" className={styles.close} onClick={() => close()} aria-label={t('marketing.help.close')}>
              <Icon name="close" size={16} />
            </button>
          </header>

          <div className={styles.body}>
            <label className={styles.search}>
              <Icon name="search" size={16} />
              <span className={styles.srOnly}>{t('marketing.help.searchLabel')}</span>
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('marketing.help.searchPh')}
              />
            </label>

            <p className={styles.sectionLabel}>{t('marketing.help.faqHeading')}</p>
            {answers.length ? (
              <div className={styles.faqs}>
                {answers.map((item) => (
                  <details key={item.n} className={styles.faq}>
                    <summary className={styles.question}>
                      {item.q}
                      <span className={styles.chevron}>
                        <Icon name="chevron" size={16} />
                      </span>
                    </summary>
                    <p className={styles.answer}>{item.a}</p>
                  </details>
                ))}
              </div>
            ) : (
              <p className={styles.empty} role="status">
                {t('marketing.help.empty')}
              </p>
            )}

            <p className={styles.sectionLabel}>{t('marketing.help.contactHeading')}</p>
            <div className={styles.contacts}>
              <a href={CONTACT.whatsapp} target="_blank" rel="noreferrer" className={styles.contact}>
                <span className={`${styles.contactIcon} ${styles.contactIconWa}`}>
                  <Icon name="whatsapp" />
                </span>
                <span className={styles.contactText}>
                  <span className={styles.contactTitle}>{t('marketing.footerWhatsapp')}</span>
                  <span className={styles.contactDesc}>{CONTACT.phone}</span>
                </span>
              </a>
              <a href={`mailto:${CONTACT.email}`} className={styles.contact}>
                <span className={styles.contactIcon}>
                  <Icon name="mail" />
                </span>
                <span className={styles.contactText}>
                  <span className={styles.contactTitle}>{t('marketing.help.email')}</span>
                  <span className={styles.contactDesc}>{CONTACT.email}</span>
                </span>
              </a>
              <Link to="/contact" className={styles.contact} onClick={() => close(false)}>
                <span className={styles.contactIcon}>
                  <Icon name="arrow" />
                </span>
                <span className={styles.contactText}>
                  <span className={styles.contactTitle}>{t('marketing.help.contactPage')}</span>
                  <span className={styles.contactDesc}>{t('marketing.help.contactPageDesc')}</span>
                </span>
              </Link>
            </div>
            <p className={styles.hours}>{t('marketing.footerHours')}</p>
          </div>
        </div>
      ) : null}

      <button
        ref={fabRef}
        type="button"
        className={styles.fab}
        data-open={open}
        aria-expanded={open}
        aria-controls="site-help"
        aria-label={open ? t('marketing.help.close') : t('marketing.help.open')}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className={styles.fabIcon}>
          <Icon name="chat" size={22} />
        </span>
        <span className={styles.fabIcon}>
          <Icon name="close" size={20} />
        </span>
      </button>
    </div>
  );
}
