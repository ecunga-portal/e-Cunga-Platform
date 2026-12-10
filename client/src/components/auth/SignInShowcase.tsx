import { useEffect, useState, type ComponentType } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { useTrustedPartners } from '../../hooks/useTrustedPartners.ts';
import { ApprovalArt, PaymentArt, ProformaArt, StockArt } from './ShowcaseArt.tsx';
import styles from './SignInShowcase.module.css';

const SLIDES: { id: string; Art: ComponentType }[] = [
  { id: 'stock', Art: StockArt },
  { id: 'approval', Art: ApprovalArt },
  { id: 'proforma', Art: ProformaArt },
  { id: 'payment', Art: PaymentArt },
];

const INTERVAL_MS = 6000;

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden fill="none">
      <path
        d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Plum panel beside the sign-in form: a slow carousel of product moments. It holds still on hover,
 * on keyboard focus, and for people who prefer reduced motion. */
export default function SignInShowcase() {
  const { t } = useI18n();
  const partners = useTrustedPartners().slice(0, 4);
  const [index, setIndex] = useState(0);
  const [stopped] = useState(prefersReducedMotion);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const count = SLIDES.length;
  const go = (next: number) => setIndex((next + count) % count);

  useEffect(() => {
    if (stopped || hovered || focused) return;
    const id = window.setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % count);
    }, INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [stopped, hovered, focused, count]);

  return (
    <div className={styles.panel}>
      <section
        className={styles.carousel}
        aria-roledescription="carousel"
        aria-label={t('auth.showcaseLabel')}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
        }}
      >
        <div className={styles.slides} aria-live={stopped ? 'polite' : 'off'}>
          {SLIDES.map(({ id, Art }, i) => (
            <div
              key={id}
              className={styles.slide}
              data-active={i === index}
              role="group"
              aria-roledescription="slide"
              aria-label={t('auth.showcaseSlideOf').replace('{n}', String(i + 1)).replace('{total}', String(count))}
              aria-hidden={i !== index}
            >
              <div className={styles.art}>
                <Art />
              </div>
              <h2 className={styles.title}>{t(`auth.showcase_${id}_title`)}</h2>
              <p className={styles.text}>{t(`auth.showcase_${id}_text`)}</p>
            </div>
          ))}
        </div>

        <div className={styles.controls}>
          <button type="button" className={styles.arrow} onClick={() => go(index - 1)} aria-label={t('auth.showcasePrev')}>
            <Chevron dir="left" />
          </button>
          <div className={styles.dots}>
            {SLIDES.map(({ id }, i) => (
              <button
                key={id}
                type="button"
                className={styles.dot}
                aria-current={i === index}
                aria-label={t('auth.showcaseGoTo').replace('{n}', String(i + 1))}
                onClick={() => go(i)}
              />
            ))}
          </div>
          <button type="button" className={styles.arrow} onClick={() => go(index + 1)} aria-label={t('auth.showcaseNext')}>
            <Chevron dir="right" />
          </button>
        </div>
      </section>

      {partners.length > 0 ? (
        <div className={styles.partners}>
          <p className={styles.partnersLabel}>{t('auth.trustedBy')}</p>
          <ul className={styles.partnerList}>
            {partners.map((p) => (
              <li key={p.name} className={styles.partner}>
                <img src={p.logo} alt={p.name} loading="lazy" decoding="async" />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
