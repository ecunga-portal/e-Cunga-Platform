# eCunga Portal

The product name is written **eCunga** (no hyphen) in everything visitors read on the public site. File names (`/e-Cunga.webp`, the repo) and the domain `ecunga.com` stay as they are; the dashboards still say "e-Cunga" until their owner changes them.

Inventory and procurement workflow for organizations in Rwanda (healthcare first): stock, requisitions, supervisor approval, supplier proformas, accountant payment and closure.

Monorepo with npm workspaces:

- `client/` — Vite 6 + React 18 + TypeScript, react-router 7, react-query, CSS Modules
- `server/` — Node + TypeScript API (port 5000), MongoDB

## Folder layout (client/src)

- `pages/public/` — marketing pages (home, facilities, suppliers, pricing, about, contact, legal; the four legal documents share `LegalNoticePage`, with tabs between them and a sticky "On this page" list); Facilities, Suppliers and Pricing share `AudiencePages.module.css` and are built from `components/home` sections.
- `pages/auth/` — sign in, sign up, password recovery, activation, OAuth callback. `AuthForms.module.css` lives here too (the dashboard uses its `.error`).
- `pages/app/` — dashboards (not ours).
- `components/home/` — public-site sections, one component each (hero exploded view, which phones replace with just its REQ-0142 card; How it works with a role chip per step in `HomeJourney`; features bento; `AudienceSection`, the home page's two cards to /facilities and /suppliers; `FacilityFixes` (each problem beside its fix), `FacilitySteps` (the five steps on one rail), sectors, suppliers, pricing, FAQ; `CtaBand`, the closing call to action, which each page words and styles its own way (`variant`: `card` = slim plum card on home, `open` = no card on /facilities; /suppliers closes with `CtaLinks` instead, its next steps as full-width link rows between thin rules; /pricing closes with `PricingHelp`, a slim "Not sure which plan fits?" bar under the plans). Sections that open a page take `as="h1"` for their title (`PricingSection`); `components/site/PageHero` opens an audience page; every page hero sits on the header's plum, like home and Pricing, and pages differ in layout instead (`tone`: `plum` is copy beside the art, `bento` puts the title across the top (with a light plum `accent` phrase), then the lead and buttons on a white-tinted tile beside the art on a warm tile, `split` has no art: the title on the left, lead and buttons on the right, `children` in a row underneath; a hero can drop the art altogether; /facilities uses `bento` with `FacilityHeroArt`, a stock overview, so it doesn't repeat home's REQ-0142 card; /suppliers uses `split` with a "Sell to" row of the four buyer types). Pages: home = hero + partners, How it works, Features, audience cards, FAQ, CTA; `/facilities` = PageHero, fixes, steps (links to How it works), sectors, open CTA; `/suppliers` = PageHero, why list your products (`SupplierReasons`), three supplier steps beside the request inbox (`SupplierSteps`, `SupplierInboxArt`), link-row CTA (never mention supplier fees, nor that suppliers join free: a business decision); `/pricing` = plans (Essential lists its features; Professional and Enterprise open with "Everything in {plan}, plus:" and list only what they add), help bar; `/about` = centred plum hero, story, goals, who we serve (cards link to /facilities and /suppliers), a quiet close with no card. The FAQ lives on home only: an answer that belongs to another page stays short and links there (`more` in `HomeFaq`). `HeroPartners` is the "Trusted by" strip right under the hero: full width, white, admin-managed logos (`useTrustedPartners`) in their original colours, each trimmed of its empty margin (`trimLogo`) and sized by area so they look equal in same-size chips. The row stands still when the logos fit (desktop today: each logo once, nothing repeats). When they don't: phones, touch screens and reduced motion get a row people swipe through (nothing moves on its own); desktop gets a loop with faded edges and a Pause button (WCAG 2.2.2), holding still on hover/focus. Don't make it glide when the logos fit: the loop repeats them and competes with the travelling card. The travelling card crosses it, so the strip is layered above the card (z-index 6 vs 5) and the card slides behind it. The public header is a full-width plum bar with bold white links and a white "Get started"; the hero continues it edge to edge in the same plum. Pricing opens with a short plum band (title and billing switch, continuing the header's plum) and the white plan cards rise out of it onto white; the other sections alternate white and `--ec-color-bg-band` (How it works, the audience cards, Sectors), so the plum cards in them stand out. Landing sections have no small uppercase label above their headings (only the hero keeps its kicker). How it works is a stack of step cards (plum, each a shade darker; the last one, the closed order, deep green) that stick a little lower each as you scroll, beside the sticky stage card; below 1024px the stage card hides, each step shows its own REQ-0142 card, and the cards still stack, sticking just under the header. One REQ-0142 card travels down the home page on desktop (`usePageJourney`); its stops are the `data-journey` elements, so keep those when changing a section. The card only moves through clear space, never over text: it flies from the hero to the How it works stage (How it works and Features keep their headings on the left so the right lane stays free), then drops into this month's bar in the Reports tile, where the trip ends; the stock row restocks on scroll. When adding a stop, re-check that the card doesn't cover any content.
- `components/auth/` — auth form pieces. `components/site/` — public-site chrome used by `MainLayout`/`AuthSplitLayout` (SiteHeader, SiteFooter, BrandLockup, HashSectionLink, HomeTopLink, ScrollToTop). The links live in `siteNav.ts`. The home page is the product overview, reached from the logo (no header link of its own). The header links each open a page: Facilities · Suppliers · Pricing · About us · Contact (no dropdowns, at most 5 links, the current page highlighted). The footer repeats them as a sitemap, plus home sections (How it works, Features, FAQ) and the legal pages. `/ecosystem/*` redirects to `/facilities`. `/contact` (`ContactPage`) has no hero band and no single big card: on the warm page, the title, a green "We reply within one business day" note and three small contact cards (email; call or WhatsApp; Kigali and hours, from `contactInfo.ts`) sit on the left, and the form has its own white card on the right (phones: title, form, then the cards). The form: an "I'd like to" choice (Book a demo / Ask a question / Get support, cards like the sign-up account type), names, work email, organization type (`SelectMenu`), message, built from `AuthForm` styles with inline errors, then a "Message sent" screen. Every "Book a demo" button links to `/contact?topic=demo`, which preselects the topic. The API still takes one message, so the topic goes in as its first line (`[Demo request]`) for the admin inbox.
- `components/` (top level) — shared with the dashboards; moving these means editing dashboard imports, so leave them.
- `layouts/`, `hooks/`, `utils/`, `context/`, `i18n/`, `styles/tokens.css` as named.
- **SEO:** `index.html` holds the default title, description, Open Graph/Twitter tags (link previews: those crawlers don't run JS) and JSON-LD. `components/site/PageMeta.tsx` sets title, description, canonical and robots per route (keys under `seo.*`; unlisted routes are noindex). `public/og-image.png` and `apple-touch-icon.png` come from `node client/scripts/generate-social-images.mjs`. Keep `public/sitemap.xml` and `robots.txt` in step with public routes.

## Commands

```bash
npm run dev           # client + server together
npm run dev:client    # client only (Vite, port 5173)
npm run typecheck     # tsc in both workspaces
npm run build         # build both workspaces
```

Before calling a client change done: `npm run typecheck -w client` and `npm run build -w client` must pass, and the page must be checked in a browser at desktop (1440px) and mobile (375px) widths. Auth pages must also fit a small laptop window (1366×657) without scrolling.

## Who owns what

- **Public site** (home `/`, `/facilities`, `/suppliers`, `/pricing`, `/about`, `/contact`, legal pages, `/login`, `/register`, password reset, activate account) — being revamped on `feat/landing-page-revamp`.
- **Dashboards** (`/app/*`, `client/src/pages/app/`, `AppShell`) — owned by another developer. Do not change them, and do not change existing values in `client/src/theme.css`: they style the dashboards too.

## Design system

The full design system (principles, tokens with their values, colour on plum and navy, page patterns, forms, do and don't) is in `DESIGN.md`; read it before any public-site styling:

@DESIGN.md

The rules most often missed:

- Tokens only (`client/src/styles/tokens.css`): roles like `--ec-color-text` over primitives, never raw hex. They only add names, so the dashboards are unaffected.
- Font is DM Sans via `--ec-font-brand`: set it on public page roots (the dashboard theme's font is never loaded). Sizes are px because 1rem = 13px here.
- Buttons and inputs use `--ec-radius-control` (10px, not pills) and are 44px tall. One plum button per form.
- On plum or navy: white text, a white main button with plum text, white focus rings.
- Motion uses the duration tokens (0 under reduced motion); no blur-ins, staggered build-ups or moving buttons.

## UI conventions

- Labels in sentence case; label above field; inline errors under the field, focus the first invalid one.
- On sign in, "Remember for 30 days" and "Forgot password?" share one row under the password. Every password field is a `PasswordInput`.
- Keep things compact: when a page feels big, reduce sizes and spacing first. No legal/copyright footer on auth pages.
- Don't invent features, numbers or claims in UI copy. Sample data must look illustrative.
- Keep existing routes, API calls and business logic when restyling.

## Auth pages

- **Sign in and sign up** use `AuthSplitLayout` (`client/src/layouts/`): white form column on the left (header with `BrandLockup` + an optional `headerAction`), plum panel on the right (`aside`, hidden below 1024px; omit it for a single centred column). Pass page content as `children` when the page drives the panel (sign up does); otherwise the nested route renders. Forgot and reset password use it without the panel (one simple centred column); so does account activation.
- **Shared form styles** live in `client/src/components/auth/AuthForm.module.css` (title, lead, alert, field, label, input, toggle, buttons, links). Page-specific styles go in the page's own module.
- **Header right slot:** empty on sign in and sign up (just the logo). Sign-up progress is a "Step 2 of 3" counter with a thin bar above the form title (`SignUpProgress`), on all three screens. "Already have an account? Sign in" sits under the sign-up form, like "Create account" under sign in.
- **Alignment:** the form column and the plum panel both use a `1fr auto 1fr` grid, so the form and the panel content share the viewport's centre line. Keep it that way for new auth pages. On windows 760px tall or less the form column drops the empty bottom row and centres the form under the header instead, so sign up (the longest form) fits 1366×657.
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
