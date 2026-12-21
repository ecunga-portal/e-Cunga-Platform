import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { STEP_ROLE } from './HomeJourney.tsx';
import { FLOW_STEPS } from './RequisitionCard.tsx';
import styles from './FacilitySteps.module.css';

/*
 * /facilities: the five steps of a purchase at a glance, each with who does
 * it, on one line joined by a rail (a list on phones). The full walkthrough
 * with the moving card is How it works on the home page.
 */

const pad2 = (n: number) => String(n).padStart(2, '0');

export default function FacilitySteps() {
  const { t } = useI18n();

  return (
    <section className={styles.section} aria-labelledby="steps-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <h2 id="steps-title" className={styles.title}>
            {t('home.flow.title')}
          </h2>
          <p className={styles.lead}>{t('home.flow.lead')}</p>
        </header>

        <ol className={styles.steps}>
          {FLOW_STEPS.map((step, i) => (
            <li key={step} className={styles.step}>
              <span className={styles.number} aria-hidden>
                {pad2(i + 1)}
              </span>
              <p className={styles.label}>{t(`home.flow.steps.${step}`)}</p>
              <h3 className={styles.stepTitle}>{t(`home.flow.${step}Title`)}</h3>
              <span className={styles.role}>{t(`roles.${STEP_ROLE[step]}`)}</span>
            </li>
          ))}
        </ol>

        <Link to="/#how-it-works" className={styles.link}>
          {t('facilitiesPage.walkthrough')} <span aria-hidden>→</span>
        </Link>
      </div>
    </section>
  );
}
