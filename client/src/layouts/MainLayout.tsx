import { useEffect, useState, type FormEvent, type SVGProps } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { apiFetch } from '../api/client.ts';
import HashSectionLink from '../components/site/HashSectionLink.tsx';
import HomeTopLink from '../components/site/HomeTopLink.tsx';
import ScrollToTop from '../components/site/ScrollToTop.tsx';
import SiteHeader from '../components/site/SiteHeader.tsx';
import { EcungaWordmarkLight } from '../components/EcungaLogo.tsx';
import HelpWidget from '../components/HelpWidget.tsx';
import { useI18n } from '../i18n/I18nContext.tsx';
import '../theme.css';
import styles from './MainLayout.module.css';

const year = new Date().getFullYear();

type IconSvgProps = SVGProps<SVGSVGElement>;

function FooterIcon({ kind }: { kind: string }) {
  const common: IconSvgProps = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true };
  if (kind === 'mail') {
    return (
      <svg {...common}>
        <rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" strokeWidth="1.8" />
        <path d="m5.5 7.5 6.5 5 6.5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === 'phone') {
    return (
      <svg {...common}>
        <path
          d="M7.8 4.6h2l1.1 4.3-1.9 1.8a15.5 15.5 0 0 0 4.3 4.3l1.8-1.9 4.3 1.1v2a1.8 1.8 0 0 1-2 1.8c-7 0-12.6-5.7-12.6-12.6a1.8 1.8 0 0 1 1.8-1.8Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === 'pin') {
    return (
      <svg {...common}>
        <path d="M12 20s6-4.9 6-10a6 6 0 1 0-12 0c0 5.1 6 10 6 10Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="12" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }
  if (kind === 'whatsapp') {
    return (
      <svg {...common} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
      </svg>
    );
  }
  if (kind === 'facebook') {
    return (
      <svg {...common}>
        <path d="M14 8h2V4h-2.5A4.5 4.5 0 0 0 9 8.5V11H6v4h3v5h4v-5h3.2l.8-4H13V8.8c0-.5.3-.8 1-.8Z" fill="currentColor" />
      </svg>
    );
  }
  if (kind === 'instagram') {
    return (
      <svg {...common}>
        <rect x="4" y="4" width="16" height="16" rx="4.5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="3.5" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="17.2" cy="6.8" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (kind === 'linkedin') {
    return (
      <svg {...common}>
        <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6ZM2 9h4v12H2V9Z" fill="currentColor" />
        <circle cx="4" cy="4" r="2" fill="currentColor" />
      </svg>
    );
  }
  if (kind === 'x') {
    return (
      <svg {...common}>
        <path d="M5 5 19 19M19 5 5 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  return null;
}

export default function MainLayout() {
  const { t } = useI18n();
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [newsletterMessage, setNewsletterMessage] = useState('');

  const handleNewsletterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;

    setNewsletterStatus('sending');
    setNewsletterMessage('');

    try {
      const response = await apiFetch<{ message?: string }>('/newsletter/subscribe', {
        method: 'POST',
        body: JSON.stringify({ email: newsletterEmail.trim() }),
      });
      
      setNewsletterStatus('success');
      setNewsletterMessage(response.message || 'Successfully subscribed!');
      setNewsletterEmail('');
      
      // Reset after 5 seconds
      setTimeout(() => {
        setNewsletterStatus('idle');
        setNewsletterMessage('');
      }, 5000);
    } catch (err) {
      setNewsletterStatus('error');
      setNewsletterMessage((err instanceof Error && err.message) || 'Could not subscribe. Please try again.');
      
      // Reset error after 5 seconds
      setTimeout(() => {
        setNewsletterStatus('idle');
        setNewsletterMessage('');
      }, 5000);
    }
  };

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

      <footer className={styles.footer}>
        <div className={styles.footerBar}>
          <div className={styles.footerBrand}>
            <HomeTopLink className={styles.footerLogo} aria-label="e-Cunga Portal home">
              <EcungaWordmarkLight footer />
            </HomeTopLink>
            <p className={styles.footerText}>{t('marketing.footerBlurb')}</p>
          </div>
          <div className={styles.footerCols}>
            <div>
              <p className={styles.footerHeading}>{t('marketing.footerPlatform')}</p>
              <nav className={styles.footerNav} aria-label="Product links">
                <HomeTopLink>{t('marketing.footerLanding')}</HomeTopLink>
                <HashSectionLink to="/#stock">{t('marketing.navStockFeatures')}</HashSectionLink>
                <HashSectionLink to="/#about-us">{t('marketing.navAnalytics')}</HashSectionLink>
                <HashSectionLink to="/#sectors">{t('marketing.footerEcosystem')}</HashSectionLink>
              </nav>
            </div>
            <div>
              <p className={styles.footerHeading}>{t('marketing.footerSolutions')}</p>
              <nav className={styles.footerNav} aria-label="Solution links">
                <Link to="/pricing">{t('marketing.navPricing')}</Link>
                <HashSectionLink to="/pricing#faq">{t('pricing.faqTitle')}</HashSectionLink>
                <Link to="/contact">{t('marketing.footerBookDemo')}</Link>
                <Link to="/register">{t('marketing.footerCreateWorkspace')}</Link>
              </nav>
            </div>
            <div>
              <p className={styles.footerHeading}>{t('marketing.footerCompany')}</p>
              <nav className={styles.footerNav} aria-label="Company links">
                <Link to="/contact">{t('marketing.navContact')}</Link>
                <Link to="/login">{t('marketing.signIn')}</Link>
                <Link to="/register">{t('marketing.getStarted')}</Link>
              </nav>
              <div className={styles.newsletter}>
                <p className={styles.footerHeading}>{t('marketing.footerNewsletterTitle')}</p>
                <form className={styles.newsletterForm} onSubmit={handleNewsletterSubmit}>
                  <input 
                    type="email" 
                    placeholder={t('marketing.footerNewsletterPh')} 
                    className={styles.newsletterInput}
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    disabled={newsletterStatus === 'sending'}
                    required
                  />
                  <button 
                    type="submit" 
                    className={styles.newsletterBtn}
                    disabled={newsletterStatus === 'sending'}
                  >
                    {newsletterStatus === 'sending' ? 'Sending...' : t('marketing.footerNewsletterCta')}
                  </button>
                </form>
                {newsletterMessage && (
                  <p 
                    style={{ 
                      marginTop: '0.5rem', 
                      fontSize: '0.85rem',
                      color: newsletterStatus === 'error' ? '#dc2626' : '#16a34a'
                    }}
                    role="status"
                  >
                    {newsletterMessage}
                  </p>
                )}
              </div>
            </div>
            <div>
              <p className={styles.footerHeading}>{t('marketing.footerContactBlock')}</p>
              <div className={styles.footerMeta}>
                <a href="mailto:hello.ecunga@gmail.com" className={styles.footerContactRow}>
                  <FooterIcon kind="mail" />
                  <span>hello.ecunga@gmail.com</span>
                </a>
                <a href="tel:+250781975074" className={styles.footerContactRow}>
                  <FooterIcon kind="phone" />
                  <span>+250 781 975 074</span>
                </a>
                <a href="https://wa.me/250781975074" target="_blank" rel="noreferrer" className={styles.footerContactRow}>
                  <FooterIcon kind="whatsapp" />
                  <span>+250 781 975 074</span>
                </a>
                <div className={styles.footerContactRow}>
                  <FooterIcon kind="pin" />
                  <span>Kigali, Rwanda</span>
                </div>
                <p className={styles.footerHours}>{t('marketing.footerHours')}</p>

                <div className={styles.footerSocialIcons}>
                  <a href="https://www.instagram.com/ecungaportal?igsh=d3FudDRhYnBwM3dq" target="_blank" rel="noreferrer" aria-label="Instagram">
                    <FooterIcon kind="instagram" />
                  </a>
                  <a href="https://www.linkedin.com/in/ecunga-portal-b143a5404?utm_source=share_via&utm_content=profile&utm_medium=member_android" target="_blank" rel="noreferrer" aria-label="LinkedIn">
                    <FooterIcon kind="linkedin" />
                  </a>
                  <a href="https://x.com/eCungaPortal" target="_blank" rel="noreferrer" aria-label="X">
                    <FooterIcon kind="x" />
                  </a>
                  <a href="https://wa.me/250781975074" target="_blank" rel="noreferrer" aria-label="WhatsApp">
                    <FooterIcon kind="whatsapp" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className={styles.footerBase}>
          <div className={styles.footerBaseInner}>
            <div className={styles.footerLegal}>
              <Link to="/privacy">{t('marketing.privacy')}</Link>
              <Link to="/terms">{t('marketing.terms')}</Link>
              <Link to="/cookies">{t('marketing.cookies')}</Link>
              <Link to="/security">{t('marketing.securityAssurance')}</Link>
            </div>
            <span>
              Contact <a href="https://uwaberatelesphore.netlify.app/" target="_blank" rel="noopener noreferrer" className={styles.footerDevLink}>&lt;/&gt;</a>
            </span>
          </div>
          <div className={styles.footerDevRow}>
            © {year} e-Cunga Portal. {t('marketing.footerRights')}
          </div>
        </div>
      </footer>
      <HelpWidget />
    </div>
  );
}
