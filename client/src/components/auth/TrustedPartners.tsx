import { useI18n } from '../../i18n/I18nContext.tsx';
import { useTrustedPartners } from '../../hooks/useTrustedPartners.ts';
import styles from './TrustedPartners.module.css';

/** Up to four admin-managed partner logos. Renders nothing until there are some. */
export default function TrustedPartners() {
  const { t } = useI18n();
  const partners = useTrustedPartners().slice(0, 4);
  if (partners.length === 0) return null;

  return (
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
  );
}
