import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './SupplierSection.module.css';

/*
 * For suppliers: the other side of e-Cunga. Copy on the left, an illustrated
 * supplier inbox on a plum panel on the right. Sample data stays illustrative
 * (REQ-0142, "Organization A"). On desktop the top row is the request the
 * sectors section handed on: it drops in as the inbox scrolls into view
 * (--arrive, set by usePageJourney).
 */

const POINTS = ['list', 'inbox', 'docs', 'pay'] as const;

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

export default function SupplierSection() {
  const { t } = useI18n();

  return (
    <section id="for-suppliers" className={styles.section} aria-labelledby="for-suppliers-title">
      <div className={styles.inner}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>{t('home.suppliers.eyebrow')}</p>
          <h2 id="for-suppliers-title" className={styles.title}>
            {t('home.suppliers.title')}
          </h2>
          <p className={styles.lead}>{t('home.suppliers.lead')}</p>

          <ul className={styles.points}>
            {POINTS.map((key) => (
              <li key={key} className={styles.point}>
                <span className={styles.pointIcon}>
                  <Check />
                </span>
                <div>
                  <h3 className={styles.pointTitle}>{t(`home.suppliers.${key}Title`)}</h3>
                  <p className={styles.pointBody}>{t(`home.suppliers.${key}Body`)}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className={styles.actions}>
            <Link to="/register?as=supplier" className={styles.btnPrimary}>
              {t('home.suppliers.cta')}
            </Link>
            <Link to="/contact" className={styles.btnOutline}>
              {t('home.suppliers.secondary')}
            </Link>
          </div>
        </div>

        <div className={styles.art} aria-hidden>
          <div className={styles.inbox}>
            <div className={styles.inboxHead}>
              <p className={styles.inboxTitle}>{t('home.suppliers.artTitle')}</p>
              <p className={styles.inboxSub}>{t('home.suppliers.artSub')}</p>
            </div>
            <ul className={styles.rows}>
              {REQUESTS.map((req, i) => (
                <li
                  key={req.id}
                  className={i === 0 ? `${styles.row} ${styles.rowOpen}` : styles.row}
                  data-journey={i === 0 ? 'supplier' : undefined}
                >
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
      </div>
    </section>
  );
}
