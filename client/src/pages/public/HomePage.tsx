import { useEffect, useLayoutEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { resolveApiUrl } from '../../api/client.ts';
import ContactSection from '../../components/home/ContactSection.tsx';
import FeatureBento from '../../components/home/FeatureBento.tsx';
import HomeFaq from '../../components/home/HomeFaq.tsx';
import HomeJourney from '../../components/home/HomeJourney.tsx';
import PricingSection from '../../components/home/PricingSection.tsx';
import SectorSection from '../../components/home/SectorSection.tsx';
import SupplierSection from '../../components/home/SupplierSection.tsx';
import { scrollToAnchorById } from '../../utils/hashNavigation.ts';
import '../../theme.css';
import styles from './HomePage.module.css';

/*
 * The landing page, which is the whole public site: hero, problem and How it
 * works (HomeJourney), features, sectors, suppliers, pricing, FAQ and contact.
 * The header's links scroll to these sections (see siteNav.ts).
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
  const { hash, pathname } = useLocation();
  const [trustedPartners, setTrustedPartners] = useState<TrustedPartner[]>([]);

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
    <div className={styles.page}>
      <HomeJourney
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

      <PricingSection />

      <HomeFaq />

      <ContactSection />
    </div>
  );
}
