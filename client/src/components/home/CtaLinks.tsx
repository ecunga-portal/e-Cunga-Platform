import { Link } from 'react-router-dom';
import styles from './CtaLinks.module.css';

/*
 * A closing call to action with no card: a heading, then each next step as a
 * full-width link row between thin rules (title, one line, arrow). The first
 * row is the main one, in plum. Used on /suppliers; CtaBand covers the others.
 */

export interface CtaLink {
  to: string;
  title: string;
  body: string;
}

export default function CtaLinks({ title, links }: { title: string; links: CtaLink[] }) {
  return (
    <section className={styles.section} aria-labelledby="cta-links-title">
      <div className={styles.inner}>
        <h2 id="cta-links-title" className={styles.title}>
          {title}
        </h2>
        <ul className={styles.list}>
          {links.map((link, i) => (
            <li key={link.to}>
              <Link to={link.to} className={i === 0 ? `${styles.row} ${styles.main}` : styles.row}>
                <span className={styles.rowTitle}>{link.title}</span>
                <span className={styles.rowBody}>{link.body}</span>
                <span className={styles.arrow} aria-hidden>
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
