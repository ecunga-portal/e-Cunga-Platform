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

Before calling a client change done: `npm run typecheck -w client` and `npm run build -w client` must pass, and the page must be checked in a browser at desktop (1440px) and mobile (375px) widths. Auth pages must also fit a small laptop window (1366×657) without scrolling.

## Who owns what

- **Public site** (landing `/`, `/pricing`, `/contact`, legal pages, `/login`, `/register`, password reset, activate account) — being revamped on `feat/landing-page-revamp`.
- **Dashboards** (`/app/*`, `client/src/pages/app/`, `AppShell`) — owned by another developer. Do not change them, and do not change existing values in `client/src/theme.css`: they style the dashboards too.

## Design system

Tokens live in `client/src/styles/tokens.css`, loaded globally in `client/src/main.tsx`. Use them for all public-site work instead of raw values. They only add new names, so the dashboards are unaffected.

- **Use roles, not raw colours.** `--ec-color-text`, `-text-secondary`, `-text-tertiary`, `-bg`, `-bg-subtle`, `-surface`, `-border`, `-border-strong`, `-action`, `-action-hover`, `-on-action`, `-action-subtle`, `-focus`, plus `success / warning / danger / info` (each with `-bg`, `-border`, `-solid`). Roles switch automatically in dark mode (`data-ec-theme="dark"`), so components need no dark-mode CSS. Every text pairing meets WCAG AA.
- **Brand:** plum `#692751` = `--ec-plum-700` (actions, links, focus, selected states). Navy `#121c2a` = `--ec-ink-900` (text, dark bands, footer). Plum is an accent: most of the page is neutral ink.
- **Warm neutrals** for public surfaces: `--ec-color-bg-warm`, `-surface-warm`, `-border-warm`, `-border-warm-strong` (inputs and outline buttons use `-border-warm-strong`).
- **Primitives** (`--ec-plum-50…950`, `--ec-ink-0…950`) are OKLCH-generated scales. Only reach for them when no role fits.
- **Font:** Plus Jakarta Sans (`--ec-font-brand`), loaded in `client/index.html`. The theme's `--ec-font-sans` names a font that is never loaded, so set `font-family: var(--ec-font-brand)` on public page roots. `--ec-font-mono` for codes/IDs.
- **Type:** `--ec-fs-xs|sm|md|lg|xl|2xl|3xl|4xl|5xl` (12 → 48px), each with a matching `--ec-lh-*`; `--ec-fs-display` for the landing hero only. Body is 16px (`md`). Form text (labels, inputs, placeholders, buttons, links) is 14px (`sm`), except inputs on touch screens stay 16px so iOS doesn't zoom on focus (`@media (pointer: fine)` switches them to 14px). Form titles are 24px (`2xl`). Headings 24px+ use `--ec-tracking-tight`.
- **Weights:** `--ec-fw-medium` for labels, `-semibold` for buttons and text links, `-extrabold` (800) for page titles and the wordmark. Keep pages light: not everything bold.
- **Spacing:** 4px grid, `--ec-space-1` (4px) … `--ec-space-24` (96px). Sections use `--ec-section-y`, pages `--ec-container` + `--ec-gutter`.
- **Shape:** `--ec-radius-full` (pill) for buttons and inputs, `-lg` (12px) for cards, `-xl` (16px) for panels. Controls are `--ec-control-md` (44px) tall.
- **Depth:** `--ec-shadow-xs … xl` (navy-tinted). Every focus state uses `--ec-focus-ring`.
- **Motion:** `--ec-duration-fast` (150ms) for hovers, `-base` (250ms) for small changes, `-slow` (400ms) for entrances, with `--ec-ease-standard` / `--ec-ease-out`. Durations drop to 0 under `prefers-reduced-motion`. No blur-in or staggered build-ups; don't move buttons on hover.
- **Layers:** `--ec-z-sticky|dropdown|overlay|modal|toast`. 1200 is used by the existing HelpWidget.
- **Breakpoints:** 640 / 768 / 1024 / 1280px (literal values in media queries).

**Why px:** the root font size is 13px, so `1rem` = 13px and rem-based sizes come out smaller than intended. Tokens are in px.

## UI conventions

- Labels in sentence case ("Company name", not "COMPANY NAME").
- One primary (plum) button per form; secondary actions as outline buttons or text links.
- Forms: label above field; on sign in, "Remember for 30 days" and "Forgot password?" share one row under the password. Inputs and buttons are pills; the password field has a text "Show/Hide" toggle; validation shows inline errors under the field and focuses the first empty one.
- Keep things compact: when a page feels big, reduce sizes and spacing before anything else. No legal/copyright footer on auth pages.
- Don't invent features, numbers or claims in UI copy. Placeholder/sample data in mockups must look illustrative.
- Keep existing routes, API calls and business logic when restyling.

## Auth pages

- **Sign in and sign up** use `AuthSplitLayout` (`client/src/layouts/`): white form column on the left (header with `BrandLockup` + an optional `headerAction`), plum panel on the right (`aside`, hidden below 1024px). Pass page content as `children` when the page drives the panel (sign up does); otherwise the nested route renders. The password and activation pages are to follow the same look as they're revamped.
- **Shared form styles** live in `client/src/components/auth/AuthForm.module.css` (title, lead, alert, field, label, input, toggle, buttons, links). Page-specific styles go in the page's own module.
- **Header right slot:** empty on sign in (just the logo). Sign up shows its step indicator there (`SignUpStepper`); "Already have an account? Sign in" sits under the sign-up form, like "Create account" under sign in.
- **Alignment:** the form column and the plum panel both use a `1fr auto 1fr` grid, so the form and the panel content share the viewport's centre line. Keep it that way for new auth pages.
- **Invites:** activation is a one-time step reached from the invite email, so sign in has no permanent invite link. The `INVITE_ACTIVATION_REQUIRED` error links to `/activate-account`; that is the only place it appears. Don't add invite text to the header or under the form.
- **No floating Help button** (`HelpWidget`) on auth pages. It stays on marketing pages (`MainLayout`) and the dashboards.
- **Showcase panel** (`AuthShowcase`, used by sign in and sign up): an auto-advancing carousel (6s) of HTML/CSS product illustrations (`ShowcaseArt`), not images. Arrows and dots, no Pause button. It holds still on hover, on keyboard focus, when the tab is hidden, and under `prefers-reduced-motion`. Sample data in the illustrations stays illustrative (REQ-0142, "Supplier A"). Sign in and sign up show the same panel, with a faint dot-grid texture over the plum; the header's right slot is what tells the pages apart. Don't add testimonials or customer quotes unless they are real.
- **Partner logos** come from the admin-managed `GET /api/public/trusted-partners` via `useTrustedPartners()`, shown by `TrustedPartners` at the bottom of a plum panel. Never hard-code logos or customer names.
- **Sign up** is 3 steps (`RegisterPage`), sign-in method first so Google users never fill fields Google already knows: 1) Account: "Continue with Google" on top (shows "Coming soon", like sign in, until the server can create accounts from Google; then it should pre-fill name and email and skip the password), "or sign up with email", email or phone (used to sign in), password + confirm password; 2) Organization: account type cards (Organization = API role `supervisor`, Supplier), company, industry (`SelectMenu`, never a native `<select>`), optional logo; 3) About you: full name, position, phone, terms. Each step validates its own fields on Continue; Back (or clicking a finished step in the header) keeps what was typed. Every registration waits for admin approval, so success shows "Registration sent" with a link back to sign in.
- **Passwords** (`PasswordStrength`): must meet all four checks (8+ characters, upper and lowercase, a number, a symbol); a 4-segment meter goes red → orange → lime → green (Weak, Fair, Good = all checks, Strong = all checks and 12+ characters), with a live checklist that folds away once every check passes (making room for "Passwords match"). The confirm field shows "Passwords match" once it matches; one Show toggle reveals both.
- **Dropdowns** use `SelectMenu` (ARIA select-only combobox: arrows, Home/End, Enter, Escape, type to jump), styled as a pill like the inputs.
- **Logo upload** (`LogoUpload`): click or drag and drop; PNG, JPG, SVG or WebP up to 5 MB (the server's limit), with inline errors; once read it shows a thumbnail, size, "Ready", Replace and Remove. The file is sent with the registration (there's no upload endpoint before sign-in), so the real upload progress shows on the last step via `register(payload, { onUploadProgress })`, which uses `apiPostFormWithProgress`.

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
