import styles from './BrandLockup.module.css';

interface BrandLockupProps {
  /** md: auth pages. lg: the public site header. */
  size?: 'md' | 'lg';
}

/** Plum "E" mark + e-Cunga name in the brand font. Decorative: label the link around it. */
export default function BrandLockup({ size = 'md' }: BrandLockupProps) {
  return (
    <span className={size === 'lg' ? `${styles.lockup} ${styles.lg}` : styles.lockup} aria-hidden>
      <img src="/favicon.svg" alt="" width={28} height={28} className={styles.mark} />
      <span className={styles.name}>e-Cunga</span>
    </span>
  );
}
