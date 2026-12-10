# Inclusive Merapi Assistant

## Technical Overview

Progressive Web App delivering official Mount Merapi volcanic activity reports from MAGMA Indonesia (PVMBG) with server-side AI simplification, dual accessibility modes (Deaf and Blind), and offline resilience.

## Tech Stack & Repository Layout

- **Installed stack**: Nuxt `^4.7.1`, Vue `^3.5.46`, Vue Router `^5.5.3`, TypeScript (`tsconfig.json`), `npm` (`package-lock.json`), Bootstrap `~5.3.9`, Bootstrap Icons `^1.13.2`, Atkinson Hyperlegible Next (`@fontsource-variable/atkinson-hyperlegible-next` `^5.3.1`).
- **Existing files**:
  - `nuxt.config.ts` — Nuxt config and ordered global CSS imports.
  - `app/app.vue` — application entry point.
  - `app/assets/css/main.css` — Bootstrap CSS variable overrides (`'Atkinson Hyperlegible Next Variable'`, `1rem` base size, `1.6` line height).
  - `app/plugins/bootstrap.client.ts` — client-only `bootstrap.bundle.min.js` loader.
  - `public/` — static assets (`favicon.ico`, `robots.txt`).
- **Planned integrations *(not yet implemented)***: Web App Manifest + Service Worker, IndexedDB, Web Speech API (`id-ID`), MAGMA Indonesia API, Gemini AI API.
- **Planned directories *(not yet scaffolded)***:
  - `server/api/` — internal proxy routes for external APIs.
  - `server/utils/` — MAGMA schema normalization, AI guardrail validator, and static fallback templates.
  - `app/components/` & `app/composables/` — Deaf/Blind mode views, TTS controller, and local cache helpers.
  - `app/data/` — bundled offline simulation report JSON and pre-validated explanation templates.

## Server Data Flow & AI Guardrails

- **Server-only proxy**: Clients call `server/api/` exclusively; never call external APIs directly from the browser.
- **Upstream timeouts**: Max 8s for MAGMA API; max 10s for Gemini AI API.
- **Field isolation**:
  - *Locked official fields (bypass AI, render verbatim)*: volcano name (`Gunung Merapi`), activity level/status, official hazard potential, official PVMBG recommendations, source (`MAGMA Indonesia — PVMBG`), and report timestamp (WIB).
  - *AI input*: descriptive technical narration only (visual observations, seismic summary, volcanology terms).
- **Guardrail & fallback**:
  - Gemini must return structured JSON with at most 5 concise plain-Indonesian points (1–2 sentences each).
  - Reject responses with invalid JSON schema, empty/excess points, or claims that alter the activity level or contradict PVMBG recommendations.
  - On AI failure, timeout, or rejection: never persist invalid output; serve intact official fields with a status-mapped static fallback template.
  - Skip AI calls when the latest report ID/timestamp matches valid cached data, and never pair an older explanation with a newer official report.
- **Cache integrity**: Incomplete or interrupted MAGMA syncs must not overwrite valid cached reports.

## Offline, UI & Accessibility Constraints

- **Self-hosted assets**: Keep CSS, icons (`bi bi-*`), and fonts self-hosted via npm so `.woff2` assets bundle locally for offline PWA use; never load them from external CDNs, and keep Bootstrap JS client-only to avoid SSR errors.
- **Connection states**:
  1. *Online*: fetch/validate official report, simplify/validate technical narration, and persist both to local cache.
  2. *Offline with cache*: serve app shell and last valid report/explanation pair.
  3. *Offline without cache*: serve bundled simulation data with an explicit simulation indicator.
- **Mode persistence**: Store Deaf/Blind mode preference locally (fall back to in-memory session state if storage is blocked in private mode). Switching modes must not clear cached reports or re-fetch data.
- **WCAG 2.1 Level AA**: Contrast >= 4.5:1 (normal text) and >= 3:1 (large text), min 44x44 px touch targets, min 16 px body font, full keyboard navigation with logical focus order, and status badges combining color, icon, and explicit text (never color alone).
- **Screen reader semantics**: HTML5 landmarks (`header`, `main`, `section`, `footer`), sequential headings (`h1` -> `h2`, no skipped levels), Indonesian `aria-label` on interactive/status controls, `aria-hidden="true"` on decorative icons, and `aria-live="polite"` for status/connection announcements.
- **TTS behavior**: Never auto-play on load. Provide manual Play, Pause/Resume, Replay, and Normal/Slow speed controls; call `speechSynthesis.cancel()` on mode switch or page exit; degrade gracefully when TTS or `id-ID` voice is unavailable.
- **Optional telemetry (P2)**: Anonymous only (no PII or GPS) and non-blocking on failure or offline state.

## Development, Verification & Git Conventions

- **Commands (`npm`)**: `npm install` (runs `postinstall`: `nuxt prepare`), `npm run dev`, `npm run build`, `npm run preview`, `npm run generate`.
- **Quality gates**: Typecheck, lint/format, and automated tests are not yet configured (`TBD`).
- **Environment *(planned)***: Keep MAGMA and Gemini server credentials in gitignored `.env` and document keys in `.env.example` (`TBD`).
- **Commit messages**: Follow [Conventional Commits v1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) (`<type>[optional scope][!]: <description>`, imperative lowercase summary, no trailing period).
