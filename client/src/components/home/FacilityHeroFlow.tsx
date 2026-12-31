import { useI18n } from '../../i18n/I18nContext.tsx';
import { FLOW_STEPS } from './RequisitionCard.tsx';
import styles from './FacilityHeroFlow.module.css';

/*
 * /facilities hero: the five steps of an order as a small rail inside the
 * text tile, filling the room the tile has beside the stock overview.
 * Decorative (the steps section below lists them properly), desktop only:
 * on smaller screens the tiles stack and there is no room to fill.
 */

export default function FacilityHeroFlow() {
  const { t } = useI18n();

  return (
    <ol className={styles.flow} aria-hidden>
      {FLOW_STEPS.map((step) => (
        <li key={step} className={styles.step}>
          <span className={styles.dot} />
          {t(`home.flow.steps.${step}`)}
        </li>
      ))}
    </ol>
  );
}
