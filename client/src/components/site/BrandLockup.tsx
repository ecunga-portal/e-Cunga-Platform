import styles from './BrandLockup.module.css';

interface BrandLockupProps {
  /** md: auth pages. lg: the public site header. */
  size?: 'md' | 'lg';
  /** inverse: light name and a ringed mark for dark backgrounds (the header and footer). */
  tone?: 'default' | 'inverse';
}

/** Plum "E" mark + e-Cunga name in the brand font. Decorative: label the link around it. */
export default function BrandLockup({ size = 'md', tone = 'default' }: BrandLockupProps) {
  const className = [styles.lockup, size === 'lg' && styles.lg, tone === 'inverse' && styles.inverse].filter(Boolean).join(' ');
  return (
    <span className={className} aria-hidden>
      <img src="/favicon.svg" alt="" width={28} height={28} className={styles.mark} />
      <span className={styles.name}>e-Cunga</span>
    </span>
  );
}
