import type { ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './SupplierReasons.module.css';

/*
 * /suppliers: why list your products, as four short cards under the hero.
 * Never mention supplier fees, nor that suppliers join free (a business decision).
 */

const REASONS = ['seen', 'connect', 'inbox', 'pay'] as const;

const ICONS: Record<(typeof REASONS)[number], ReactNode> = {
  seen: (
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Zm9.5 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
  ),
  connect: <path d="M9 7.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm12 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM8.5 9.5l7 5M15 6h4v4M19 6l-5 5" />,
  inbox: <path d="M3.5 13.5 6 5.5h12l2.5 8M3.5 13.5V18a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-4.5M3.5 13.5h5l1 2h5l1-2h5" />,
  pay: <path d="M3 7.5h18v10H3zM3 11h18M7 15h3" />,
};

export default function SupplierReasons() {
  const { t } = useI18n();

  return (
    <section className={styles.section} aria-labelledby="supplier-reasons-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <h2 id="supplier-reasons-title" className={styles.title}>
            {t('suppliersPage.reasonsTitle')}
          </h2>
          <p className={styles.lead}>{t('suppliersPage.reasonsLead')}</p>
        </header>

        <ul className={styles.grid}>
          {REASONS.map((key) => (
            <li key={key} className={styles.card}>
              <span className={styles.icon}>
                <svg
                  viewBox="0 0 24 24"
                  width={22}
                  height={22}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  {ICONS[key]}
                </svg>
              </span>
              <h3 className={styles.cardTitle}>{t(`home.suppliers.${key}Title`)}</h3>
              <p className={styles.cardBody}>{t(`home.suppliers.${key}Body`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
