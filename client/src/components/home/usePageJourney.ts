import { useEffect, useState, type RefObject } from 'react';
import type { FlowStep } from './RequisitionCard.tsx';

/*
 * The requisition card's trip down the landing page (desktop, motion allowed):
 *
 *   hero → How it works (the sticky stage card takes over and steps to Closed)
 *   → Features (folds into the "Syringes 5 ml" stock row, which fills up)
 *   → Sectors (glides across the four sector cards, its requester changing)
 *   → For suppliers (lands as the top row of the supplier inbox)
 *   → Pricing and FAQ (a small chip waits in the right margin)
 *   → Contact (grows into REQ-0143, "Your first request", and stays there).
 *
 * The travelling card is absolutely positioned inside the page root, so it
 * scrolls with the page natively and only its progress is scroll-driven. Each
 * stop is an element marked `data-journey="…"`; positions are measured live in
 * root coordinates every frame. Stops react through CSS variables the hook
 * sets on them (`--arrive`, `--park`) and `data-current` on the sector cards;
 * `data-journey-phase="stage"` on the root shows the real stage card while
 * the traveller is hidden. With the journey off, none of this is set and every
 * stop shows its finished state.
 */

export type JourneyView = { variant: 'flow'; step: FlowStep } | { variant: 'sector'; sector: number } | { variant: 'draft' };

interface Pose {
  x: number;
  y: number;
  scale: number;
}

const MEDIA = '(min-width: 1024px) and (prefers-reduced-motion: no-preference)';
const SECTOR_SCALE = 0.6;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const progress = (y: number, from: number, to: number) => (to > from ? clamp01((y - from) / (to - from)) : 1);

const viewKey = (v: JourneyView) => (v.variant === 'flow' ? `flow-${v.step}` : v.variant === 'sector' ? `sector-${v.sector}` : 'draft');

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
    const sectorCards = () => Array.from(rootEl.querySelectorAll<HTMLElement>('[data-journey-sector]'));

    // Remove everything the journey sets, so each stop falls back to its finished state.
    const reset = () => {
      delete rootEl.dataset.journeyPhase;
      find('stock')?.style.removeProperty('--arrive');
      find('supplier')?.style.removeProperty('--arrive');
      find('chip')?.style.removeProperty('--park');
      sectorCards().forEach((card) => delete card.dataset.current);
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
      const track = find('sector-track');
      const supplier = find('supplier');
      const chip = find('chip');
      const contact = find('contact');
      const sectors = sectorCards();
      if (!card || !heroSlot || !column || !stage || !stock || !track || !supplier || !contact || sectors.length < 2) return;

      const rootRect = rootEl.getBoundingClientRect();
      const cardW = stage.offsetWidth || 400;
      const docTop = (el: HTMLElement) => el.getBoundingClientRect().top + y;
      const fit = (el: HTMLElement): Pose => {
        const r = el.getBoundingClientRect();
        return { x: r.left - rootRect.left, y: r.top - rootRect.top, scale: r.width / cardW };
      };

      // ---- Stops and the scroll positions where the card arrives at / leaves them ----
      const stickyTop = parseFloat(getComputedStyle(stage).top) || 0;
      const colRect = column.getBoundingClientRect();
      const colTop = colRect.top + y;
      const stageX = colRect.left - rootRect.left + (column.offsetWidth - cardW) / 2;
      const atStage = colTop - stickyTop; // the stage card sticks
      const leaveStage = colTop + column.offsetHeight - stage.offsetHeight - stickyTop; // …and lets go
      const stageIn: Pose = { x: stageX, y: colRect.top - rootRect.top, scale: 1 };
      const stageOut: Pose = { ...stageIn, y: stageIn.y + column.offsetHeight - stage.offsetHeight };

      const stockPose = fit(stock);
      const atStock = Math.max(docTop(stock) - 0.62 * vh, leaveStage + 1);
      const leaveStock = atStock + 0.12 * vh;

      const trackTop = track.getBoundingClientRect().top - rootRect.top;
      const sectorPose = (i: number): Pose => {
        const r = sectors[i].getBoundingClientRect();
        return { x: r.left - rootRect.left + (r.width - cardW * SECTOR_SCALE) / 2, y: trackTop, scale: SECTOR_SCALE };
      };
      // Glide while the track is in the lower-middle of the screen, so the card stays in view.
      const atSectors = Math.max(docTop(track) - 0.62 * vh, leaveStock + 1);
      const leaveSectors = atSectors + 0.4 * vh;

      const supplierPose = fit(supplier);
      const atSupplier = Math.max(docTop(supplier) - 0.55 * vh, leaveSectors + 1);

      const contactPose = fit(contact);
      const maxScroll = document.documentElement.scrollHeight - vh;
      const atContact = Math.max(Math.min(docTop(contact) - 0.4 * vh, maxScroll - 1), atSupplier + 2);
      const chipShown = !!chip && chip.offsetWidth > 0;
      // Leave the chip when its lane ends (it is still on screen then); without the chip, shortly before Contact.
      let leaveChip = atContact - 0.5 * vh;
      if (chipShown && chip?.parentElement) {
        const railBottom = chip.parentElement.getBoundingClientRect().bottom + y;
        leaveChip = railBottom - (parseFloat(getComputedStyle(chip).top) || 0) - chip.offsetHeight;
      }
      leaveChip = Math.min(Math.max(leaveChip, atSupplier + 1), atContact - 1);

      // ---- Where the card is now ----
      let pose = stageIn;
      let opacity = 1;
      let lift = 0;
      let next: JourneyView = { variant: 'flow', step: 'request' };
      let stockArrive = 0;
      let supplierArrive = 0;
      let park = 0;
      let currentSector = -1;

      // Vertical position is linear in scroll, so the card keeps pace with the page and stays on
      // screen; sideways movement and scale ease, which bends the path into a curve.
      const fly = (from: Pose, to: Pose, p: number) => {
        const e = easeInOut(p);
        const arc = Math.sin(Math.PI * e);
        lift = arc;
        pose = { x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, p), scale: lerp(from.scale, to.scale, e) * (1 + 0.06 * arc) };
        return e;
      };

      if (y < atStage) {
        fly(fit(heroSlot), stageIn, progress(y, 0, atStage));
      } else if (y < leaveStage) {
        opacity = 0; // the real stage card is showing
      } else if (y < atStock) {
        // Closed: fold into the low-stock row, which fills up.
        const e = fly(stageOut, stockPose, progress(y, leaveStage, atStock));
        opacity = 1 - clamp01((e - 0.85) / 0.15);
        stockArrive = clamp01((e - 0.8) / 0.2);
        next = { variant: 'flow', step: (stage.dataset.step as FlowStep | undefined) ?? 'close' };
      } else if (y < leaveStock) {
        opacity = 0;
        stockArrive = 1;
      } else if (y < atSectors) {
        // A new request grows out of the stock tile and heads for the first sector.
        const e = fly(stockPose, sectorPose(0), progress(y, leaveStock, atSectors));
        opacity = clamp01(e / 0.3);
        stockArrive = 1;
        next = { variant: 'sector', sector: 0 };
      } else if (y < leaveSectors) {
        // Glide across the sector cards; the requester changes with each one.
        const f = progress(y, atSectors, leaveSectors) * (sectors.length - 1);
        const i = Math.min(Math.floor(f), sectors.length - 2);
        const a = sectorPose(i);
        const b = sectorPose(i + 1);
        const e = easeInOut(f - i);
        pose = { x: lerp(a.x, b.x, e), y: a.y, scale: SECTOR_SCALE };
        currentSector = Math.round(f);
        stockArrive = 1;
        next = { variant: 'sector', sector: currentSector };
      } else if (y < atSupplier) {
        // Into the supplier's inbox, as its top row.
        const last = sectors.length - 1;
        const e = fly(sectorPose(last), supplierPose, progress(y, leaveSectors, atSupplier));
        opacity = 1 - clamp01((e - 0.85) / 0.15);
        supplierArrive = clamp01((e - 0.8) / 0.2);
        stockArrive = 1;
        next = { variant: 'sector', sector: last };
      } else if (y < leaveChip) {
        // Pricing and FAQ: only the parked chip, in the margin.
        opacity = 0;
        stockArrive = 1;
        supplierArrive = 1;
        park = clamp01((y - atSupplier) / (0.2 * vh));
      } else {
        // Contact: grow out of the chip into "Your first request", then stay.
        const from = chipShown && chip ? fit(chip) : { ...contactPose };
        const e = fly(from, contactPose, progress(y, leaveChip, atContact));
        opacity = chipShown ? clamp01(e / 0.3) : e;
        park = chipShown ? 1 - clamp01(e / 0.3) : 0;
        stockArrive = 1;
        supplierArrive = 1;
        next = { variant: 'draft' };
      }

      // ---- Apply ----
      rootEl.dataset.journeyPhase = y >= atStage && y < leaveStage ? 'stage' : 'fly';
      stock.style.setProperty('--arrive', stockArrive.toFixed(3));
      supplier.style.setProperty('--arrive', supplierArrive.toFixed(3));
      chip?.style.setProperty('--park', park.toFixed(3));
      sectors.forEach((el, i) => {
        if (i === currentSector) el.dataset.current = 'true';
        else delete el.dataset.current;
      });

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
