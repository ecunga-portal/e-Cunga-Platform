import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './SupplierInboxArt.module.css';

/*
 * The supplier's request inbox, drawn in HTML/CSS for the /suppliers hero
 * (decorative: PageHero hides it from screen readers). Sample data stays
 * illustrative (REQ-0142, "Organization A").
 */

const REQUESTS = [
  { id: 'REQ-0142', org: 'A', item: 'artItemA', status: 'requested' },
  { id: 'REQ-0139', org: 'B', item: 'artItemB', status: 'approved' },
  { id: 'REQ-0131', org: 'C', item: 'artItemC', status: 'paid' },
] as const;

const STATUS_CLASS = {
  requested: styles.statusWarning,
  approved: styles.statusInfo,
  paid: styles.statusSuccess,
};

function Check() {
  return (
    <svg viewBox="0 0 20 20" width={16} height={16} fill="none" aria-hidden>
      <path d="m5 10.5 3.2 3L15 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function SupplierInboxArt() {
  const { t } = useI18n();

  return (
    <div className={styles.art}>
      <div className={styles.inbox}>
        <div className={styles.inboxHead}>
          <p className={styles.inboxTitle}>{t('home.suppliers.artTitle')}</p>
          <p className={styles.inboxSub}>{t('home.suppliers.artSub')}</p>
        </div>
        <ul className={styles.rows}>
          {REQUESTS.map((req, i) => (
            <li key={req.id} className={i === 0 ? `${styles.row} ${styles.rowOpen}` : styles.row}>
              <span className={styles.avatar}>{req.org}</span>
              <div className={styles.rowText}>
                <p className={styles.rowOrg}>{t(`home.suppliers.artOrg${req.org}`)}</p>
                <p className={styles.rowMeta}>
                  <span className={styles.mono}>{req.id}</span> · {t(`home.suppliers.${req.item}`)}
                </p>
              </div>
              <span className={`${styles.status} ${STATUS_CLASS[req.status]}`}>
                {t(`home.suppliers.status${req.status[0].toUpperCase()}${req.status.slice(1)}`)}
              </span>
              {i === 0 ? <span className={styles.rowAction}>{t('home.suppliers.artAction')}</span> : null}
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.toast}>
        <span className={styles.toastIcon}>
          <Check />
        </span>
        <span>
          <span className={styles.mono}>REQ-0131</span> · {t('home.suppliers.statusPaid')}
        </span>
      </div>
    </div>
  );
}
