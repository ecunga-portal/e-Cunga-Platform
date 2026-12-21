import PageHero from '../../components/site/PageHero.tsx';
import SupplierReasons from '../../components/home/SupplierReasons.tsx';
import SupplierSteps from '../../components/home/SupplierSteps.tsx';
import CtaLinks from '../../components/home/CtaLinks.tsx';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './AudiencePages.module.css';

/*
 * /suppliers: for the companies that sell. A split hero with no illustration
 * (who suppliers sell to underneath), why listing products helps, the three
 * supplier steps beside the request inbox, then the next steps as link rows.
 * Never mention supplier fees, nor that suppliers join free (a business decision).
 */

const BUYERS = ['health', 'hotel', 'retail', 'gov'] as const;

export default function SuppliersPage() {
  const { t } = useI18n();

  return (
    <div className={styles.page}>
      <PageHero
        tone="split"
        title={t('suppliersPage.title')}
        accent={t('suppliersPage.titleAccent')}
        lead={t('suppliersPage.lead')}
        actions={[
          { to: '/register?as=supplier', label: t('suppliersPage.primary') },
          { to: '/contact', label: t('suppliersPage.secondary') },
        ]}
      >
        <div className={styles.sellTo}>
          <p className={styles.sellToLabel}>{t('suppliersPage.sellTo')}</p>
          <ul className={styles.buyers}>
            {BUYERS.map((key) => (
              <li key={key}>{t(`suppliersPage.buyers.${key}`)}</li>
            ))}
          </ul>
        </div>
      </PageHero>
      <SupplierReasons />
      <SupplierSteps />
      <CtaLinks
        title={t('suppliersPage.ctaTitle')}
        links={[
          { to: '/register?as=supplier', title: t('suppliersPage.primary'), body: t('suppliersPage.ctaRegisterBody') },
          { to: '/contact', title: t('suppliersPage.secondary'), body: t('suppliersPage.ctaTalkBody') },
        ]}
      />
    </div>
  );
}
