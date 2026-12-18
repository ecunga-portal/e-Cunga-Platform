import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { CONTACT } from '../site/contactInfo.ts';
import SiteIcon from '../site/SiteIcon.tsx';
import RequisitionCard from './RequisitionCard.tsx';
import styles from './ContactSection.module.css';

/*
 * The last section of the landing page (the header's "Contact" link): a plum
 * card with the closing call to action on the left and our contact details,
 * shown in full, on the right. "Book a demo" opens the contact form page.
 * Above the details sits REQ-0143, "Your first request": where the travelling
 * requisition ends its trip on desktop (the static copy is hidden then).
 */

export default function ContactSection() {
  const { t } = useI18n();

  return (
    <section id="contact" className={styles.section} aria-labelledby="contact-title">
      <div className={styles.card}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>{t('home.contact.eyebrow')}</p>
          <h2 id="contact-title" className={styles.title}>
            {t('home.cta.title')}
          </h2>
          <p className={styles.lead}>{t('home.cta.lead')}</p>
          <div className={styles.actions}>
            <Link to="/register" className={styles.btnLight}>
              {t('home.cta.primary')}
            </Link>
            <Link to="/contact?topic=demo" className={styles.btnGhost}>
              {t('home.cta.secondary')}
            </Link>
          </div>
        </div>

        <div className={styles.side}>
          <div className={styles.firstRequest} data-journey="contact">
            <RequisitionCard step="request" draft decorative />
          </div>

          <div className={styles.details}>
            <p className={styles.detailsTitle}>{t('home.contact.detailsTitle')}</p>
            <ul className={styles.list}>
              <li>
                <a href={`mailto:${CONTACT.email}`} className={styles.item}>
                  <SiteIcon name="mail" />
                  {CONTACT.email}
                </a>
              </li>
              <li>
                <a href={CONTACT.phoneHref} className={styles.item}>
                  <SiteIcon name="phone" />
                  {CONTACT.phone}
                </a>
              </li>
              <li>
                <a href={CONTACT.whatsapp} target="_blank" rel="noreferrer" className={styles.item}>
                  <SiteIcon name="whatsapp" />
                  {t('marketing.footerWhatsapp')}
                </a>
              </li>
              <li className={styles.item}>
                <SiteIcon name="pin" />
                {t('aboutPage.location')}
              </li>
            </ul>
            <Link to="/about" className={styles.about}>
              {t('home.contact.about')} <span aria-hidden>→</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
