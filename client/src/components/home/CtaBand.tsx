import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/I18nContext.tsx';
import styles from './CtaBand.module.css';

/*
 * The last word before the footer. Each page says it its own way:
 * - `card` (home, the default): a slim plum card with a white and a ghost button.
 * - `open` (facilities): no card, straight on white; big title on the
 *   left, a plum and an outline button on the right.
 * Contact details live on /contact and in the footer, so they aren't repeated.
 */

interface CtaAction {
  to: string;
  label: string;
}

interface CtaBandProps {
  title?: string;
  lead?: string;
  primary?: CtaAction;
  secondary?: CtaAction;
  variant?: 'card' | 'open';
}

export default function CtaBand({ title, lead, primary, secondary, variant = 'card' }: CtaBandProps) {
  const { t } = useI18n();
  const main = primary ?? { to: '/register', label: t('home.cta.primary') };
  const other = secondary ?? { to: '/contact?topic=demo', label: t('home.cta.secondary') };

  return (
    <section className={styles.section} data-variant={variant} aria-labelledby="cta-title">
      <div className={styles.card}>
        <div className={styles.copy}>
          <h2 id="cta-title" className={styles.title}>
            {title ?? t('home.cta.title')}
          </h2>
          <p className={styles.lead}>{lead ?? t('home.cta.lead')}</p>
        </div>
        <div className={styles.actions}>
          <Link to={main.to} className={styles.primary}>
            {main.label}
          </Link>
          <Link to={other.to} className={styles.secondary}>
            {other.label}
          </Link>
        </div>
      </div>
    </section>
  );
}
