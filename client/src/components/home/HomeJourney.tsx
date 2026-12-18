import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import HeroScene from './HeroScene.tsx';
import ProblemSection from './ProblemSection.tsx';
import RequisitionCard, { FLOW_STEPS, type FlowStep } from './RequisitionCard.tsx';
import styles from './HomeJourney.module.css';

/*
 * The top of the home page: the hero (with its exploded workspace), the
 * problem, and the How it works walkthrough, whose sticky stage card moves
 * through the workflow as the steps scroll past. Each step names the role that
 * does it, so this section also covers "who does what". The card that flies
 * between sections lives in the page (usePageJourney); the `data-journey`
 * marks below are its stops.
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
  /** The page-long card journey is running: the hero card and the stage card make way for it. */
  journey: boolean;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export default function HomeJourney({ heroFooter, journey }: HomeJourneyProps) {
  const { t } = useI18n();
  const stepRefs = useRef<(HTMLElement | null)[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const activeStep = FLOW_STEPS[activeIndex];

  // The step cards stack as they scroll (each sticks a little lower than the one
  // before). The last card that has reached its sticky spot drives the stage card.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let active = 0;
      stepRefs.current.forEach((node, i) => {
        if (!node) return;
        const stickyTop = parseFloat(getComputedStyle(node).top);
        if (Number.isFinite(stickyTop) && node.getBoundingClientRect().top <= stickyTop + 1) active = i;
      });
      setActiveIndex(active);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  return (
    <div className={styles.journey}>
      <section className={styles.hero} data-journey="hero">
        <div className={styles.heroCard}>
          <div className={styles.heroInner}>
            <div className={styles.heroCopy}>
              <p className={styles.heroEyebrow}>{t('home.heroEyebrow')}</p>
              <h1 className={styles.heroTitle}>{t('home.hero.title')}</h1>
              <p className={styles.heroLead}>{t('home.hero.lead')}</p>
              <div className={styles.heroActions}>
                <Link to="/register" className={styles.btnLight}>
                  {t('home.hero.primary')}
                </Link>
                <Link to="/contact?topic=demo" className={styles.btnGhost}>
                  {t('home.hero.secondary')}
                </Link>
              </div>
            </div>
            <div className={styles.heroArt}>
              <HeroScene
                slot={<RequisitionCard step="request" decorative className={journey ? styles.hiddenCard : undefined} />}
              />
            </div>
          </div>
        </div>
        {heroFooter ? <div className={styles.heroFooter}>{heroFooter}</div> : null}
      </section>

      <ProblemSection lane={journey} />

      <section id="how-it-works" className={styles.flow} aria-labelledby="how-it-works-title">
        <div className={styles.flowInner}>
          <div className={styles.flowGrid}>
            {/* The heading sits above the steps, so the travelling card has a clear lane on the right */}
            <div className={styles.stepsColumn}>
              <header className={styles.flowHead}>
                <p className={styles.eyebrow}>{t('home.flow.eyebrow')}</p>
                <h2 id="how-it-works-title" className={styles.flowTitle}>
                  {t('home.flow.title')}
                </h2>
                <p className={styles.flowLead}>{t('home.flow.lead')}</p>
              </header>

              <ol className={styles.steps}>
                {FLOW_STEPS.map((step, i) => {
                  const next = FLOW_STEPS[i + 1];
                  return (
                    <li
                      key={step}
                      ref={(node) => {
                        stepRefs.current[i] = node;
                      }}
                      data-step={step}
                      className={styles.step}
                    >
                      <p className={styles.stepLabel}>
                        <span className={styles.stepNumber}>{pad2(i + 1)}</span>
                        {t(`home.flow.steps.${step}`)}
                        <span className={styles.stepRole}>{t(`roles.${STEP_ROLE[step]}`)}</span>
                      </p>
                      <h3 className={styles.stepTitle}>{t(`home.flow.${step}Title`)}</h3>
                      <p className={styles.stepBody}>{t(`home.flow.${step}Body`)}</p>
                      <div className={styles.stepCard}>
                        <RequisitionCard step={step} decorative />
                      </div>
                      <div className={styles.stepFoot}>
                        <span className={styles.stepBar} aria-hidden>
                          {FLOW_STEPS.map((s, j) => (
                            <span key={s} data-filled={j <= i} />
                          ))}
                        </span>
                        <span className={styles.stepNext}>
                          {next ? t('home.flow.next', { step: t(`home.flow.steps.${next}`) }) : t('home.flow.allDone')}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className={styles.stageColumn} data-journey="stage-column">
              <div className={styles.stage} data-journey="stage" data-step={activeStep}>
                {/* Sits above the card, so the travelling card still lands on the stage box. */}
                <p className={styles.stageCount} aria-hidden>
                  <strong>{pad2(activeIndex + 1)}</strong> / {pad2(FLOW_STEPS.length)}
                </p>
                <RequisitionCard step={activeStep} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
