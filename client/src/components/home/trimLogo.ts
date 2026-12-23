/*
 * Partner logos come from admins as uploaded, often with wide white or
 * transparent margins (one current file is more than half margin). Shown in
 * equal chips, those margins make some logos look tiny. trimLogo crops the
 * margin off in the browser and reports the logo's real shape, so the strip
 * can size every logo by area and they read as equals.
 *
 * Works for same-origin files and hosts that send CORS headers (Cloudinary
 * does). Anything else resolves to null and the original file is shown as is.
 */

export interface TrimmedLogo {
  /** The cropped image (a data URL), or the original when there was nothing to crop. */
  src: string;
  /** Width / height of the visible logo. */
  ratio: number;
}

/** Longest side the logo is scanned and kept at: plenty for a ~130px slot on a 2x screen. */
const MAX_SIDE = 600;
/** How far a pixel may differ from the background and still count as background (JPEG/WebP noise). */
const TOLERANCE = 28;

const cache = new Map<string, Promise<TrimmedLogo | null>>();

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function trim(src: string): Promise<TrimmedLogo | null> {
  try {
    const img = await load(src);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h); // throws if the host sent no CORS headers

    // Background: transparent if the corner is, otherwise the corner's colour (usually white).
    const transparent = data[3] < 250;
    const [br, bg, bb] = [data[0], data[1], data[2]];
    const isContent = (i: number) =>
      transparent
        ? data[i + 3] > 16
        : data[i + 3] > 16 &&
          Math.max(Math.abs(data[i] - br), Math.abs(data[i + 1] - bg), Math.abs(data[i + 2] - bb)) > TOLERANCE;

    let top = h;
    let left = w;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (!isContent((y * w + x) * 4)) continue;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
    if (right < 0) return { src, ratio: w / h }; // blank image: leave it alone

    const cw = right - left + 1;
    const ch = bottom - top + 1;
    // Already tight: keep the original file
    if (cw * ch > 0.95 * w * h) return { src, ratio: cw / ch };

    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    out.getContext('2d')?.drawImage(canvas, left, top, cw, ch, 0, 0, cw, ch);
    return { src: out.toDataURL('image/png'), ratio: cw / ch };
  } catch {
    return null;
  }
}

export function trimLogo(src: string): Promise<TrimmedLogo | null> {
  let job = cache.get(src);
  if (!job) {
    job = trim(src);
    cache.set(src, job);
  }
  return job;
}
