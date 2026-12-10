# e-Cunga Portal

Inventory and procurement workflow for organizations in Rwanda (healthcare first): stock, requisitions, supervisor approval, supplier proformas, accountant payment and closure.

Monorepo with npm workspaces:

- `client/` — Vite 6 + React 18 + TypeScript, react-router 7, react-query, CSS Modules
- `server/` — Node + TypeScript API (port 5000), MongoDB

## Commands

```bash
npm run dev           # client + server together
npm run dev:client    # client only (Vite, port 5173)
npm run typecheck     # tsc in both workspaces
npm run build         # build both workspaces
```

Before calling a client change done: `npm run typecheck -w client` and `npm run build -w client` must pass, and the page must be checked in a browser at desktop (1440px) and mobile (375px) widths.

## Who owns what

- **Public site** (landing `/`, `/pricing`, `/contact`, legal pages, `/login`, `/register`, password reset, activate account) — being revamped on `feat/landing-page-revamp`.
- **Dashboards** (`/app/*`, `client/src/pages/app/`, `AppShell`) — owned by another developer. Do not change them, and do not change existing values in `client/src/theme.css`: they style the dashboards too.

## Design system

Tokens live in `client/src/styles/tokens.css`, loaded globally in `client/src/main.tsx`. Use them for all public-site work instead of raw values. They only add new names, so the dashboards are unaffected.

- **Use roles, not raw colours.** `--ec-color-text`, `-text-secondary`, `-text-tertiary`, `-bg`, `-bg-subtle`, `-surface`, `-border`, `-border-strong`, `-action`, `-action-hover`, `-on-action`, `-action-subtle`, `-focus`, plus `success / warning / danger / info` (each with `-bg`, `-border`, `-solid`). Roles switch automatically in dark mode (`data-ec-theme="dark"`), so components need no dark-mode CSS. Every text pairing meets WCAG AA.
- **Brand:** plum `#692751` = `--ec-plum-700` (actions, links, focus, selected states). Navy `#121c2a` = `--ec-ink-900` (text, dark bands, footer). Plum is an accent: most of the page is neutral ink.
- **Primitives** (`--ec-plum-50…950`, `--ec-ink-0…950`) are OKLCH-generated scales. Only reach for them when no role fits.
- **Font:** Plus Jakarta Sans (`--ec-font-brand`), loaded in `client/index.html`. The theme's `--ec-font-sans` names a font that is never loaded, so set `font-family: var(--ec-font-brand)` on public page roots. `--ec-font-mono` for codes/IDs.
- **Type:** `--ec-fs-xs|sm|md|lg|xl|2xl|3xl|4xl|5xl` (12 → 48px), each with a matching `--ec-lh-*`; `--ec-fs-display` for the landing hero only. Body and inputs are 16px (`md`), so iOS doesn't zoom on focus. Headings 24px+ use `--ec-tracking-tight`.
- **Spacing:** 4px grid, `--ec-space-1` (4px) … `--ec-space-24` (96px). Sections use `--ec-section-y`, pages `--ec-container` + `--ec-gutter`.
- **Shape:** `--ec-radius-md` (8px) for buttons and inputs, `-lg` (12px) for cards, `-xl` (16px) for panels. Controls are `--ec-control-md` (44px) tall.
- **Depth:** `--ec-shadow-xs … xl` (navy-tinted). Every focus state uses `--ec-focus-ring`.
- **Motion:** `--ec-duration-fast` (150ms) for hovers, `-base` (250ms) for small changes, `-slow` (400ms) for entrances, with `--ec-ease-standard` / `--ec-ease-out`. Durations drop to 0 under `prefers-reduced-motion`. No blur-in or staggered build-ups; don't move buttons on hover.
- **Layers:** `--ec-z-sticky|dropdown|overlay|modal|toast`. 1200 is used by the existing HelpWidget.
- **Breakpoints:** 640 / 768 / 1024 / 1280px (literal values in media queries).

**Why px:** the root font size is 13px, so `1rem` = 13px and rem-based sizes come out smaller than intended. Tokens are in px.

## UI conventions

- Labels in sentence case ("Company name", not "COMPANY NAME").
- One primary (plum) button per form; secondary actions as outline buttons or text links.
- Forms: label above field, "Forgot password?" on the password label row, legal links as a small line at the bottom.
- Don't invent features, numbers or claims in UI copy. Placeholder/sample data in mockups must look illustrative.
- Keep existing routes, API calls and business logic when restyling.

## Code conventions

- Styling with CSS Modules next to the component. No new inline `style={{}}`, no new raw hex colours outside `tokens.css`.
- `client/src/pages/auth/AuthForms.module.css` is shared with auth pages **and** the dashboard (which uses only `.error`). Don't change `.error`.
- All user-facing text goes through `useI18n().t()` with keys in `client/src/i18n/translations.ts`. Add English keys; Kinyarwanda falls back to English until translated.
- Keep code simple and readable; prefer small components over abstraction layers.

## Gotchas

- **Service worker caches source files in dev.** `client/src/main.tsx` registers `public/sw.js` in every mode, so the browser can show an old version of a page. If a change doesn't appear: DevTools → Application → Storage → Clear site data.
- Port 5173 may already be in use; run Vite on another port (`npm run dev -w client -- --port 5180`).
- `/api` is proxied to `http://localhost:5000`; without the server running, sign in/up show "Backend not reachable".

## Workflow

Work in small, reviewable steps. The developer reviews, commits and pushes each step themselves — don't commit unless asked.
