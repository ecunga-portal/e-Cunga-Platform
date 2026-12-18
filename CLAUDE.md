# e-Cunga Portal

Inventory and procurement workflow for organizations in Rwanda (healthcare first): stock, requisitions, supervisor approval, supplier proformas, accountant payment and closure.

Monorepo with npm workspaces:

- `client/` — Vite 6 + React 18 + TypeScript, react-router 7, react-query, CSS Modules
- `server/` — Node + TypeScript API (port 5000), MongoDB

## Folder layout (client/src)

- `pages/public/` — marketing pages (home, pricing, contact, ecosystem, legal) and their shared `MarketingPages.module.css`.
- `pages/auth/` — sign in, sign up, password recovery, activation, OAuth callback. `AuthForms.module.css` lives here too (the dashboard uses its `.error`).
- `pages/app/` — dashboards (not ours).
- `components/home/` — landing page sections, one component each (hero exploded view, problem and How it works with a role chip per step in `HomeJourney`, features bento, sectors, suppliers, pricing, FAQ, contact). The public header is a full-width plum bar with bold white links and a white "Get started"; the hero continues it edge to edge in the same plum. Pricing is a full-width plum band with white plan cards, and Contact is a plum panel; the other sections alternate white and `--ec-color-bg-band` (How it works, Sectors), so the plum cards in them stand out. Landing sections have no small uppercase label above their headings (only the hero keeps its kicker). How it works is a stack of step cards (plum, each a shade darker; the last one navy) that stick a little lower each as you scroll, beside the sticky stage card with its "02 / 05" counter; below 1024px the cards don't stick. One REQ-0142 card travels down the page on desktop (`usePageJourney`); its stops are the `data-journey` elements, so keep those when changing a section. The card only moves through clear space, never over text: How it works and Features keep their headings on the left so the right lane stays free; from the stage it drops into this month's bar in the Reports tile; after that each section animates its own piece on scroll (the stock row restocks, a slim chip slides along the sector cards (the first and third are plum; all four zoom slightly on hover) and the last one takes it in, the supplier inbox's top row drops in), then a margin chip waits over Pricing/FAQ and the card reappears as the Contact draft. When adding a stop, re-check that the card doesn't cover any content.
- `components/auth/` — auth form pieces. `components/site/` — public-site chrome used by `MainLayout`/`AuthSplitLayout` (SiteHeader, SiteFooter, BrandLockup, HashSectionLink, HomeTopLink, ScrollToTop). The links live in `siteNav.ts`. The public site is one landing page: every header link scrolls to a section (no dropdowns, at most 5 links), and the footer repeats them as a sitemap plus the real pages (About, legal). `/pricing` and `/ecosystem/*` redirect to their sections; `/about` and `/contact` (the form) stay as pages, reached from buttons and the footer. `/contact` (`ContactPage`) is a white card split into a plum details panel (from `contactInfo.ts`, plus "We reply within one business day" and the partner logos) and the form: an "I'd like to" choice (Book a demo / Ask a question / Get support, cards like the sign-up account type), names, work email, organization type (`SelectMenu`), message, built from `AuthForm` styles with inline errors, then a "Message sent" screen. Every "Book a demo" button links to `/contact?topic=demo`, which preselects the topic. The API still takes one message, so the topic goes in as its first line (`[Demo request]`) for the admin inbox.
- `components/` (top level) — shared with the dashboards; moving these means editing dashboard imports, so leave them.
- `layouts/`, `hooks/`, `utils/`, `context/`, `i18n/`, `styles/tokens.css` as named.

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
- **Warm neutrals** for public surfaces: `--ec-color-bg-warm`, `-surface-warm`, `-border-warm`, `-border-warm-strong` (inputs and outline buttons use `-border-warm-strong`). `--ec-color-bg-band` is the tint for landing sections that alternate with white (`bg-warm` is too faint to read as a change).
- **Primitives** (`--ec-plum-50…950`, `--ec-ink-0…950`) are OKLCH-generated scales. Only reach for them when no role fits.
- **Font:** Plus Jakarta Sans (`--ec-font-brand`), loaded in `client/index.html`. The theme's `--ec-font-sans` names a font that is never loaded, so set `font-family: var(--ec-font-brand)` on public page roots. `--ec-font-mono` for codes/IDs.
- **Type:** `--ec-fs-xs|sm|md|lg|xl|2xl|3xl|4xl|5xl` (12 → 48px), each with a matching `--ec-lh-*`; `--ec-fs-display` for the landing hero only. Body is 16px (`md`). Form text (labels, inputs, placeholders, buttons, links) is 14px (`sm`), except inputs on touch screens stay 16px so iOS doesn't zoom on focus (`@media (pointer: fine)` switches them to 14px). Form titles are 24px (`2xl`). Headings 24px+ use `--ec-tracking-tight`.
- **Weights:** `--ec-fw-medium` for labels, `-semibold` for buttons and text links, `-bold` (700) for section and form titles, `-extrabold` (800) only for hero titles and the wordmark. Keep pages light: not everything bold.
- **Spacing:** 4px grid, `--ec-space-1` (4px) … `--ec-space-24` (96px). Sections use `--ec-section-y`, pages `--ec-container` + `--ec-gutter`.
- **Shape:** `--ec-radius-control` (10px) for buttons and inputs (not pills: reviewers found them too round), `-lg` (12px) for cards, `-xl` (16px) for panels and the header bar, `-full` only for dots, badges, avatars and icon buttons. Controls are `--ec-control-md` (44px) tall.
- **Depth:** `--ec-shadow-xs … xl` (navy-tinted). Every focus state uses `--ec-focus-ring`.
- **Motion:** `--ec-duration-fast` (150ms) for hovers, `-base` (250ms) for small changes, `-slow` (400ms) for entrances, with `--ec-ease-standard` / `--ec-ease-out`. Durations drop to 0 under `prefers-reduced-motion`. No blur-in or staggered build-ups; don't move buttons on hover.
- **Layers:** `--ec-z-sticky|dropdown|overlay|modal|toast`. 1200 is used by the existing HelpWidget.
- **Breakpoints:** 640 / 768 / 1024 / 1280px (literal values in media queries).

**Why px:** the root font size is 13px, so `1rem` = 13px and rem-based sizes come out smaller than intended. Tokens are in px.

## UI conventions

- Labels in sentence case ("Company name", not "COMPANY NAME").
- One primary (plum) button per form; secondary actions as outline buttons or text links.
- Forms: label above field; on sign in, "Remember for 30 days" and "Forgot password?" share one row under the password. Inputs and buttons use `--ec-radius-control`; every password field is a `PasswordInput` (components/auth) with its own eye-icon show/hide toggle, on sign in, sign up and reset; validation shows inline errors under the field and focuses the first empty one.
- Keep things compact: when a page feels big, reduce sizes and spacing before anything else. No legal/copyright footer on auth pages.
- Don't invent features, numbers or claims in UI copy. Placeholder/sample data in mockups must look illustrative.
- Keep existing routes, API calls and business logic when restyling.

## Auth pages

- **Sign in and sign up** use `AuthSplitLayout` (`client/src/layouts/`): white form column on the left (header with `BrandLockup` + an optional `headerAction`), plum panel on the right (`aside`, hidden below 1024px; omit it for a single centred column). Pass page content as `children` when the page drives the panel (sign up does); otherwise the nested route renders. Forgot and reset password use it without the panel (one simple centred column); so does account activation.
- **Shared form styles** live in `client/src/components/auth/AuthForm.module.css` (title, lead, alert, field, label, input, toggle, buttons, links). Page-specific styles go in the page's own module.
- **Header right slot:** empty on sign in and sign up (just the logo). Sign-up progress is a "Step 2 of 3" counter with a thin bar above the form title (`SignUpProgress`), on all three screens. "Already have an account? Sign in" sits under the sign-up form, like "Create account" under sign in.
- **Alignment:** the form column and the plum panel both use a `1fr auto 1fr` grid, so the form and the panel content share the viewport's centre line. Keep it that way for new auth pages.
- **Invites:** activation is a one-time step reached from the invite email, so sign in has no permanent invite link. The `INVITE_ACTIVATION_REQUIRED` error links to `/activate-account`; that is the only place it appears. Don't add invite text to the header or under the form.
- **No floating Help button** (`HelpWidget`) on auth pages. It stays on marketing pages (`MainLayout`) and the dashboards.
- **Showcase panel** (`AuthShowcase`, used by sign in and sign up): an auto-advancing carousel (6s) of HTML/CSS product illustrations (`ShowcaseArt`), not images. Arrows and dots, no Pause button. It holds still on hover, on keyboard focus, when the tab is hidden, and under `prefers-reduced-motion`. Sample data in the illustrations stays illustrative (REQ-0142, "Supplier A"). Sign in and sign up show the same panel, with a faint dot-grid texture over the plum; the header's right slot is what tells the pages apart. Don't add testimonials or customer quotes unless they are real.
- **Partner logos** come from the admin-managed `GET /api/public/trusted-partners` via `useTrustedPartners()`, shown by `TrustedPartners` at the bottom of a plum panel. Never hard-code logos or customer names.
- **Sign up** (`RegisterPage`, routes `/register/*`) is an account screen followed by onboarding, the pattern where sign-in details come first and company details after: 1) `/register`, account screen with the plum panel: full name, email or phone (used to sign in), password + confirm password, "Create account", then "Sign up with Google" under it (shows "Coming soon" until the server can create accounts from Google; then it should skip this screen and pre-fill the name); 2) `/register/organization`, onboarding with its own plum panel (`SignUpPanel`: the three steps as a checklist via `SignUpStepper`, with "Account" done and finished steps clickable, a "What happens next" note about admin approval, and the partner logos): account type cards (Organization = API role `supervisor`, Supplier), company, industry (`SelectMenu`, never a native `<select>`), optional logo; 3) `/register/about`: position, phone, terms. Each step validates its own fields; Back (or clicking a finished step in the panel) keeps what was typed. Everything is still sent as one registration at the end (the server has no create-account-first endpoint yet). A draft (never the passwords or logo) is kept in sessionStorage, so a refresh keeps the typing; an onboarding URL whose earlier steps aren't filled in (e.g. passwords lost on refresh) sends people back to that step. Every registration waits for admin approval, so success shows "Registration sent" with a link back to sign in.
- **Passwords** (`PasswordStrength`): must meet all four checks (8+ characters, upper and lowercase, a number, a symbol); a 4-segment meter goes red → orange → lime → green (Weak, Fair, Good = all checks, Strong = all checks and 12+ characters), with a live checklist that folds away once every check passes (making room for "Passwords match"). Confirm fields use `PasswordMatch`: from the first character, a neutral "Passwords don't match" until it turns green "Passwords match"; the red "Passwords do not match." error only appears on submit.
- **Password recovery:** `/forgot-password` asks for the email (inline errors; "no account" shows under the field with a Create account link, since the server says so), then a "Check your email" screen with the address, the 1-hour expiry, "Click to resend" (30s cooldown) and "Try another" (no primary button there). `/reset-password?token=…` (the emailed link) has the new password + `PasswordStrength` + confirm with `PasswordMatch`, then "Password reset" with a Sign in button. A missing token or the server's "invalid or expired" error shows its own screen with "Request a new link". Every screen starts with `AuthIntro` (neutral icon tile, centred title and text) and ends with a quiet "← Back to sign in" (`.backLink`), like a minimal Untitled-UI-style flow; fields stay left-aligned.
- **Account activation** (`/activate-account`, the same simple look): 1) work email + 6-digit code from the invite (digits only, mono), Continue, "Resend code" (60s cooldown, the server allows one a minute); 2) choose a password (`PasswordStrength` + `PasswordMatch`), "Activate account", "← Back"; 3) "Account activated" with Sign in. The server only checks the code when the password is sent (`/auth/complete-invite`), so a code or invitation error returns to step 1 with the message there and focus in the code field.
- **Dropdowns** use `SelectMenu` (ARIA select-only combobox: arrows, Home/End, Enter, Escape, type to jump), styled like the inputs.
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
