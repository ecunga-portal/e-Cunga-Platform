import type { Translate } from '../i18n/I18nContext.tsx';

export interface PricingPlan {
  name: string;
  amount: string;
  suffix: string;
  isCustom: boolean;
  points: string[];
  /** The plan below this one: its card opens with "Everything in {plan}, plus:". */
  includesFrom?: string;
  cta: string;
  link: string;
  highlight: boolean;
}

/**
 * Same plan rows as /pricing (Essential, Professional, Enterprise) for reuse on the home page.
 * @param t - i18n `t`
 */
export function buildPricingPlans(
  t: Translate,
  billing: 'monthly' | 'annual',
): PricingPlan[] {
  const essentialPts = t('pricing.essentialPts') || [];
  const proPts = t('pricing.professionalPts') || [];
  const entPts = t('pricing.customPts') || [];

  if (billing === 'annual') {
    return [
      {
        name: t('pricing.essential'),
        amount: t('pricing.priceEssYr'),
        suffix: t('pricing.suffixYr'),
        isCustom: false,
        points: essentialPts,
        cta: t('marketing.getStarted'),
        link: '/register?plan=essential',
        highlight: false,
      },
      {
        name: t('pricing.professional'),
        amount: t('pricing.priceProYr'),
        suffix: t('pricing.suffixYr'),
        isCustom: false,
        points: proPts,
        includesFrom: t('pricing.essential'),
        cta: t('marketing.getStarted'),
        link: '/register?plan=professional',
        highlight: true,
      },
      {
        name: t('pricing.enterprise'),
        amount: '',
        suffix: '',
        isCustom: true,
        points: entPts,
        includesFrom: t('pricing.professional'),
        cta: t('pricing.ctaSales'),
        link: '/contact?topic=demo',
        highlight: false,
      },
    ];
  }

  return [
    {
      name: t('pricing.essential'),
      amount: t('pricing.priceEssMo'),
      suffix: t('pricing.suffixMo'),
      isCustom: false,
      points: essentialPts,
      cta: t('marketing.getStarted'),
      link: '/register?plan=essential',
      highlight: false,
    },
    {
      name: t('pricing.professional'),
      amount: t('pricing.priceProMo'),
      suffix: t('pricing.suffixMo'),
      isCustom: false,
      points: proPts,
      includesFrom: t('pricing.essential'),
      cta: t('marketing.getStarted'),
      link: '/register?plan=professional',
      highlight: true,
    },
    {
      name: t('pricing.enterprise'),
      amount: '',
      suffix: '',
      isCustom: true,
      points: entPts,
      includesFrom: t('pricing.professional'),
      cta: t('pricing.ctaSales'),
      link: '/contact?topic=demo',
      highlight: false,
    },
  ];
}
