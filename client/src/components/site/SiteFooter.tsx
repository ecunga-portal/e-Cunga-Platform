import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api/client.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
import BrandLockup from './BrandLockup.tsx';
import { CONTACT } from './contactInfo.ts';
import HomeTopLink from './HomeTopLink.tsx';
import NavItemLink from './NavItemLink.tsx';
import { COMPANY, PRODUCT, SOLUTIONS, type NavLinkItem } from './siteNav.ts';
import styles from './SiteFooter.module.css';

/*
 * Public-site footer. Its Product, Solutions and Company columns come from the
 * same menus as the header (siteNav.ts), so the two never disagree.
 */

const year = new Date().getFullYear();

const SOCIALS = [
  { label: 'Instagram', icon: 'instagram', href: 'https://www.instagram.com/ecungaportal?igsh=d3FudDRhYnBwM3dq' },
  {
    label: 'LinkedIn',
    icon: 'linkedin',
    href: 'https://www.linkedin.com/in/ecunga-portal-b143a5404?utm_source=share_via&utm_content=profile&utm_medium=member_android',
  },
  { label: 'X', icon: 'x', href: 'https://x.com/eCungaPortal' },
  { label: 'WhatsApp', icon: 'whatsapp', href: CONTACT.whatsapp },
] as const;

const ICONS: Record<string, string> = {
  mail: 'M3 5h18v14H3zM5.5 7.5l6.5 5 6.5-5',
  phone: 'M7.8 4.6h2l1.1 4.3-1.9 1.8a15.5 15.5 0 0 0 4.3 4.3l1.8-1.9 4.3 1.1v2a1.8 1.8 0 0 1-2 1.8c-7 0-12.6-5.7-12.6-12.6a1.8 1.8 0 0 1 1.8-1.8Z',
  pin: 'M12 20s6-4.9 6-10a6 6 0 1 0-12 0c0 5.1 6 10 6 10ZM12 12.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z',
  whatsapp:
    'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z',
  instagram: 'M8.5 4h7A4.5 4.5 0 0 1 20 8.5v7a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 15.5v-7A4.5 4.5 0 0 1 8.5 4ZM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM17.2 6.8h.01',
  linkedin: 'M7 10v8M7 6.5v.01M11 18v-4.5a2.5 2.5 0 0 1 5 0V18M11 10v8',
  x: 'M5 5l14 14M19 5L5 19',
};

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" aria-hidden>
      <path d={ICONS[name]} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Newsletter() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const resetTimer = useRef(0);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  // Clear the message after a few seconds.
  const resetSoon = () => {
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => {
      setStatus('idle');
      setMessage('');
    }, 5000);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus('sending');
    setMessage('');
    try {
      const response = await apiFetch<{ message?: string }>('/newsletter/subscribe', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setStatus('success');
      setMessage(response.message || t('marketing.footerNewsletterOk'));
      setEmail('');
    } catch (err) {
      setStatus('error');
      setMessage((err instanceof Error && err.message) || t('marketing.footerNewsletterError'));
    }
    resetSoon();
  };

  return (
    <div className={styles.newsletter}>
      <p className={styles.heading} id="footer-newsletter">
        {t('marketing.footerNewsletterTitle')}
      </p>
      <form className={styles.newsletterForm} onSubmit={onSubmit} aria-labelledby="footer-newsletter">
        <input
          type="email"
          placeholder={t('marketing.footerNewsletterPh')}
          aria-label={t('marketing.footerNewsletterPh')}
          className={styles.newsletterInput}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={status === 'sending'}
          required
        />
        <button type="submit" className={styles.newsletterBtn} disabled={status === 'sending'}>
          {status === 'sending' ? t('marketing.footerNewsletterSending') : t('marketing.footerNewsletterCta')}
        </button>
      </form>
      <p className={status === 'error' ? `${styles.status} ${styles.statusError}` : `${styles.status} ${styles.statusOk}`} role="status">
        {message}
      </p>
    </div>
  );
}

export default function SiteFooter() {
  const { t } = useI18n();
  const label = (item: NavLinkItem) => t(item.labelKey ?? `marketing.nav.${item.key}`);

  const columns = [
    { key: 'product', items: [...PRODUCT.items, { key: 'pricing', to: '/pricing', icon: 'grid' } as NavLinkItem] },
    { key: 'solutions', items: [...SOLUTIONS.items, ...(SOLUTIONS.footer ? [SOLUTIONS.footer] : [])] },
    { key: 'company', items: COMPANY.items },
  ];

  return (
    <footer className={styles.footer}>
      <div className={styles.top}>
        <div className={styles.brand}>
          <HomeTopLink className={styles.logo} aria-label={t('marketing.nav.homeAria')}>
            <BrandLockup size="lg" tone="inverse" />
          </HomeTopLink>
          <p className={styles.blurb}>{t('marketing.footerBlurb')}</p>
          <Newsletter />
        </div>

        {columns.map((col) => (
          <nav key={col.key} className={styles.col} aria-labelledby={`footer-${col.key}`}>
            <p className={styles.heading} id={`footer-${col.key}`}>
              {t(`marketing.nav.${col.key}`)}
            </p>
            <ul className={styles.links}>
              {col.items.map((item) => (
                <li key={item.key}>
                  <NavItemLink item={item} className={styles.link}>
                    {label(item)}
                  </NavItemLink>
                </li>
              ))}
            </ul>
          </nav>
        ))}

        <div className={styles.col}>
          <p className={styles.heading}>{t('marketing.footerContactBlock')}</p>
          <ul className={styles.links}>
            <li>
              <a href={`mailto:${CONTACT.email}`} className={styles.contact}>
                <Icon name="mail" />
                {CONTACT.email}
              </a>
            </li>
            <li>
              <a href={CONTACT.phoneHref} className={styles.contact}>
                <Icon name="phone" />
                {CONTACT.phone}
              </a>
            </li>
            <li>
              <a href={CONTACT.whatsapp} target="_blank" rel="noreferrer" className={styles.contact}>
                <Icon name="whatsapp" />
                {t('marketing.footerWhatsapp')}
              </a>
            </li>
            <li className={styles.contact}>
              <Icon name="pin" />
              {t('aboutPage.location')}
            </li>
          </ul>
          <p className={styles.hours}>{t('marketing.footerHours')}</p>
          <div className={styles.socials}>
            {SOCIALS.map((s) => (
              <a key={s.label} href={s.href} target="_blank" rel="noreferrer" aria-label={s.label} className={styles.social}>
                <Icon name={s.icon} />
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className={styles.base}>
        <p>
          © {year} e-Cunga Portal. {t('marketing.footerRights')}
        </p>
        <div className={styles.legal}>
          <Link to="/privacy">{t('marketing.privacy')}</Link>
          <Link to="/terms">{t('marketing.terms')}</Link>
          <Link to="/cookies">{t('marketing.cookies')}</Link>
          <Link to="/security">{t('marketing.securityAssurance')}</Link>
          <a href="https://uwaberatelesphore.netlify.app/" target="_blank" rel="noopener noreferrer" aria-label={t('marketing.footerDeveloper')}>
            &lt;/&gt;
          </a>
        </div>
      </div>
    </footer>
  );
}
