import { useEffect, useRef, type ReactNode } from 'react';
import styles from './AuthIntro.module.css';
import form from './AuthForm.module.css';

export type AuthIntroIcon = 'key' | 'mail' | 'lock' | 'check' | 'alert';

const ICONS: Record<AuthIntroIcon, ReactNode> = {
  key: (
    <>
      <circle cx="15.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="17" cy="7" r="1.2" fill="currentColor" />
      <path d="M12 12 3.5 20.5M6.5 17.5l2.5 2.5M9.5 14.5l2 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.5 7l8.5 6 8.5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 12.3l2.7 2.7L16 9.7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 7.5v5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="16.3" r="1.1" fill="currentColor" />
    </>
  ),
};

interface AuthIntroProps {
  icon: AuthIntroIcon;
  title: string;
  /** Text under the title. */
  lead: ReactNode;
  /** Move focus to the title, so screen readers announce a screen that replaced another one. */
  focusOnMount?: boolean;
}

/** Centred top of a simple auth screen (password recovery): icon tile, title, text. */
export default function AuthIntro({ icon, title, lead, focusOnMount = false }: AuthIntroProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusOnMount) titleRef.current?.focus();
  }, [focusOnMount]);

  return (
    <div className={styles.intro}>
      <div className={styles.tile} aria-hidden>
        <svg viewBox="0 0 24 24" width={24} height={24} fill="none">
          {ICONS[icon]}
        </svg>
      </div>
      <h1 ref={titleRef} tabIndex={-1} className={form.title}>
        {title}
      </h1>
      <p className={form.lead}>{lead}</p>
    </div>
  );
}
