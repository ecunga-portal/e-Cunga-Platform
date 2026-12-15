import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api/client.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
import BrandLockup from './BrandLockup.tsx';
import { CONTACT } from './contactInfo.ts';
import HomeTopLink from './HomeTopLink.tsx';
import NavItemLink from './NavItemLink.tsx';
import SiteIcon from './SiteIcon.tsx';
import { FOOTER_COLUMNS } from './siteNav.ts';
import styles from './SiteFooter.module.css';

/*
 * Public-site footer. Its Product and Company columns (siteNav.ts) work as a
 * sitemap: they also link to the home page's sections, which the header leaves out.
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

        {FOOTER_COLUMNS.map((col) => (
          <nav key={col.key} className={styles.col} aria-labelledby={`footer-${col.key}`}>
            <p className={styles.heading} id={`footer-${col.key}`}>
              {t(`marketing.nav.${col.key}`)}
            </p>
            <ul className={styles.links}>
              {col.items.map((item) => (
                <li key={item.key}>
                  <NavItemLink item={item} className={styles.link}>
                    {t(`marketing.nav.${item.key}`)}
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
                <SiteIcon name="mail" />
                {CONTACT.email}
              </a>
            </li>
            <li>
              <a href={CONTACT.phoneHref} className={styles.contact}>
                <SiteIcon name="phone" />
                {CONTACT.phone}
              </a>
            </li>
            <li>
              <a href={CONTACT.whatsapp} target="_blank" rel="noreferrer" className={styles.contact}>
                <SiteIcon name="whatsapp" />
                {t('marketing.footerWhatsapp')}
              </a>
            </li>
            <li className={styles.contact}>
              <SiteIcon name="pin" />
              {t('aboutPage.location')}
            </li>
          </ul>
          <p className={styles.hours}>{t('marketing.footerHours')}</p>
          <div className={styles.socials}>
            {SOCIALS.map((s) => (
              <a key={s.label} href={s.href} target="_blank" rel="noreferrer" aria-label={s.label} className={styles.social}>
                <SiteIcon name={s.icon} />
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
