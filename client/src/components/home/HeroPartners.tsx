import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext.tsx';
import { useTrustedPartners, type TrustedPartnerLogo } from '../../hooks/useTrustedPartners.ts';
import { trimLogo } from './trimLogo.ts';
import styles from './HeroPartners.module.css';

/*
 * "Trusted by": the admin-managed partner logos (GET /api/public/trusted-partners)
 * in a full-width strip right under the hero, in their own colours.
 *
 * Sizing: each logo is trimmed of its empty margin (trimLogo) and sized by
 * area rather than height, so wide wordmarks and squarer marks look equally
 * big in their equal chips.
 *
 * Motion: when every logo fits (desktop today), the row stands still: each
 * logo shown once, all at the same time. When they don't fit:
 *   - phones, tablets, touch screens and reduced motion: a row people swipe
 *     through themselves; nothing moves on its own;
 *   - desktop with a long list: the row loops, with faded edges and a Pause
 *     button (WCAG 2.2.2), holding still on hover and focus.
 *
 * The travelling REQ-0142 card crosses this strip on its way from the hero to
 * How it works, so the strip is layered above it: the card slides behind the
 * logos rather than covering them. Renders nothing until there are logos.
 */

/** Where a row too long to fit is swiped by hand instead of looping. */
const SWIPE = '(max-width: 1023px), (pointer: coarse), (prefers-reduced-motion: reduce)';

/** Scroll speed of the loop, in px per second. */
const SPEED = 40;
/** The visible area every logo gets, in px² (before the chip's own limits). */
const LOGO_AREA = 3600;
const MAX_W = 132;
const MAX_H = 44;

/** Width and height for a logo of this shape, so all logos cover about the same area. */
function balancedSize(ratio: number) {
  let h = Math.sqrt(LOGO_AREA / ratio);
  let w = h * ratio;
  const fit = Math.min(1, MAX_W / w, MAX_H / h);
  h *= fit;
  w *= fit;
  return { w: Math.round(w), h: Math.round(h) };
}

function Logo({ partner, hidden }: { partner: TrustedPartnerLogo; hidden: boolean }) {
  const { t } = useI18n();
  const imgRef = useRef<HTMLImageElement>(null);
  const [src, setSrc] = useState(partner.logo);

  useEffect(() => {
    let cancelled = false;
    trimLogo(partner.logo).then((trimmed) => {
      const img = imgRef.current;
      if (cancelled || !trimmed || !img) return;
      const { w, h } = balancedSize(trimmed.ratio);
      img.style.setProperty('--logo-w', `${w}px`);
      img.style.setProperty('--logo-h', `${h}px`);
      setSrc(trimmed.src);
    });
    return () => {
      cancelled = true;
    };
  }, [partner.logo]);

  const img = <img ref={imgRef} src={src} alt={hidden ? '' : partner.name} decoding="async" />;

  return (
    <li className={styles.item} aria-hidden={hidden || undefined}>
      {partner.href ? (
        <a
          className={styles.logo}
          href={partner.href}
          target="_blank"
          rel="noopener noreferrer"
          title={partner.name}
          aria-label={hidden ? undefined : t('home.partners.visit', { name: partner.name })}
          tabIndex={hidden ? -1 : undefined}
        >
          {img}
        </a>
      ) : (
        <span className={styles.logo} title={partner.name}>
          {img}
        </span>
      )}
    </li>
  );
}

function PauseIcon({ paused }: { paused: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width={14} height={14} fill="currentColor" aria-hidden>
      {paused ? <path d="M6 4.5v11l9-5.5-9-5.5Z" /> : <path d="M5.5 4h3v12h-3zM11.5 4h3v12h-3z" />}
    </svg>
  );
}

export default function HeroPartners() {
  const { t } = useI18n();
  const partners = useTrustedPartners();
  const viewportRef = useRef<HTMLDivElement>(null);
  const setRef = useRef<HTMLUListElement>(null);
  // still: everything fits; swipe: too many on a phone or touch screen; loop: too many on desktop.
  const [mode, setMode] = useState<'still' | 'loop' | 'swipe'>('still');
  const loop = mode === 'loop';
  // How many times the logos repeat in one half of the loop, so a half is always wider than the strip.
  const [repeat, setRepeat] = useState(1);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const viewport = viewportRef.current;
    const set = setRef.current;
    if (!viewport || !set) return undefined;
    const swipe = window.matchMedia(SWIPE);
    const measure = () => {
      const gap = parseFloat(getComputedStyle(set).paddingRight) || 0;
      const one = (set.scrollWidth - gap) / repeat; // one pass of the logos
      const overflow = one > viewport.clientWidth + 1;
      const next = !overflow ? 'still' : swipe.matches ? 'swipe' : 'loop';
      setMode(next);
      setRepeat(next === 'loop' ? Math.max(1, Math.ceil(viewport.clientWidth / one)) : 1);
      // Same speed whatever the number of logos
      viewport.style.setProperty('--loop-duration', `${Math.round(set.scrollWidth / SPEED)}s`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    swipe.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      swipe.removeEventListener('change', measure);
    };
  }, [partners.length, repeat]);

  if (partners.length === 0) return null;

  const half = (copy: number) =>
    Array.from({ length: repeat }, (_, r) =>
      partners.map((p, i) => (
        // Only the very first pass is read out and tabbable; the repeats are there for the loop
        <Logo key={`${copy}-${r}-${i}`} partner={p} hidden={copy > 0 || r > 0} />
      ))
    );

  return (
    <div className={styles.strip}>
      <div className={styles.inner}>
        <p className={styles.label}>{t('home.partners.label')}</p>
        <div className={styles.row}>
          <div
            ref={viewportRef}
            className={styles.viewport}
            data-loop={loop || undefined}
            data-swipe={mode === 'swipe' || undefined}
            data-paused={paused || undefined}
          >
            <div className={styles.track}>
              <ul ref={setRef} className={styles.set}>
                {half(0)}
              </ul>
              {loop ? (
                <ul className={styles.set} aria-hidden>
                  {half(1)}
                </ul>
              ) : null}
            </div>
          </div>
          {loop ? (
            <button
              type="button"
              className={styles.pause}
              aria-pressed={paused}
              aria-label={paused ? t('home.partners.play') : t('home.partners.pause')}
              title={paused ? t('home.partners.play') : t('home.partners.pause')}
              onClick={() => setPaused((p) => !p)}
            >
              <PauseIcon paused={paused} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
