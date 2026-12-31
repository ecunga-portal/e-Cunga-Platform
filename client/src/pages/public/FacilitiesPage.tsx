import CtaBand from '../../components/home/CtaBand.tsx';
import FacilityFixes from '../../components/home/FacilityFixes.tsx';
import FacilityHeroArt from '../../components/home/FacilityHeroArt.tsx';
import FacilityHeroFlow from '../../components/home/FacilityHeroFlow.tsx';
import FacilitySteps from '../../components/home/FacilitySteps.tsx';
import SectorSection from '../../components/home/SectorSection.tsx';
import PageHero from '../../components/site/PageHero.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './AudiencePages.module.css';

/*
 * /facilities: for the organizations that buy.
 * Bento hero (title across the top; the lead, the five steps and buttons on a
 * plum tile beside a stock overview on a warm tile) · what changes, problem by problem
 * (band) · the five steps at a glance (white) · sectors (band) · an open,
 * card-free call to action (white).
 */

export default function FacilitiesPage() {
  const { t } = useI18n();

  return (
    <div className={styles.page}>
      <PageHero
        tone="bento"
        title={t('facilitiesPage.title')}
        accent={t('facilitiesPage.titleAccent')}
        lead={t('facilitiesPage.lead')}
        actions={[
          { to: '/register', label: t('facilitiesPage.primary') },
          { to: '/contact?topic=demo', label: t('facilitiesPage.secondary') },
        ]}
        art={<FacilityHeroArt />}
      >
        <FacilityHeroFlow />
      </PageHero>
      <FacilityFixes />
      <FacilitySteps />
      <SectorSection />
      <CtaBand
        variant="open"
        title={t('facilitiesPage.ctaTitle')}
        lead={t('facilitiesPage.ctaLead')}
        primary={{ to: '/register', label: t('facilitiesPage.primary') }}
        secondary={{ to: '/contact?topic=demo', label: t('facilitiesPage.secondary') }}
      />
    </div>
  );
}
