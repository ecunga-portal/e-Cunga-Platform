import { useI18n } from '../../i18n/I18nContext.tsx';
import SupplierInboxArt from './SupplierInboxArt.tsx';
import styles from './SupplierSteps.module.css';

/*
 * /suppliers: how it works for a supplier. A centred title, then three
 * numbered cards beside the supplier's request inbox (hidden on phones),
 * both the same height. Each registration waits for admin approval, so
 * step one says so.
 */

const STEPS = ['register', 'list', 'answer'] as const;

export default function SupplierSteps() {
  const { t } = useI18n();

  return (
    <section className={styles.section} aria-labelledby="supplier-steps-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <h2 id="supplier-steps-title" className={styles.title}>
            {t('suppliersPage.stepsTitle')}
          </h2>
          <p className={styles.lead}>{t('suppliersPage.stepsLead')}</p>
        </header>

        <div className={styles.body}>
          <div className={styles.art} aria-hidden>
            <SupplierInboxArt />
          </div>

          <ol className={styles.steps}>
            {STEPS.map((key, i) => (
              <li key={key} className={styles.step}>
                <span className={styles.number} aria-hidden>
                  {i + 1}
                </span>
                <h3 className={styles.stepTitle}>{t(`suppliersPage.steps.${key}Title`)}</h3>
                <p className={styles.stepBody}>{t(`suppliersPage.steps.${key}Body`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
