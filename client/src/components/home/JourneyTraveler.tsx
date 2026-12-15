import { forwardRef } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import RequisitionCard from './RequisitionCard.tsx';
import type { JourneyView } from './usePageJourney.ts';
import styles from './JourneyTraveler.module.css';

/*
 * The requisition card that travels down the landing page. usePageJourney
 * moves it (transform, opacity) and says what it shows (`view`). Decorative:
 * every state it passes through is also on the page in its own section.
 */

/** "Requested by …" for each sector card, in SectorSection's order. */
export const SECTOR_REQUESTERS = ['byHealth', 'byHotel', 'byRetail', 'byPublic'] as const;

const JourneyTraveler = forwardRef<HTMLDivElement, { view: JourneyView }>(function JourneyTraveler({ view }, ref) {
  const { t } = useI18n();

  return (
    <div ref={ref} className={styles.traveler} aria-hidden>
      <div className={styles.inner}>
        {view.variant === 'draft' ? (
          <RequisitionCard step="request" draft decorative />
        ) : view.variant === 'sector' ? (
          <RequisitionCard step="request" requestedBy={t(`home.journey.${SECTOR_REQUESTERS[view.sector]}`)} decorative />
        ) : (
          <RequisitionCard step={view.step} decorative />
        )}
      </div>
    </div>
  );
});

export default JourneyTraveler;
