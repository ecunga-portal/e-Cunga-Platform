import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { resolveApiUrl } from '../../api/client.ts';
import ContactSection from '../../components/home/ContactSection.tsx';
import FeatureBento from '../../components/home/FeatureBento.tsx';
import HomeFaq from '../../components/home/HomeFaq.tsx';
import HomeJourney from '../../components/home/HomeJourney.tsx';
import JourneyTraveler from '../../components/home/JourneyTraveler.tsx';
import PricingSection from '../../components/home/PricingSection.tsx';
import SectorSection from '../../components/home/SectorSection.tsx';
import SupplierSection from '../../components/home/SupplierSection.tsx';
import { usePageJourney } from '../../components/home/usePageJourney.ts';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { scrollToAnchorById } from '../../utils/hashNavigation.ts';
import '../../theme.css';
import styles from './HomePage.module.css';

/*
 * The landing page, which is the whole public site: hero, problem and How it
 * works (HomeJourney), features, sectors, suppliers, pricing, FAQ and contact.
 * The header's links scroll to these sections (see siteNav.ts). On desktop one
 * requisition card travels down through all of them (usePageJourney): the
 * Pricing + FAQ lane holds the small chip it parks as while people read.
 */

/** A row of `GET /api/public/trusted-partners`. */
interface TrustedPartnerApi {
  name?: string;
  websiteUrl?: string;
  logoUrl?: string;
}

interface TrustedPartner {
  name: string;
  href: string;
  logo: string;
  external: boolean;
}

function mapPartnerFromApi(partner: TrustedPartnerApi | null | undefined): TrustedPartner {
  const websiteUrl = String(partner?.websiteUrl || '').trim();
  return {
    name: partner?.name || '',
    href: websiteUrl || '#',
    logo: partner?.logoUrl || '',
    external: /^https?:\/\//i.test(websiteUrl),
  };
}

export default function HomePage() {
  const { t } = useI18n();
  const { hash, pathname } = useLocation();
  const [trustedPartners, setTrustedPartners] = useState<TrustedPartner[]>([]);
  const pageRef = useRef<HTMLDivElement>(null);
  const travelerRef = useRef<HTMLDivElement>(null);
  const { enabled: journey, view } = usePageJourney(pageRef, travelerRef);

  useEffect(() => {
    let cancelled = false;

    fetch(resolveApiUrl('/public/trusted-partners'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { partners?: TrustedPartnerApi[] } | null) => {
        if (cancelled || !Array.isArray(data?.partners) || !data.partners.length) return;
        setTrustedPartners(data.partners.map(mapPartnerFromApi).filter((p) => p.name && p.logo));
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  useLayoutEffect(() => {
    if (pathname !== '/') return;
    const id = hash.replace(/^#/, '').trim();
    if (!id) return;
    if (document.getElementById(id)) {
      scrollToAnchorById(id);
      return undefined;
    }
    const retry = window.setTimeout(() => scrollToAnchorById(id), 120);
    return () => window.clearTimeout(retry);
  }, [hash, pathname]);

  return (
    <div ref={pageRef} className={styles.page} data-journey={journey ? 'on' : undefined}>
      <HomeJourney
        journey={journey}
        heroFooter={
          trustedPartners.length > 0 ? (
            <div className={styles.trustedCompanies}>
              <div className={styles.trustedTrack}>
                {[...trustedPartners, ...trustedPartners, ...trustedPartners, ...trustedPartners].map((partner, i) => (
                  <a
                    key={`${partner.name}-${i}`}
                    className={styles.trustedLogo}
                    href={partner.href}
                    target={partner.external ? '_blank' : undefined}
                    rel={partner.external ? 'noreferrer' : undefined}
                    aria-label={`Visit ${partner.name}`}
                    title={partner.name}
                  >
                    <img src={partner.logo} alt={partner.name} />
                    <span>{partner.name}</span>
                  </a>
                ))}
              </div>
            </div>
          ) : null
        }
      />

      <FeatureBento />

      <SectorSection />

      <SupplierSection />

      <div className={styles.parkLane}>
        <div className={styles.chipRail} aria-hidden>
          <span className={styles.chip} data-journey="chip">
            <span className={styles.chipCode}>REQ-0142</span>
            <span className={styles.chipStatus}>{t('home.flow.statusClosed')}</span>
          </span>
        </div>

        <PricingSection />

        <HomeFaq />
      </div>

      <ContactSection />

      {journey ? <JourneyTraveler ref={travelerRef} view={view} /> : null}
    </div>
  );
}
