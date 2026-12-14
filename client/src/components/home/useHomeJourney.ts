import { useEffect, useState, type RefObject } from 'react';

/*
 * Flies the requisition card from the hero into the How it works stage.
 *
 * The travelling card is absolutely positioned inside the journey root, so it
 * scrolls with the page natively and only its progress is scroll-driven (no
 * per-frame lag). Both ends are measured in root coordinates while they are
 * still in normal flow: the hero slot, and the stage column before its sticky
 * card gets stuck. When the stage card reaches its sticky spot the flight is
 * over and the real stage card takes over (`landed`).
 */

interface JourneyRefs {
  root: RefObject<HTMLElement | null>;
  hero: RefObject<HTMLElement | null>;
  heroSlot: RefObject<HTMLElement | null>;
  stageColumn: RefObject<HTMLElement | null>;
  stage: RefObject<HTMLElement | null>;
  traveler: RefObject<HTMLElement | null>;
}

const MEDIA = '(min-width: 1024px) and (prefers-reduced-motion: no-preference)';

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function useHomeJourney(refs: JourneyRefs) {
  const [enabled, setEnabled] = useState(() => typeof window !== 'undefined' && window.matchMedia(MEDIA).matches);
  const [landed, setLanded] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MEDIA);
    const sync = () => setEnabled(mq.matches);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    let frame = 0;
    let wasLanded: boolean | null = null;

    const update = () => {
      frame = 0;
      const root = refs.root.current;
      const hero = refs.hero.current;
      if (!root || !hero) return;

      const rootRect = root.getBoundingClientRect();
      const heroRect = hero.getBoundingClientRect();
      root.style.setProperty('--hero-p', clamp01(-heroRect.top / heroRect.height).toFixed(3));

      const slot = refs.heroSlot.current;
      const column = refs.stageColumn.current;
      const stage = refs.stage.current;
      const traveler = refs.traveler.current;
      if (!enabled || !slot || !column || !stage || !traveler) return;

      const slotRect = slot.getBoundingClientRect();
      const columnRect = column.getBoundingClientRect();
      const stickyTop = parseFloat(getComputedStyle(stage).top) || 0;
      const cardWidth = stage.offsetWidth || 400;

      // Scroll distance from the top of the page until the stage card sticks.
      const flight = columnRect.top + window.scrollY - stickyTop;
      const p = flight > 0 ? clamp01(window.scrollY / flight) : 1;
      const e = easeInOut(p);

      // Ends, in root coordinates. The slot scrolls with the root, so its offset is constant;
      // the column's offset is constant too (only its sticky child moves).
      const fromX = slotRect.left - rootRect.left;
      const fromY = slotRect.top - rootRect.top;
      const fromScale = slotRect.width / cardWidth;
      const toX = columnRect.left - rootRect.left + (column.offsetWidth - cardWidth) / 2;
      const toY = columnRect.top - rootRect.top;

      const arc = Math.sin(Math.PI * e);
      const x = lerp(fromX, toX, e);
      const y = lerp(fromY, toY, e);
      const scale = lerp(fromScale, 1, e) * (1 + 0.06 * arc);
      const tilt = -5 * arc;

      traveler.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      traveler.style.setProperty('--lift', arc.toFixed(3));

      const isLanded = p >= 1;
      if (isLanded !== wasLanded) {
        wasLanded = isLanded;
        setLanded(isLanded);
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const observer = new ResizeObserver(schedule);
    if (refs.root.current) observer.observe(refs.root.current);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
    };
    // Refs are stable objects; only `enabled` changes what the effect does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { enabled, landed: enabled ? landed : true };
}
