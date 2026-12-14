import { useRef, useState, type KeyboardEvent } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './RoleTabs.module.css';

/*
 * For every role: one tab per role in the organization. Each panel lists what
 * that person does and a sketch of their workspace, whose side menu uses the
 * dashboard's real menu labels (nav.<role>.*).
 */

const ROLES = [
  { key: 'clerk', menu: ['dashboard', 'inventory', 'expiry', 'materials', 'usage', 'reports'], active: 'inventory' },
  { key: 'supervisor', menu: ['dashboard', 'approvals', 'team', 'suppliers', 'visibility', 'reports'], active: 'approvals' },
  { key: 'accountant', menu: ['dashboard', 'approvals', 'invoices', 'payments', 'reports'], active: 'payments' },
] as const;

const TASKS = [1, 2, 3, 4] as const;

type RoleKey = (typeof ROLES)[number]['key'];

function Check() {
  return (
    <svg viewBox="0 0 20 20" width={16} height={16} fill="none" aria-hidden>
      <path d="m5 10.5 3.2 3L15 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function RoleTabs() {
  const { t } = useI18n();
  const [current, setCurrent] = useState<RoleKey>('clerk');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Arrow keys, Home and End move between tabs (automatic activation).
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = ROLES.findIndex((r) => r.key === current);
    const last = ROLES.length - 1;
    const next =
      e.key === 'ArrowRight' ? (i === last ? 0 : i + 1)
      : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : -1;
    if (next < 0) return;
    e.preventDefault();
    setCurrent(ROLES[next].key);
    tabRefs.current[next]?.focus();
  };

  const role = ROLES.find((r) => r.key === current) ?? ROLES[0];

  return (
    <section id="roles" className={styles.section} aria-labelledby="roles-title">
      <div className={styles.inner}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>{t('home.roles.eyebrow')}</p>
          <h2 id="roles-title" className={styles.title}>
            {t('home.roles.title')}
          </h2>
          <p className={styles.lead}>{t('home.roles.lead')}</p>
        </header>

        <div className={styles.tabs} role="tablist" aria-label={t('home.roles.tabsAria')} onKeyDown={onKeyDown}>
          {ROLES.map((r, i) => (
            <button
              key={r.key}
              ref={(node) => {
                tabRefs.current[i] = node;
              }}
              type="button"
              role="tab"
              id={`role-tab-${r.key}`}
              aria-selected={current === r.key}
              aria-controls="role-panel"
              tabIndex={current === r.key ? 0 : -1}
              className={current === r.key ? `${styles.tab} ${styles.tabOn}` : styles.tab}
              onClick={() => setCurrent(r.key)}
            >
              {t(`home.roles.${r.key}Tab`)}
            </button>
          ))}
        </div>

        <div
          id="role-panel"
          role="tabpanel"
          aria-labelledby={`role-tab-${role.key}`}
          className={styles.panel}
          key={role.key}
        >
          <div className={styles.copy}>
            <h3 className={styles.roleName}>{t(`home.roles.${role.key}Name`)}</h3>
            <p className={styles.summary}>{t(`home.roles.${role.key}Summary`)}</p>
            <ul className={styles.tasks}>
              {TASKS.map((n) => (
                <li key={n} className={styles.task}>
                  <span className={styles.taskIcon}>
                    <Check />
                  </span>
                  {t(`home.roles.${role.key}Task${n}`)}
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.screen} aria-hidden>
            <div className={styles.screenBar}>
              <span />
              <span />
              <span />
            </div>
            <div className={styles.screenBody}>
              <ul className={styles.menu}>
                {role.menu.map((item) => (
                  <li key={item} className={item === role.active ? `${styles.menuItem} ${styles.menuOn}` : styles.menuItem}>
                    {t(`nav.${role.key}.${item}`)}
                  </li>
                ))}
              </ul>
              <div className={styles.content}>
                <p className={styles.contentTitle}>{t(`nav.${role.key}.${role.active}`)}</p>
                {[0, 1, 2, 3].map((n) => (
                  <div key={n} className={styles.line}>
                    <span className={styles.lineAvatar} />
                    <span className={styles.lineText} />
                    <span className={n === 0 ? `${styles.lineTag} ${styles.lineTagOn}` : styles.lineTag} />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
