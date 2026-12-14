import { useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { resolveApiUrl } from '../../api/client.ts';
import AboutBand from '../../components/home/AboutBand.tsx';
import ClosingCta from '../../components/home/ClosingCta.tsx';
import FeatureBento from '../../components/home/FeatureBento.tsx';
import HomeFaq from '../../components/home/HomeFaq.tsx';
import HomeJourney from '../../components/home/HomeJourney.tsx';
import RoleTabs from '../../components/home/RoleTabs.tsx';
import SectorSection from '../../components/home/SectorSection.tsx';
import SupplierSection from '../../components/home/SupplierSection.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { buildPricingPlans } from '../../utils/buildPricingPlans.ts';
import { scrollToAnchorById } from '../../utils/hashNavigation.ts';
import '../../theme.css';
import pricingStyles from './MarketingPages.module.css';
import styles from './HomePage.module.css';

type BillingPeriod = Parameters<typeof buildPricingPlans>[1];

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

/** Inline style carrying the `--reveal-delay` custom property used by the scroll-reveal CSS. */
function revealDelay(ms: number): CSSProperties & { '--reveal-delay': string } {
  return { '--reveal-delay': `${ms}ms` };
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
  const [homePricingBilling, setHomePricingBilling] = useState<BillingPeriod>('monthly');
  const [trustedPartners, setTrustedPartners] = useState<TrustedPartner[]>([]);

  const homePricingPlans = useMemo(() => buildPricingPlans(t, homePricingBilling), [t, homePricingBilling]);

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

  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll('[data-reveal]'));
    if (!nodes.length) return undefined;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
      nodes.forEach((node) => node.setAttribute('data-visible', 'true'));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          entry.target.setAttribute('data-visible', entry.isIntersecting ? 'true' : 'false');
        });
      },
      { threshold: 0.16, rootMargin: '0px 0px -8% 0px' }
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [homePricingBilling, t]);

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

      <RoleTabs />

      <SectorSection />

      <SupplierSection />

      <section id="ecosystem" className={`${pricingStyles.heroBand} ${styles.homePricingBand}`}>
        <div className={`${pricingStyles.contain} ${styles.homePricingIntro}`}>
          <h2 className={pricingStyles.heroTitle} data-reveal="heading">
            {t('pricing.heroTitle')}
          </h2>
          <p className={pricingStyles.heroSub}>{t('pricing.heroSub')}</p>
          <div
            className={`${pricingStyles.pricingToggleRow} ${pricingStyles.pricingToggleRowOnPrimary}`}
            role="group"
            aria-label={t('pricing.billingAria')}
          >
            <button
              type="button"
              className={homePricingBilling === 'monthly' ? pricingStyles.toggleOn : pricingStyles.toggleOff}
              onClick={() => setHomePricingBilling('monthly')}
            >
              {t('pricing.monthly')}
            </button>
            <button
              type="button"
              className={homePricingBilling === 'annual' ? pricingStyles.toggleOn : pricingStyles.toggleOff}
              onClick={() => setHomePricingBilling('annual')}
            >
              {t('pricing.annual')}
            </button>
            <span className={pricingStyles.saveBadge}>{t('pricing.saveBadge')}</span>
          </div>
        </div>
        <div className={pricingStyles.contain}>
          <div className={pricingStyles.pricingGrid3}>
            {homePricingPlans.map((plan, index) => (
              <article
                key={`${homePricingBilling}-${plan.name}`}
                className={
                  plan.highlight ? `${pricingStyles.priceCard} ${pricingStyles.priceCardHighlight}` : pricingStyles.priceCard
                }
                data-reveal={index === 0 ? 'slide-left' : index === 2 ? 'slide-right' : 'card-up'}
                style={revealDelay(index * 120)}
              >
                {plan.highlight ? <span className={pricingStyles.planPill}>{t('pricing.mostPopular')}</span> : null}
                <p className={pricingStyles.tier}>{plan.name}</p>
                <p className={pricingStyles.price}>
                  {plan.isCustom ? (
                    t('pricing.custom')
                  ) : (
                    <span className={pricingStyles.priceMain}>
                      <span className={pricingStyles.priceAmount}>{plan.amount}</span>{' '}
                      <span className={pricingStyles.priceCurrency}>{t('pricing.currencyFrw')}</span>
                    </span>
                  )}
                  {plan.suffix ? <span className={pricingStyles.priceSuffix}>{plan.suffix}</span> : null}
                </p>
                <ul className={pricingStyles.list}>
                  {plan.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                <Link
                  to={plan.link}
                  className={`${plan.highlight ? pricingStyles.btnSolid : pricingStyles.btnOutline} ${pricingStyles.priceCardCta}`}
                  aria-label={plan.isCustom ? plan.cta : t('home.registerCompany').replace(/\n/g, ' ')}
                >
                  {plan.cta}
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <AboutBand />

      <HomeFaq />

      <ClosingCta />
    </div>
  );
}
