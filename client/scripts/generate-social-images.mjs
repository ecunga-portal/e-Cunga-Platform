/**
 * Builds the images link previews and home screens use, from SVG:
 *   public/og-image.png         1200×630, shown when a link to the site is shared
 *   public/apple-touch-icon.png 180×180, the icon iOS uses for "Add to Home Screen"
 *
 * Run after changing the copy or the brand: `node scripts/generate-social-images.mjs`
 * (from client/). Colours are the plum and ink values from src/styles/tokens.css.
 */
import sharp from 'sharp';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

const plum700 = '#692751';
const plum600 = '#8c4370';
const plum100 = '#fae7f1';
const plum50 = '#fef3f9';
const ink900 = '#121c2a';
const ink500 = '#6c747f';
const ink200 = '#e3e6ec';
const font = "'DM Sans', 'Segoe UI', Arial, sans-serif";
const mono = "Consolas, 'Courier New', monospace";

// The "E" from favicon.svg, drawn in a 32-unit box.
const markPath = 'M10 9L22 9 22 11.5 13 11.5 13 14.25 20 14.25 20 16.75 13 16.75 13 19.5 22 19.5 22 22 10 22Z';

const og = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="glow" cx="75%" cy="60%" r="60%">
      <stop offset="0" stop-color="${plum600}"/>
      <stop offset="1" stop-color="${plum700}" stop-opacity="0"/>
    </radialGradient>
    <pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse">
      <circle cx="1" cy="1" r="1.2" fill="#ffffff" fill-opacity="0.14"/>
    </pattern>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="160%">
      <feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#12040d" flood-opacity="0.35"/>
    </filter>
  </defs>
  <rect width="1200" height="630" fill="${plum700}"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect width="1200" height="630" fill="url(#dots)"/>

  <!-- Logo -->
  <g transform="translate(72 64)">
    <rect width="52" height="52" rx="12" fill="${plum700}" stroke="#ffffff" stroke-opacity="0.5" stroke-width="2"/>
    <path d="${markPath}" fill="#ffffff" transform="scale(1.625)"/>
    <text x="70" y="37" font-family="${font}" font-size="32" font-weight="800" fill="#ffffff">e-Cunga</text>
  </g>

  <!-- Copy -->
  <text font-family="${font}" font-weight="800" font-size="62" fill="#ffffff" letter-spacing="-1.5">
    <tspan x="72" y="262">From stock request</tspan>
    <tspan x="72" y="336">to supplier payment</tspan>
  </text>
  <text font-family="${font}" font-size="26" fill="${plum100}">
    <tspan x="72" y="410">Stock, requisitions, approvals and verified</tspan>
    <tspan x="72" y="446">suppliers in one workspace.</tspan>
  </text>
  <text x="72" y="560" font-family="${font}" font-size="24" font-weight="600" fill="#ffffff">ecunga.com</text>

  <!-- An illustrative requisition card -->
  <g transform="translate(800 205) rotate(-4)" filter="url(#shadow)">
    <rect width="330" height="236" rx="18" fill="#ffffff"/>
    <text x="24" y="40" font-family="${mono}" font-size="16" fill="${ink500}">REQ-0142</text>
    <rect x="200" y="22" width="106" height="26" rx="13" fill="${plum50}"/>
    <text x="253" y="40" text-anchor="middle" font-family="${font}" font-size="14" font-weight="600" fill="${plum700}">Approved</text>
    <text x="24" y="78" font-family="${font}" font-size="20" font-weight="700" fill="${ink900}">Requested by Facility A</text>
    <line x1="24" y1="100" x2="306" y2="100" stroke="${ink200}"/>
    <text x="24" y="134" font-family="${font}" font-size="17" fill="${ink900}">Examination gloves</text>
    <text x="306" y="134" text-anchor="end" font-family="${mono}" font-size="16" fill="${ink500}">40 boxes</text>
    <text x="24" y="168" font-family="${font}" font-size="17" fill="${ink900}">Syringes 5 ml</text>
    <text x="306" y="168" text-anchor="end" font-family="${mono}" font-size="16" fill="${ink500}">400 pcs</text>
    <rect x="24" y="190" width="282" height="8" rx="4" fill="${ink200}"/>
    <rect x="24" y="190" width="170" height="8" rx="4" fill="${plum700}"/>
  </g>
</svg>`;

const icon = `
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 32 32">
  <rect width="32" height="32" fill="${plum700}"/>
  <path d="${markPath}" fill="#ffffff"/>
</svg>`;

await sharp(Buffer.from(og)).png({ compressionLevel: 9 }).toFile(join(publicDir, 'og-image.png'));
await sharp(Buffer.from(icon)).png().toFile(join(publicDir, 'apple-touch-icon.png'));
console.log('Wrote public/og-image.png and public/apple-touch-icon.png');
