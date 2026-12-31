# eCunga design system

How the public site looks and why: the home page, `/facilities`, `/suppliers`, `/pricing`, `/contact`, `/about`, legal pages, sign in, sign up, password recovery and account activation. The dashboards (`/app/*`) have their own styles in `client/src/theme.css` and are owned by another developer; nothing here changes them.

All values live in [`client/src/styles/tokens.css`](client/src/styles/tokens.css), loaded globally in `client/src/main.tsx`. Use the tokens, never raw values. If something you need is missing, add a token there first.

## Principles

1. **Plum is the brand; ink does the work.** Plum (`#692751`) marks actions, links, focus, selection and a few strong bands (header and hero, the top of Pricing, the closing call-to-action card, the plum cards). Text, borders and most surfaces are neutral ink. If everything is plum, nothing stands out.
2. **Compact over roomy.** When a page feels big, reduce sizes and spacing before anything else. Auth pages fit a small laptop window (1366×657) without scrolling.
3. **One clear action.** One primary (plum) button per form or view. Everything else is an outline button or a text link.
4. **Motion explains, never decorates.** Animate to show what changed or where something went (the travelling requisition, stacking cards). Hovers are quick colour or size changes. No blur-ins, no staggered build-ups, no moving buttons. Everything respects `prefers-reduced-motion`.
5. **Honest content.** No invented features, numbers, testimonials or logos. Sample data looks illustrative (REQ-0142, "Supplier A", "Organization B").
6. **Accessible by default.** Every text pairing meets WCAG AA, every control has a visible focus ring, labels sit above fields, and errors appear in text under the field.

## Typography

**Font: DM Sans** (`--ec-font-brand`), loaded from Google Fonts in `client/index.html` (variable, weights 400–800). Codes and IDs (REQ-0142, amounts in illustrations, the 6-digit activation code) use the system monospace stack, `--ec-font-mono`.

Set `font-family: var(--ec-font-brand)` on every public page or section root: the dashboard theme's `--ec-font-sans` names a font that is never loaded.

**Why px, not rem:** the app's root font size is 13px, so `1rem` = 13px and rem-based sizes come out too small. All tokens are px.

| Token | Size / line height | Use |
| --- | --- | --- |
| `--ec-fs-xs` / `--ec-lh-xs` | 12 / 16px | Badges, chips and labels inside illustrations only. Never for text people read |
| `--ec-fs-sm` / `--ec-lh-sm` | 14 / 20px | Controls and short meta: form labels, inputs on desktop, buttons, nav and footer links, card meta ("Inventory clerk", "Next: Approve"), the footer's fine print |
| `--ec-fs-md` / `--ec-lh-md` | 16 / 24px | Anything people read: paragraphs, card body under a title, FAQ answers, plan feature lists, contact details; inputs on touch screens |
| `--ec-fs-card` / `--ec-lh-card` | 15 / 22px | Text in small cards three to a row (team bios), where 16px makes the cards heavy |
| `--ec-fs-lg` / `--ec-lh-lg` | 18 / 28px | Section leads, card titles |
| `--ec-fs-xl` / `--ec-lh-xl` | 20 / 28px | Wordmark in the header |
| `--ec-fs-2xl` / `--ec-lh-2xl` | 24 / 32px | Form titles, step card titles |
| `--ec-fs-3xl` / `--ec-lh-3xl` | 30 / 38px | Section titles on mobile |
| `--ec-fs-4xl` / `--ec-lh-4xl` | 36 / 44px | Section titles (h2), plan prices |
| `--ec-fs-5xl` / `--ec-lh-5xl` | 48 / 56px | Page titles (h1) |
| `--ec-fs-display` / `--ec-lh-display` | clamp(40–64px) / 1.05 | Landing hero title only |

Always pair a size with its line height.

**Minimum sizes.** Reading text is 16px (15px in small cards), and nothing a visitor reads goes below 14px. Illustrations may use 12px labels, but never smaller after scaling: when an illustration would shrink below that on a small screen, show a simpler version instead (on phones the hero shows only the REQ-0142 card, not the exploded dashboard).

| Weight | Token | Use |
| --- | --- | --- |
| 400 | `--ec-fw-regular` | Body text |
| 500 | `--ec-fw-medium` | Labels, chips |
| 600 | `--ec-fw-semibold` | Buttons, text links, card titles |
| 700 | `--ec-fw-bold` | Section and form titles, header nav links |
| 800 | `--ec-fw-extrabold` | Hero title and the wordmark only |

Headings 24px and up use `--ec-tracking-tight` (−0.02em); the hero uses `--ec-tracking-tighter`. `--ec-tracking-wide` is only for the hero's small uppercase kicker; landing sections have no uppercase labels above their headings. Paragraphs stay under `--ec-measure` (65ch).

**Inputs:** 16px on touch screens so iOS doesn't zoom on focus; `@media (pointer: fine)` switches them to 14px.

## Colour

### Brand scales (primitives)

OKLCH-generated so steps are even. Use them only when no role fits (mostly on plum or navy surfaces).

| Step | Plum | Ink |
| --- | --- | --- |
| 0 | | `#ffffff` |
| 50 | `#fef3f9` | `#f9fafc` |
| 100 | `#fae7f1` | `#f1f4f7` |
| 200 | `#f5d0e4` | `#e3e6ec` |
| 300 | `#e7afcf` | `#d0d5dc` |
| 400 | `#cc84ae` | `#9ba2ac` |
| 500 | `#aa5f8c` | `#6c747f` |
| 600 | `#8c4370` | `#4e5662` |
| **700** | **`#692751` brand plum** | `#38404d` |
| 800 | `#591c43` | `#232c38` |
| **900** | `#411130` | **`#121c2a` brand navy** |
| 950 | `#2c0820` | `#070e17` |
| 990 | `#12040d` near-black plum (footer only) | |

Aliases: `--ec-plum` (= plum-700), `--ec-navy` (= ink-900).

**Green** (`--ec-green-100`, `-200`, `-300`, `-700`, `-800`): the success greens as a scale, for the one green surface, the last How it works card ("The order is closed"): green-800 background with a green-700 glow (white text 7.9:1), green-100 for secondary text, green-300 for the filled progress bar.

### Roles (use these)

Roles say what a colour is *for*. They switch automatically in dark mode (`data-ec-theme="dark"` on `<html>`), so components need no dark-mode CSS.

| Role | Light | Use |
| --- | --- | --- |
| `--ec-color-text` | ink-900 (17.1:1) | Headings, body |
| `--ec-color-text-secondary` | ink-600 (7.4:1) | Supporting copy, leads |
| `--ec-color-text-tertiary` | ink-500 (4.5:1) | Hints, meta, placeholders |
| `--ec-color-text-inverse` | white | Text on navy or plum |
| `--ec-color-bg` | white | Page |
| `--ec-color-bg-subtle` / `-muted` | ink-50 / ink-100 | Wells, skeletons |
| `--ec-color-bg-inverse` | ink-900 | Navy bands |
| `--ec-color-surface` | white | Cards, panels, inputs |
| `--ec-color-overlay` | navy at 50% | Behind sheets and modals |
| `--ec-color-border` / `-strong` | ink-200 / ink-300 | Dividers / hover edges |
| `--ec-color-action` | plum-700 (10.5:1 with white) | Primary buttons, selected states |
| `--ec-color-action-hover` / `-active` | plum-800 / plum-900 | |
| `--ec-color-on-action` | white | Text on a plum button |
| `--ec-color-action-subtle` | plum-50 | Selected cards, tinted tiles |
| `--ec-color-action-text` | plum-700 | Links, text buttons, icons in tiles |
| `--ec-color-focus` | plum-500 | Focus outlines |

**Warm neutrals** give the public site its soft, slightly plum-tinted look:

| Role | Value | Use |
| --- | --- | --- |
| `--ec-color-bg-warm` | `#fbf7f9` | Page background behind cards |
| `--ec-color-surface-warm` | `#f6eef3` | Tinted panels and illustration wells |
| `--ec-color-bg-band` | = surface-warm | Landing sections that alternate with white |
| `--ec-color-border-warm` | `#eee4ea` | Card edges |
| `--ec-color-border-warm-strong` | `#ddd2d8` | Inputs and outline buttons |

**Status** colours each come as text, `-bg`, `-border` and `-solid` (for bars and dots): `success` (green), `warning` (amber), `danger` (red), `info` (blue). The text colour meets AA on its own `-bg`.

### On plum and navy

Plum and navy surfaces (header, hero, the Pricing band, the call-to-action card, the footer, the auth panel, step cards, plum sector cards) follow the same recipe:

- Text white; secondary text plum-100 (on plum) or ink-300 (on navy); small labels plum-200.
- Tints and dividers are white at low opacity: `rgb(255 255 255 / 0.14)` for fills, `/ 0.18–0.24` for borders.
- The main button turns **white with plum text** (`btnLight`), hover plum-50; a secondary button is a ghost with a `rgb(255 255 255 / 0.4)` border.
- Focus rings are white: `0 0 0 3px rgb(255 255 255 / 0.6)`.
- A highlighted card on plum (most popular plan, current sector) gets a white border plus a plum-300 ring.
- The logo mark gets a thin light ring (`BrandLockup tone="inverse"`) so the plum square doesn't vanish.
- Texture, when used: a faint white dot grid (`radial-gradient(rgb(255 255 255 / 0.14) 1px, transparent 1.5px) 0 0 / 20px 20px`) over a soft plum-600 glow on plum-700.

## Spacing and layout

4px grid: `--ec-space-0-5` (2px), `-1` (4), `-2` (8), `-3` (12), `-4` (16), `-5` (20), `-6` (24), `-8` (32), `-10` (40), `-12` (48), `-16` (64), `-20` (80), `-24` (96).

| Token | Value | Use |
| --- | --- | --- |
| `--ec-container` | 1200px | Page content width: `width: min(var(--ec-container), 100% - 2 * var(--ec-gutter))` |
| `--ec-container-narrow` | 720px | Legal text, long forms |
| `--ec-gutter` | clamp(20–32px) | Page side padding |
| `--ec-section-y` | clamp(56–80px) | Vertical padding of landing sections |

**Breakpoints** (CSS variables can't be used in media queries, so write the literal values): 640 (phones), 768, 1024 (below it: single column, header menu sheet, no journey; the How it works cards still stack, just under the header), 1280px. Short laptop screens use `@media (max-height: 760px) and (min-width: 1024px)` to tighten spacing.

## Shape

| Token | Value | Use |
| --- | --- | --- |
| `--ec-radius-control` | 10px | **All buttons and inputs.** Not pills: reviewers found pills too round. |
| `--ec-radius-sm` / `-md` | 6 / 8px | Small inner elements (billing toggle buttons, the header's nav pill) |
| `--ec-radius-lg` | 12px | Cards, option cards, icon tiles |
| `--ec-radius-xl` | 16px | Panels, step cards, section cards |
| `--ec-radius-2xl` | 24px | Large media |
| `--ec-radius-full` | 9999px | Only dots, badges, chips, avatars and icon buttons |

Controls are `--ec-control-md` (44px) tall: a comfortable tap target. `--ec-control-sm` (36px) for compact toggles.

## Depth

Shadows are navy-tinted and layered: `--ec-shadow-xs`, `-sm`, `-md` (hover, raised chips), `-lg` (hovered cards), `-xl` (floating panels, stacked step cards). Every focus state uses `--ec-focus-ring` (a 4px plum halo), or the white ring on plum and navy.

## Motion

| Token | Value | Use |
| --- | --- | --- |
| `--ec-duration-instant` | 100ms | Press feedback |
| `--ec-duration-fast` | 150ms | Hovers, colour changes |
| `--ec-duration-base` | 250ms | Toggles, small reveals, the hover zoom |
| `--ec-duration-slow` | 400ms | Entrances |
| `--ec-ease-standard` | cubic-bezier(0.2, 0, 0, 1) | Most movement |
| `--ec-ease-out` | cubic-bezier(0.16, 1, 0.3, 1) | Entrances, growing |
| `--ec-ease-in` | cubic-bezier(0.4, 0, 1, 1) | Exits |

All durations drop to 0 under `prefers-reduced-motion`, so a component using the tokens needs no extra CSS. The travelling journey is off below 1024px and under reduced motion; the How it works cards stack on every screen size.

Allowed: colour and border changes, a small zoom on cards (scale 1.03), sliding highlights, scroll-linked movement. Not allowed: blur-ins, staggered build-ups, moving buttons on hover.

## Layers

`--ec-z-sticky` (1000, header), `--ec-z-dropdown` (1100), 1200 (taken by the existing HelpWidget), `--ec-z-overlay` (1300), `--ec-z-modal` (1400), `--ec-z-toast` (1500).

## Page patterns

### Public site

- **Header** (`SiteHeader`): a full-width plum bar, 64px (56px below 1024px), fixed. Bold white links (at most five, each opening a page: Facilities, Suppliers, Pricing, About us, Contact; the logo goes home), a light pill behind the current page's or the hovered link, white "Get started". Gains a shadow once the page scrolls. Below 1024px the links move into a white drop-down sheet.
- **Hero**: continues the header's plum edge to edge, so the two read as one block. Its glow sits low so the top edge matches the header's flat plum.
- **Section rhythm**: home: hero (plum) · How it works (band) · Features (white) · audience cards (band) · FAQ (white) · call-to-action card (plum) · footer (near-black plum). `/facilities`: bento page hero (plum; the title across the top, then a white-tinted tile with the text and buttons beside the stock overview on a warm tile) · what changes, before and after (band) · the five steps (white) · Sectors (band) · open call to action (white). `/suppliers`: split page hero, no illustration (plum) · why list your products (white) · three supplier steps beside the inbox (band) · call to action as link rows (white). `/pricing`: a short plum band continuing the header (title, billing switch), the plan cards rising out of it onto white (each higher plan opens with "Everything in {plan}, plus:" and lists only what it adds) · a slim "Not sure which plan fits?" help bar (white). `/about`: centred hero with no illustration (plum) · story (white) · goals (warm) · who we serve, cards linking to /facilities and /suppliers (white) · a quiet centred close under a thin rule, no card. The FAQ is only on home. Each page closes with its own call to action, in its own words and style. How it works, the audience cards and Sectors stay light because they hold plum cards. A section that opens a page gives its title as the h1. Every page hero sits on the header's plum, so the header and hero read as one block on every page (contact has no hero). Heroes differ in layout (bento, split, centred; with or without an illustration), and closing calls to action differ in layout as well as colour (card or no card), so the pages don't all look like home. Keep them in the site's colours: plum, warm neutrals and white; no large navy blocks.
- **Section heads**: an h2 (`4xl`, bold) and a lead (`lg`, secondary). Left-aligned where the travelling card needs the right side clear (How it works, Features), centred elsewhere.
- **The travelling requisition** (`usePageJourney`, home page, desktop only): one REQ-0142 card moves from the hero to the How it works stage and ends as this month's bar in the Features Reports tile. It only moves through empty space and never covers text.
- **Footer** (`SiteFooter`): near-black plum (`--ec-plum-990`, `#12040d`): almost black, but warm, so it closes the page without reading as one more plum block. White text, the inverse logo, a white Subscribe button with plum text. Sitemap of the header links plus About and the legal pages.

### Auth pages

`AuthSplitLayout`: a white form column on the left, a plum panel on the right (hidden below 1024px), both on a `1fr auto 1fr` grid so the form and the panel share the screen's centre line. Simple flows (password recovery, activation) use one centred column. Form width 360px. No legal footer and no Help button on auth pages.

### Contact

No hero band and no single big card. On the warm page (`--ec-color-bg-warm`): the title, a reply-time note and three small white contact cards (email; call or WhatsApp; where we are) on the left, the form in its own white card on the right. Below 1024px: the title, the form, then the cards.

## Forms and controls

- Labels above fields, in sentence case ("Company name", not "COMPANY NAME"), `sm` medium.
- Inputs: 44px, `--ec-radius-control`, `--ec-color-border-warm-strong` border, plum border and focus ring on focus, red border when invalid.
- Errors appear under the field in `--ec-color-danger`; on submit, focus moves to the first invalid field. Server errors go in an alert above the main button.
- Buttons: primary plum (`--ec-color-action`), outline (`border-warm-strong` on white), text link (`action-text`, semibold). One primary per form.
- Choice cards (account type, contact topic): the whole card is the control, with the native radio kept for keyboard and screen readers; selected = `action-subtle` fill plus a plum border.
- Dropdowns: always `SelectMenu`, never a native `<select>`.
- Passwords: always `PasswordInput` (with show/hide), `PasswordStrength` when creating one, `PasswordMatch` on confirm fields.
- Shared form styles: `client/src/components/auth/AuthForm.module.css` (title, lead, alert, field, label, input, buttons, links).

## Building blocks

| Component | Where | What |
| --- | --- | --- |
| `BrandLockup` | `components/site` | Logo mark + wordmark; `size="lg"` in the header, `tone="inverse"` on dark |
| `SiteIcon`, `NavGlyph` | `components/site` | Line icons (mail, phone, WhatsApp, pin; sector glyphs) |
| `RequisitionCard` | `components/home` | The REQ-0142 illustration in every state (request → closed, draft) |
| `SelectMenu` | `components/auth` | Accessible styled dropdown |
| `PasswordInput`, `PasswordStrength`, `PasswordMatch` | `components/auth` | Password fields and feedback |
| `AuthIntro` | `components/auth` | Icon tile + title + text at the top of simple screens |
| `TrustedPartners` | `components/auth` | Admin-managed partner logos on plum; renders nothing until there are some |

## Do and don't

| Do | Don't |
| --- | --- |
| `color: var(--ec-color-text-secondary)` | `color: #4e5662` |
| `border-radius: var(--ec-radius-control)` on a button | Pill-shaped buttons |
| `font-size: var(--ec-fs-sm); line-height: var(--ec-lh-sm)` | `font-size: 1.1rem` (1rem is 13px here) |
| One plum button, the rest outline or links | Two plum buttons side by side |
| CSS Modules next to the component | New inline `style={{}}` |
| "Supplier A", REQ-0142 in illustrations | Real-looking customer names or invented stats |
| Durations from the tokens | Hard-coded `transition: 300ms` (ignores reduced motion) |
| A white "Get started" on plum | A plum button on a plum background |
