import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { buildPricingPlans } from '../../utils/buildPricingPlans.ts';
import styles from './PricingSection.module.css';

/*
 * Pricing: the three plans with a monthly / annual switch. This is the only
 * place prices appear: the /pricing page, where its title is the page's h1.
 * A short plum band (continuing the header) holds the title and the switch;
 * the plan cards rise out of it onto white. Essential lists its features;
 * each plan above it opens with "Everything in {plan}, plus:" and lists only
 * what it adds.
 */

type Billing = Parameters<typeof buildPricingPlans>[1];

function Check() {
  return (
    <svg viewBox="0 0 20 20" width={16} height={16} fill="none" aria-hidden>
      <path d="m5 10.5 3.2 3L15 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function PricingSection({ as: Title = 'h2' }: { as?: 'h1' | 'h2' }) {
  const { t } = useI18n();
  const [billing, setBilling] = useState<Billing>('monthly');
  const plans = useMemo(() => buildPricingPlans(t, billing), [t, billing]);

  return (
    <section id="pricing" className={styles.section} aria-labelledby="pricing-title">
      <div className={styles.band}>
        <header className={`${styles.inner} ${styles.head}`}>
          <Title id="pricing-title" className={styles.title}>
            {t('pricing.heroTitle')}
          </Title>
          <p className={styles.lead}>{t('pricing.heroSub')}</p>

          <div className={styles.billing}>
            <div className={styles.toggle} role="group" aria-label={t('pricing.billingAria')}>
              {(['monthly', 'annual'] as const).map((period) => (
                <button
                  key={period}
                  type="button"
                  className={billing === period ? `${styles.toggleBtn} ${styles.toggleOn}` : styles.toggleBtn}
                  aria-pressed={billing === period}
                  onClick={() => setBilling(period)}
                >
                  {t(`pricing.${period}`)}
                </button>
              ))}
            </div>
            <span className={styles.save}>{t('pricing.saveBadge')}</span>
          </div>
        </header>
      </div>

      <div className={styles.inner}>
        <ul className={styles.grid}>
          {plans.map((plan) => (
            <li key={plan.name} className={plan.highlight ? `${styles.card} ${styles.cardHighlight}` : styles.card}>
              <div className={styles.cardHead}>
                <h3 className={styles.tier}>{plan.name}</h3>
                {plan.highlight ? <span className={styles.popular}>{t('pricing.mostPopular')}</span> : null}
              </div>
              <p className={styles.price}>
                {plan.isCustom ? (
                  <span className={styles.amount}>{t('pricing.custom')}</span>
                ) : (
                  <>
                    <span className={styles.amount}>{plan.amount}</span>
                    <span className={styles.unit}>
                      {t('pricing.currencyFrw')}
                      {plan.suffix}
                    </span>
                  </>
                )}
              </p>
              <Link to={plan.link} className={plan.highlight ? styles.btnPrimary : styles.btnOutline}>
                {plan.cta}
              </Link>
              <div className={styles.features}>
                {plan.includesFrom ? (
                  <p className={styles.includesFrom}>{t('pricing.everythingIn', { plan: plan.includesFrom })}</p>
                ) : null}
                <ul className={styles.points}>
                  {plan.points.map((point) => (
                    <li key={point} className={styles.point}>
                      <span className={styles.check}>
                        <Check />
                      </span>
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
