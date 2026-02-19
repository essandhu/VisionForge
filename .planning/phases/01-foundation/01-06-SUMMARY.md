---
phase: 01-foundation
plan: 06
subsystem: ui
tags: [tauri, vite, cors, fastapi, splashscreen, react]

# Dependency graph
requires:
  - phase: 01-foundation
    provides: Tauri 2.x app shell with sidecar lifecycle management, status dashboard, and system info hook
provides:
  - Vite-served splashscreen at /splashscreen.html (public/ location)
  - FastAPI CORS allowing http://tauri.localhost (Windows WebView2 origin)
  - useSystemInfo error handling that always surfaces a visible error banner
affects: [02-model-management, all phases using sidecar fetch]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Vite public/ for static assets served at root in dev and bundled into dist/ for production"
    - "CORS must include both http:// and https:// tauri.localhost variants for cross-platform Tauri 2.x"
    - "Error message guard: (err instanceof Error && err.message) ? err.message : fallback — prevents empty-string falsy causing invisible errors"

key-files:
  created:
    - public/splashscreen.html
  modified:
    - sidecar/main.py
    - src/hooks/useSystemInfo.ts

key-decisions:
  - "Splashscreen served from public/ not src/ — Vite only exposes public/ contents at root URL; src/ files require explicit imports"
  - "CORS origin http://tauri.localhost added alongside https://tauri.localhost — Windows WebView2 sends HTTP origin in Tauri 2.x, HTTPS variant alone is insufficient"
  - "Empty err.message guard added — opaque CORS network errors produce err.message='' which is falsy; explicit truthy check prevents silent infinite loading state"

patterns-established:
  - "Gap closure plans: UAT failures drive targeted fix plans with root-cause analysis before code changes"

requirements-completed: [FOUND-01, FOUND-02, FOUND-03]

# Metrics
duration: 1min
completed: 2026-02-19
---

# Phase 1 Plan 06: Gap Closure — Splashscreen + System Info CORS Summary

**Splashscreen moved to public/ for Vite dev server; FastAPI CORS extended to http://tauri.localhost; useSystemInfo error banner guaranteed non-empty on CORS network failures**

## Performance

- **Duration:** 1 min
- **Started:** 2026-02-19T05:09:29Z
- **Completed:** 2026-02-19T05:11:08Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- Splashscreen HTML now served by Vite at /splashscreen.html in dev mode (moved from src/ to public/)
- FastAPI CORS middleware now permits Windows WebView2 requests from http://tauri.localhost (not just https://)
- System info error handling guarantees a truthy error string so the error banner renders instead of showing "Loading..." forever

## Task Commits

Each task was committed atomically:

1. **Task 1: Move splashscreen.html to public/ for Vite dev server** - `3dc7f91` (fix)
2. **Task 2: Fix CORS origins and useSystemInfo error handling** - `25a15e9` (fix)

**Plan metadata:** (docs commit — see final commit hash)

## Files Created/Modified
- `public/splashscreen.html` - Splashscreen HTML relocated from src/ to public/ so Vite serves it at /splashscreen.html
- `sidecar/main.py` - Added http://tauri.localhost to CORS allow_origins
- `src/hooks/useSystemInfo.ts` - Updated catch block to guard against empty err.message

## Decisions Made
- Splashscreen served from public/ not src/: Vite only exposes public/ contents at root URL; src/ files require explicit module imports and are not served as static assets.
- CORS origin http://tauri.localhost added alongside https://tauri.localhost: Windows WebView2 sends HTTP origin in Tauri 2.x; the HTTPS variant alone was silently blocking all system info requests on Windows.
- Empty err.message guard: Opaque CORS network errors produce err.message="" which is falsy in JavaScript. The original ternary `err instanceof Error ? err.message : fallback` returned an empty string (truthy check passes, returns ""), causing the error banner condition `{infoError && ...}` to never render.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All UAT gap closure items addressed: splashscreen (Test 2) and system info CORS (Test 7)
- Phase 1 Foundation is complete with all planned functionality working
- Ready to proceed to Phase 2 — Model Management

---
*Phase: 01-foundation*
*Completed: 2026-02-19*

## Self-Check: PASSED

- FOUND: public/splashscreen.html
- CONFIRMED DELETED: src/splashscreen.html
- FOUND: sidecar/main.py
- FOUND: src/hooks/useSystemInfo.ts
- FOUND commit: 3dc7f91 (Task 1)
- FOUND commit: 25a15e9 (Task 2)
