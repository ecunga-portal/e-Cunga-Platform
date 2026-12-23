import { useEffect, useState, type RefObject } from 'react';
import type { FlowStep } from './RequisitionCard.tsx';

/*
 * The requisition card's trip down the home page (desktop, motion allowed).
 * The rule: the card only travels through clear space.
 *
 *   hero → How it works (the sticky stage card takes over and steps to Closed)
 *   → Features (drops straight down into the Reports tile and becomes this
 *     month's spending bar, where the trip ends; the low stock row restocks
 *     on its own).
 *
 * The travelling card is absolutely positioned inside the page root, so it
 * scrolls with the page natively and only its progress is scroll-driven. Each
 * stop is an element marked `data-journey="…"`; positions are measured live in
 * root coordinates every frame. Stops react through the `--arrive` CSS variable
 * the hook sets on them; `data-journey-phase="stage"` on the root shows the
 * real stage card while the traveller is hidden. With the journey off, none of
 * this is set and every stop shows its finished state.
 */

export type JourneyView = { variant: 'flow'; step: FlowStep };

interface Pose {
  x: number;
  y: number;
  scale: number;
}

const MEDIA = '(min-width: 1024px) and (prefers-reduced-motion: no-preference)';

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const progress = (y: number, from: number, to: number) => (to > from ? clamp01((y - from) / (to - from)) : 1);

const viewKey = (v: JourneyView) => v.step;

export function usePageJourney(root: RefObject<HTMLElement | null>, traveler: RefObject<HTMLElement | null>) {
  const [enabled, setEnabled] = useState(() => typeof window !== 'undefined' && window.matchMedia(MEDIA).matches);
  const [view, setView] = useState<JourneyView>({ variant: 'flow', step: 'request' });

  useEffect(() => {
    const mq = window.matchMedia(MEDIA);
    const sync = () => setEnabled(mq.matches);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const rootEl = root.current;
    if (!rootEl) return undefined;

    const find = (name: string) => rootEl.querySelector<HTMLElement>(`[data-journey="${name}"]`);

    // Remove everything the journey sets, so each stop falls back to its finished state.
    const reset = () => {
      delete rootEl.dataset.journeyPhase;
      find('stock')?.style.removeProperty('--arrive');
      find('report')?.style.removeProperty('--arrive');
    };

    let frame = 0;
    let lastKey = '';

    const show = (next: JourneyView) => {
      const key = viewKey(next);
      if (key !== lastKey) {
        lastKey = key;
        setView(next);
      }
    };

    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const vh = window.innerHeight;

      const hero = find('hero');
      if (hero) {
        const r = hero.getBoundingClientRect();
        rootEl.style.setProperty('--hero-p', clamp01(-r.top / r.height).toFixed(3));
      }
      if (!enabled) return;

      const card = traveler.current;
      const heroSlot = find('hero-slot');
      const column = find('stage-column');
      const stage = find('stage');
      const stock = find('stock');
      const report = find('report');
      if (!card || !heroSlot || !column || !stage || !stock || !report) return;

      const rootRect = rootEl.getBoundingClientRect();
      const cardW = stage.offsetWidth || 400;
      const cardH = card.offsetHeight || 260;
      const docTop = (el: HTMLElement) => el.getBoundingClientRect().top + y;
      const fit = (el: HTMLElement): Pose => {
        const r = el.getBoundingClientRect();
        return { x: r.left - rootRect.left, y: r.top - rootRect.top, scale: r.width / cardW };
      };
      // A stop's progress while it moves up the screen from `from` to `to` (fractions of the viewport).
      const onScreen = (el: HTMLElement, from: number, to: number) => progress(y, docTop(el) - from * vh, docTop(el) - to * vh);

      // The low stock row restocks as it scrolls in, wherever the card is.
      const stockArrive = onScreen(stock, 0.85, 0.6);

      // ---- The travelling card's stops ----
      const stickyTop = parseFloat(getComputedStyle(stage).top) || 0;
      const colRect = column.getBoundingClientRect();
      const colTop = colRect.top + y;
      const stageX = colRect.left - rootRect.left + (column.offsetWidth - cardW) / 2;
      const atStage = colTop - stickyTop; // the stage card sticks
      const leaveStage = colTop + column.offsetHeight - stage.offsetHeight - stickyTop; // …and lets go
      const stageIn: Pose = { x: stageX, y: colRect.top - rootRect.top, scale: 1 };
      const stageOut: Pose = { ...stageIn, y: stageIn.y + column.offsetHeight - stage.offsetHeight };

      // Into this month's bar: the card shrinks to the bar's width, centred on it, its foot on the bar's top.
      const barRect = report.getBoundingClientRect();
      const barScale = barRect.width / cardW;
      const reportPose: Pose = {
        x: barRect.left - rootRect.left,
        y: barRect.top - rootRect.top - cardH * barScale,
        scale: barScale,
      };
      const atReport = Math.max(docTop(report) - 0.6 * vh, leaveStage + 1);

      // ---- Where the card is now ----
      let pose = stageIn;
      let opacity = 1;
      let lift = 0;
      let next: JourneyView = { variant: 'flow', step: 'request' };
      let reportArrive = 0;

      if (y < atStage) {
        // Vertical position is linear in scroll, so the card keeps pace with the page and stays on
        // screen; sideways movement and scale ease, which bends the path into a curve.
        const from = fit(heroSlot);
        const p = progress(y, 0, atStage);
        const e = easeInOut(p);
        lift = Math.sin(Math.PI * e);
        pose = { x: lerp(from.x, stageIn.x, e), y: lerp(from.y, stageIn.y, p), scale: lerp(from.scale, stageIn.scale, e) * (1 + 0.06 * lift) };
      } else if (y < leaveStage) {
        opacity = 0; // the real stage card is showing
      } else if (y < atReport) {
        // Closed: drop straight down into the Reports tile, shrinking early so it is small before it
        // reaches the tile, and become this month's bar, which grows as the card lands.
        const p = progress(y, leaveStage, atReport);
        const shrink = 1 - (1 - p) ** 3;
        const e = easeInOut(p);
        lift = Math.sin(Math.PI * p) * 0.6;
        pose = { x: lerp(stageOut.x, reportPose.x, e), y: lerp(stageOut.y, reportPose.y, p), scale: lerp(1, reportPose.scale, shrink) };
        opacity = 1 - clamp01((p - 0.8) / 0.2);
        reportArrive = clamp01((p - 0.7) / 0.3);
        next = { variant: 'flow', step: (stage.dataset.step as FlowStep | undefined) ?? 'close' };
      } else {
        // The trip is over: the card is this month's bar.
        opacity = 0;
        reportArrive = 1;
        next = { variant: 'flow', step: 'close' };
      }

      // ---- Apply ----
      rootEl.dataset.journeyPhase = y >= atStage && y < leaveStage ? 'stage' : 'fly';
      stock.style.setProperty('--arrive', stockArrive.toFixed(3));
      report.style.setProperty('--arrive', reportArrive.toFixed(3));

      card.style.transform = `translate3d(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px, 0) rotate(${(-5 * lift).toFixed(2)}deg) scale(${pose.scale.toFixed(4)})`;
      card.style.opacity = opacity.toFixed(3);
      card.style.visibility = opacity <= 0.001 ? 'hidden' : 'visible';
      card.style.setProperty('--lift', lift.toFixed(3));
      show(next);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    if (!enabled) reset();
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(rootEl);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
      reset();
    };
    // Refs are stable objects; only `enabled` changes what the effect does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return { enabled, view };
}
