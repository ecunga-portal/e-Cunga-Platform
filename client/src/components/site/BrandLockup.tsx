import styles from './BrandLockup.module.css';

/** Plum "E" mark + e-Cunga name in the brand font. Decorative: label the link around it. */
export default function BrandLockup() {
  return (
    <span className={styles.lockup} aria-hidden>
      <img src="/favicon.svg" alt="" width={28} height={28} className={styles.mark} />
      <span className={styles.name}>e-Cunga</span>
    </span>
  );
}
