import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import AudienceSection from '../../components/home/AudienceSection.tsx';
import CtaBand from '../../components/home/CtaBand.tsx';
import FeatureBento from '../../components/home/FeatureBento.tsx';
import HomeFaq from '../../components/home/HomeFaq.tsx';
import HomeJourney from '../../components/home/HomeJourney.tsx';
import JourneyTraveler from '../../components/home/JourneyTraveler.tsx';
import { usePageJourney } from '../../components/home/usePageJourney.ts';
import { scrollToAnchorById } from '../../utils/hashNavigation.ts';
import '../../theme.css';
import styles from './HomePage.module.css';

/*
 * The home page: the product overview, reached from the logo. Hero and How it
 * works (HomeJourney, with the partner strip under the hero), features, a
 * fork to the Facilities and Suppliers pages, the FAQ and a closing call to
 * action. The header links open the other pages (see siteNav.ts). On desktop
 * one requisition card travels from the hero to the How it works stage and on
 * into the Reports tile (usePageJourney).
 */

export default function HomePage() {
  const { hash, pathname } = useLocation();
  const pageRef = useRef<HTMLDivElement>(null);
  const travelerRef = useRef<HTMLDivElement>(null);
  const { enabled: journey, view } = usePageJourney(pageRef, travelerRef);

  // Footer links like /#faq scroll to their section.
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
      <HomeJourney journey={journey} />

      <FeatureBento />

      <AudienceSection />

      <HomeFaq />

      <CtaBand />

      {journey ? <JourneyTraveler ref={travelerRef} view={view} /> : null}
    </div>
  );
}
