import PricingHelp from '../../components/home/PricingHelp.tsx';
import PricingSection from '../../components/home/PricingSection.tsx';
import styles from './AudiencePages.module.css';

/*
 * /pricing: a short plum band (title and billing switch) continuing the
 * header, the plans on white, then a slim "Not sure which plan fits?" bar.
 * Questions stay in the home FAQ.
 */

export default function PricingPage() {
  return (
    <div className={styles.page}>
      <PricingSection as="h1" />
      <PricingHelp />
    </div>
  );
}
