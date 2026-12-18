import { forwardRef } from 'react';
import RequisitionCard from './RequisitionCard.tsx';
import type { JourneyView } from './usePageJourney.ts';
import styles from './JourneyTraveler.module.css';

/*
 * The requisition card that travels down the landing page. usePageJourney
 * moves it (transform, opacity) and says what it shows (`view`). Decorative:
 * every state it passes through is also on the page in its own section.
 */

const JourneyTraveler = forwardRef<HTMLDivElement, { view: JourneyView }>(function JourneyTraveler({ view }, ref) {
  return (
    <div ref={ref} className={styles.traveler} aria-hidden>
      <div className={styles.inner}>
        {view.variant === 'draft' ? (
          <RequisitionCard step="request" draft decorative />
        ) : (
          <RequisitionCard step={view.step} decorative />
        )}
      </div>
    </div>
  );
});

export default JourneyTraveler;
