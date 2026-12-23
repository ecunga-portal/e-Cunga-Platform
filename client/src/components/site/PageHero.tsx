import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import styles from './PageHero.module.css';

/*
 * The band that opens an audience page (/facilities, /suppliers, /contact).
 * Copy on the left (h1, one line, buttons) and an optional illustration on the
 * right, which phones drop. Every tone continues the header's plum like the home
 * hero (white + ghost buttons); pages differ in layout (`tone`):
 * - `plum`: copy on the left, art on the right.
 * - `bento`: the title across the top (light `accent` phrase), then two tiles:
 *   the lead and buttons on a white-tinted tile, the illustration on a warm tile (/facilities).
 * - `split`: no illustration; the title on the left, the lead and buttons on
 *   the right, `children` in a row underneath (/suppliers).
 */

export interface PageHeroAction {
  to: string;
  label: string;
}

interface PageHeroProps {
  title: string;
  lead: string;
  actions?: PageHeroAction[];
  /** A decorative illustration (aria-hidden), shown from 768px up. */
  art?: ReactNode;
  /** Extra content under the lead, such as a reply-time note. */
  children?: ReactNode;
  tone?: 'plum' | 'bento' | 'split';
  /** Words appended to the title in a lighter plum, e.g. "in one place". */
  accent?: string;
}

export default function PageHero({ title, lead, actions = [], art, children, tone = 'plum', accent }: PageHeroProps) {
  return (
    <section className={styles.hero} data-tone={tone}>
      <div className={art ? `${styles.inner} ${styles.withArt}` : styles.inner}>
        <div className={styles.copy}>
          <h1 className={styles.title}>
            {title}
            {accent ? (
              <>
                {' '}
                <span className={styles.accent}>{accent}</span>
              </>
            ) : null}
          </h1>
          {/* Only the bento tone gives this wrapper a box of its own */}
          <div className={styles.body}>
            <p className={styles.lead}>{lead}</p>
            {children}
            {actions.length ? (
              <div className={styles.actions}>
                {actions.map((action, i) => (
                  <Link key={action.to} to={action.to} className={i === 0 ? styles.btnLight : styles.btnGhost}>
                    {action.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        {art ? (
          <div className={styles.art} aria-hidden>
            {art}
          </div>
        ) : null}
      </div>
    </section>
  );
}
