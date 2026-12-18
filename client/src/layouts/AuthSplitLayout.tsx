import type { ReactNode } from 'react';
import { Link, Outlet } from 'react-router-dom';
import BrandLockup from '../components/site/BrandLockup.tsx';
import { GlobalFlashBanner } from '../context/FlashContext.tsx';
import styles from './AuthSplitLayout.module.css';

interface AuthSplitLayoutProps {
  /** Plum panel on the right. Hidden below 1024px so the form comes first.
   *  Omit it for a single centred column (password recovery, activation). */
  aside?: ReactNode;
  /** Optional link on the right of the header, e.g. a secondary way in. */
  headerAction?: ReactNode;
  /** Page content. Without it, the nested route renders here. */
  children?: ReactNode;
}

/** Public auth shell: form column on the left, brand panel on the right. */
export default function AuthSplitLayout({ aside, headerAction, children }: AuthSplitLayoutProps) {
  return (
    <div className={aside ? styles.page : `${styles.page} ${styles.single}`}>
      <GlobalFlashBanner />

      <div className={styles.formColumn}>
        <header className={styles.header}>
          <Link to="/" className={styles.brand} aria-label="e-Cunga Portal home">
            <BrandLockup />
          </Link>
          {headerAction ? <div className={styles.headerAction}>{headerAction}</div> : null}
        </header>

        <main className={styles.main}>
          {children ?? <Outlet />}
        </main>
      </div>

      {aside ? <aside className={styles.aside}>{aside}</aside> : null}
    </div>
  );
}
