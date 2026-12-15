import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import HeroScene from './HeroScene.tsx';
import ProblemSection from './ProblemSection.tsx';
import RequisitionCard, { FLOW_STEPS, type FlowStep } from './RequisitionCard.tsx';
import { useHomeJourney } from './useHomeJourney.ts';
import styles from './HomeJourney.module.css';

/*
 * The top of the home page: the hero (with its exploded workspace), the
 * problem, and the How it works walkthrough. One requisition card lifts out of
 * the hero, flies down past the problem into the walkthrough's sticky stage,
 * then moves through the workflow as the steps scroll past. Each step names
 * the role that does it, so this section also covers "who does what".
 */

/** Who does each step (labels are roles.<key>). */
const STEP_ROLE: Record<FlowStep, 'clerk' | 'supervisor' | 'supplier' | 'accountant'> = {
  request: 'clerk',
  approve: 'supervisor',
  compare: 'supplier',
  pay: 'accountant',
  close: 'accountant',
};

interface HomeJourneyProps {
  /** Rendered under the hero buttons (the trusted-partner strip). */
  heroFooter?: ReactNode;
}

export default function HomeJourney({ heroFooter }: HomeJourneyProps) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const heroSlot = useRef<HTMLDivElement>(null);
  const stageColumn = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const traveler = useRef<HTMLDivElement>(null);
  const stepRefs = useRef<(HTMLElement | null)[]>([]);
  const [activeStep, setActiveStep] = useState<FlowStep>('request');

  const { enabled, landed } = useHomeJourney({ root, hero, heroSlot, stageColumn, stage, traveler });

  // The step crossing the middle of the viewport drives the stage card.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const step = (entry.target as HTMLElement).dataset.step as FlowStep | undefined;
            if (step) setActiveStep(step);
          }
        });
      },
      { rootMargin: '-45% 0px -45% 0px' }
    );
    stepRefs.current.forEach((node) => node && observer.observe(node));
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={root} className={styles.journey} data-home-journey>
      <section ref={hero} className={styles.hero}>
        <div className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>{t('home.heroEyebrow')}</p>
            <h1 className={styles.heroTitle}>{t('home.hero.title')}</h1>
            <p className={styles.heroLead}>{t('home.hero.lead')}</p>
            <div className={styles.heroActions}>
              <Link to="/register" className={styles.btnPrimary}>
                {t('home.hero.primary')}
              </Link>
              <Link to="/contact" className={styles.btnOutline}>
                {t('home.hero.secondary')}
              </Link>
            </div>
          </div>
          <div className={styles.heroArt}>
            <HeroScene
              ref={heroSlot}
              slot={<RequisitionCard step="request" decorative className={enabled ? styles.hiddenCard : undefined} />}
            />
          </div>
        </div>
        {heroFooter ? <div className={styles.heroFooter}>{heroFooter}</div> : null}
      </section>

      <ProblemSection lane={enabled} />

      <section id="how-it-works" className={styles.flow} aria-labelledby="how-it-works-title">
        <div className={styles.flowInner}>
          <header className={styles.flowHead}>
            <p className={styles.eyebrow}>{t('home.flow.eyebrow')}</p>
            <h2 id="how-it-works-title" className={styles.flowTitle}>
              {t('home.flow.title')}
            </h2>
            <p className={styles.flowLead}>{t('home.flow.lead')}</p>
          </header>

          <div className={styles.flowGrid}>
            <ol className={styles.steps}>
              {FLOW_STEPS.map((step, i) => (
                <li
                  key={step}
                  ref={(node) => {
                    stepRefs.current[i] = node;
                  }}
                  data-step={step}
                  className={`${styles.step} ${activeStep === step ? styles.stepActive : ''}`}
                >
                  <p className={styles.stepLabel}>
                    <span className={styles.stepNumber}>{i + 1}</span>
                    {t(`home.flow.steps.${step}`)}
                    <span className={styles.stepRole}>{t(`roles.${STEP_ROLE[step]}`)}</span>
                  </p>
                  <h3 className={styles.stepTitle}>{t(`home.flow.${step}Title`)}</h3>
                  <p className={styles.stepBody}>{t(`home.flow.${step}Body`)}</p>
                  <div className={styles.stepCard}>
                    <RequisitionCard step={step} decorative />
                  </div>
                </li>
              ))}
            </ol>

            <div ref={stageColumn} className={styles.stageColumn}>
              <div ref={stage} className={`${styles.stage} ${landed ? '' : styles.hiddenCard}`}>
                <RequisitionCard step={activeStep} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {enabled ? (
        <div ref={traveler} className={`${styles.traveler} ${landed ? styles.travelerDone : ''}`} aria-hidden>
          <RequisitionCard step="request" decorative />
        </div>
      ) : null}
    </div>
  );
}
