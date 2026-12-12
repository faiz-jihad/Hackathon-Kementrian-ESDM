# Inclusive Merapi Assistant

## Technical Overview

Progressive Web App delivering official Mount Merapi volcanic activity reports from MAGMA Indonesia (PVMBG) with server-side AI simplification, dual accessibility modes (Deaf and Blind), and offline resilience.

## Tech Stack & Repository Layout

- **Installed stack**: Nuxt `^4.7.1`, Vue `^3.5.46`, Vue Router `^5.5.3`, TypeScript (`tsconfig.json`), `npm` (`package-lock.json`), OpenAI SDK (`openai` `^7.74.0`), Bootstrap `~5.3.9`, Bootstrap Icons `^1.13.2`, Atkinson Hyperlegible Next (`@fontsource-variable/atkinson-hyperlegible-next` `^5.3.1`).
- **Repository structure**:
  - `nuxt.config.ts` — Nuxt config, server-only `runtimeConfig` placeholders for MAGMA/AI APIs, PWA manifest/service worker, and ordered global CSS imports.
  - `app/app.vue` — application entry point.
  - `app/assets/css/main.css` — Bootstrap CSS variable overrides (`'Atkinson Hyperlegible Next Variable'`, `1rem` base size, `1.6` line height).
  - `app/plugins/` — client-only `bootstrap.bundle.min.js` and PWA service-worker loaders.
  - `app/components/` & `app/composables/` — Deaf/Blind mode views, hazard map, TTS controller, accessibility mode state, and IndexedDB cache/sync helpers.
  - `server/api/` — internal proxy routes for MAGMA report, WMS metadata/tiles, and anonymous telemetry.
  - `server/utils/` — MAGMA schema normalization, AI guardrail validator, OpenAI-compatible AI simplifier, static fallback templates, structured external logger, telemetry, and WMS tile cache.
  - `shared/` — shared TypeScript contracts (`shared/types/merapi.ts`), constants (`shared/constants/merapi.ts`), and bundled offline simulation data (`shared/data/simulation.ts`).
  - `public/` — static assets (`favicon.ico`, `robots.txt`).
  - `.env.example` — placeholder environment variables for server-side MAGMA, AI, and logging config.
  - `scripts/fetch-magma-token.mjs` — CLI helper to log in to MAGMA Open API v2 and persist the reusable Bearer token into `.env`.
  - `tests/` — `node:test` suites covering MAGMA normalizer, AI guardrail/simplifier, report flow/TTS/cache validation, external logger, telemetry, WMS cache, and `scripts/fetch-magma-token.mjs`.

## Server Data Flow & AI Guardrails

- **Server-only proxy**: Clients call `server/api/` exclusively; never call external APIs directly from the browser.
- **Upstream timeouts**: Max 8s for MAGMA API; max 10s for AI simplification API (`AI_BASE_URL` OpenAI-compatible endpoint).
- **MAGMA Open API v2** ([API documentation](https://documenter.getpostman.com/view/8106830/2sBY4Mu1rW)):
  - *Auth & credentials*: Login and all `/api/v2/**` calls must run server-side using `Authorization: Bearer <token>` obtained from `POST https://vsi.esdm.go.id/data/api/login/stakeholder?app_id=...&secret_key=...`. Store `app_id`, `secret_key`, and the reusable Bearer token in environment variables only (never in source code, public repos, or client bundles).
  - *Token reuse & login limit*: Tokens remain valid until the end of `expired_at` (`00:00 UTC` / `07:00 WIB` the next day). Successful logins are limited to 1 request/hour per `app_id` (failed attempts: 10/hour -> `429` with `Retry-After`); persist and reuse the token rather than logging in per request.
  - *Rate limits & caching*: `/api/v2/**` is limited to 60 requests/minute and 5,000 requests/day per `app_id` (resets `00:00 UTC` / `07:00 WIB`); honor `429` + `Retry-After` without tight retry loops. Cache responses server-side and never poll at intervals shorter than 3 seconds.
- **Field isolation**:
  - *Locked official fields (bypass AI, render verbatim)*: volcano name (`Gunung Merapi`), activity level/status, source (`MAGMA Indonesia, PVMBG`), and report timestamp (WIB). Verbatim PVMBG official hazard potential and recommendations are also preserved intact in the collapsible full official report panel and served directly as the Section 2 fallback.
  - *AI input*: two separated inputs for two non-overlapping sections: (1) `guidance` (simplifies official hazard potential and PVMBG recommendations without altering distances, river names, or compass sectors) and (2) `observations` (simplifies visual, climatology, and seismic narration and volcanology terms without repeating status or recommendations).
- **Guardrail & fallback**:
  - AI must return structured JSON `{ "guidance": [...], "observations": [...] }` with 1–5 concise plain-Indonesian points per section (1–2 sentences each).
  - Reject responses with invalid JSON schema, empty/excess points, or claims that alter the activity level or contradict PVMBG recommendations.
  - Enforce mandatory factual preservation on `guidance`: all official distance/radius numbers (`km`/`meter`), river names (`Sungai`/`Kali`), and compass directions/sectors must appear accurately without additions or omissions. If `observations` is valid but `guidance` fails structure or factual preservation checks, apply partial fallback (Section 2 renders verbatim official PVMBG text while Section 3 uses AI observations) and do not cache the partial result.
  - On AI failure, timeout, or hard rejection: never persist invalid output; serve intact official fields (including verbatim hazard potential and recommendations in Section 2) with a status-mapped static observation template in Section 3.
  - Skip AI calls when the latest report ID/timestamp matches valid cached data (only when both `source === 'ai'` and `guidance.source === 'ai'`), and never pair an older explanation with a newer official report.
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

- **Commands (`npm`)**: `npm install` (runs `postinstall`: `nuxt prepare`), `npm run dev`, `npm run build`, `npm run preview`, `npm run generate`, `npm run magma:gettoken`, `npm test`.
- **Quality gates**: `npm test` (`node --test`) covers MAGMA normalizer, AI guardrail/simplifier, report flow/TTS/cache validation, external logger, telemetry, WMS cache, and `scripts/fetch-magma-token.mjs`; typecheck and lint/format are not yet configured (`TBD`).
- **IDE tooling (optional)**: When connected and available, you may use the JetBrains WebStorm MCP server (`webstorm` / `mcp__webstorm__*`) for IDE diagnostics, code inspection, symbol navigation, refactoring, and formatting; fall back to standard workspace/CLI tools if unavailable.
- **Environment**: Keep MAGMA (`MAGMA_API_BASE_URL`, `MAGMA_APP_ID`, `MAGMA_SECRET_KEY`, `MAGMA_API_TOKEN`, `MAGMA_API_TOKEN_EXPIRES_AT`), AI (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_REASONING_EFFORT`), and logging (`LOG_LEVEL`, `LOG_FORMAT`) server config/credentials in gitignored `.env`; document placeholder keys in `.env.example`.
- **Commit messages**: Follow [Conventional Commits v1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) (`<type>[optional scope][!]: <description>`, imperative lowercase summary, no trailing period).
