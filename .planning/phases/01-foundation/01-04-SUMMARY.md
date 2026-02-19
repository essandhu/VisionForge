---
phase: 01-foundation
plan: 04
subsystem: ui
tags: [react, typescript, tailwind, sse, eventsource, status-dashboard, status-bar, dev-console, sidecar-api, tauri-invoke]

# Dependency graph
requires:
  - phase: 01-01
    provides: Tauri 2.x scaffold with React/TypeScript/Vite/Tailwind, get_db_status Tauri command
  - phase: 01-02
    provides: FastAPI sidecar on port 8765 with /health/stream SSE, /system/info, /system/ping endpoints
  - phase: 01-03
    provides: Rust sidecar lifecycle with restart_sidecar command, sidecar-stdout/sidecar-stderr Tauri events
provides:
  - StatusDashboard component: 5-card diagnostic view (Sidecar, GPU/Compute, System, Database, IPC Test)
  - StatusBar: 32px fixed bottom bar with GPU badge and live connection indicator
  - DevConsole: hidden developer panel (Ctrl+Shift+D) with Tauri event log, source filtering, auto-scroll
  - useSidecarHealth hook: SSE EventSource with staleness detection and auto-reconnect
  - useSystemInfo hook: /system/info fetch with refresh support
  - sidecar.ts: SIDECAR_URL, sidecarFetch/sidecarGet HTTP helpers, API response types
affects: [02-model-registry, all-phases-using-frontend, all-phases-using-sidecar-api]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - SSE health hook: EventSource with staleness timer (6s = 3x interval), auto-reconnect (3s delay, 5 retries), cleanup on unmount
    - Sidecar fetch pattern: sidecarFetch() prepends SIDECAR_URL, throws on non-ok; sidecarGet<T>() returns parsed JSON
    - Shared health state: useSidecarHealth() called once in App.tsx, passed as prop to StatusDashboard and StatusBar to avoid duplicate SSE connections
    - DevConsole ring buffer: max 500 entries, always-mounted for event collection, slide-in CSS transition (h-72)
    - Tauri invoke pattern: invoke<T>("command_name") used for get_db_status and restart_sidecar in React components
    - useCallback + useEffect fetch pattern: fetchInfo wrapped in useCallback, called via useEffect([fetchInfo]) with refresh returning new call

key-files:
  created:
    - src/lib/sidecar.ts
    - src/hooks/useSidecarHealth.ts
    - src/hooks/useSystemInfo.ts
    - src/components/StatusDashboard.tsx
    - src/components/StatusBar.tsx
    - src/components/DevConsole.tsx
  modified:
    - src/App.tsx

key-decisions:
  - "Health state hoisted to App.tsx: useSidecarHealth() called once in App and passed as prop — avoids two parallel SSE connections (StatusDashboard + StatusBar both need health)"
  - "SIDECAR_URL as plain constant (not import.meta.env): tsconfig.json does not reference vite/client types; avoids TS2339 error and keeps library code simple"
  - "useEffect for DatabaseCard fetch: useState initializer pattern was incorrect — useCallback + useEffect([fetchDb]) is idiomatic React for side-effect-on-mount"
  - "DevConsole always mounted: Tauri event listeners collect sidecar-stdout/stderr history even while console is hidden — user sees full log on first open"

patterns-established:
  - "Hook prop pattern: expensive hooks (SSE connections) lifted to App.tsx, passed as props to consumers to avoid duplicate subscriptions"
  - "Sidecar API layer: all fetch calls go through sidecarFetch/sidecarGet in src/lib/sidecar.ts — consistent error handling and URL construction"
  - "Card layout: bg-gray-900, border-gray-800, rounded-xl with Row label/value pairs for diagnostic data"

requirements-completed: [FOUND-01, FOUND-02, FOUND-03, FOUND-04]

# Metrics
duration: 3min
completed: 2026-02-19
---

# Phase 1 Plan 04: Status Dashboard Summary

**React status dashboard with live SSE health stream, GPU/hardware cards, IPC ping test, hidden DevConsole (Ctrl+Shift+D), and fixed status bar — complete Phase 1 diagnostic UI**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-19T03:37:52Z
- **Completed:** 2026-02-19T03:41:39Z
- **Tasks:** 2 of 3 (Task 3 awaiting human verification)
- **Files modified:** 7

## Accomplishments
- sidecar.ts library with typed HTTP helpers and API response interfaces (HealthResponse, SystemInfo, PingResponse)
- useSidecarHealth hook: SSE EventSource connecting to /health/stream, staleness detection (6s), auto-reconnect (3s/5 retries), cleanup
- useSystemInfo hook: fetch /system/info on mount, optional ?refresh=true cache-bust, loading/error states
- StatusDashboard: 5-card grid (Sidecar health, GPU/Compute, System specs, Database, IPC ping) with dark Tailwind theme
- StatusBar: 32px fixed bottom bar with GPU badge (CUDA/MPS/CPU), live sidecar indicator, keyboard hint
- DevConsole: slide-in panel from bottom, Tauri event listener for sidecar-stdout/stderr/error/terminated, source-filtered timestamped log, 500-entry ring buffer, auto-scroll

## Task Commits

Each task was committed atomically:

1. **Task 1: Build sidecar API hooks, status dashboard, and status bar** - `a69d421` (feat)
2. **Task 2: Build hidden developer console with IPC message log** - `38bc812` (feat)
3. **Task 3: End-to-end verification** - PENDING human verification

**Plan metadata:** TBD (docs: complete plan — pending after checkpoint resolution)

## Files Created/Modified
- `src/lib/sidecar.ts` - SIDECAR_URL constant, sidecarFetch/sidecarGet helpers, TypeScript response interfaces
- `src/hooks/useSidecarHealth.ts` - EventSource SSE hook with staleness timer, auto-reconnect, cleanup
- `src/hooks/useSystemInfo.ts` - fetch hook for /system/info with refresh support
- `src/components/StatusDashboard.tsx` - 5-card diagnostic grid with Sidecar/GPU/System/Database/IPC cards
- `src/components/StatusBar.tsx` - Fixed 32px bottom bar with GPU badge and connection indicator
- `src/components/DevConsole.tsx` - Hidden developer panel with Tauri event log, filter buttons, auto-scroll, ring buffer
- `src/App.tsx` - Wires StatusDashboard + StatusBar + DevConsole, hoists useSidecarHealth, Ctrl+Shift+D handler

## Decisions Made
- Health state hoisted to App.tsx: `useSidecarHealth()` called once and passed as prop to both `StatusDashboard` and `StatusBar` — avoids two parallel SSE connections to the same stream
- `SIDECAR_URL` as a plain string constant instead of `import.meta.env.VITE_SIDECAR_URL` — the tsconfig.json does not reference `vite/client` types (would cause TS2339), and the port is not user-configurable in Phase 1
- `useEffect([fetchDb])` pattern for `DatabaseCard` — the `useState` initializer approach was incorrect React idiom; `useCallback + useEffect` is the proper side-effect-on-mount pattern
- `DevConsole` is always mounted (not conditionally rendered): Tauri event listeners persist in background so the log accumulates sidecar output before the user ever opens the console

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed DatabaseCard fetch timing**
- **Found during:** Task 1 (StatusDashboard implementation)
- **Issue:** Initial code used `useState(() => { void fetchDb(); })` — a useState initializer runs synchronously during render, making it an incorrect pattern for async side effects
- **Fix:** Changed to `useEffect(() => { void fetchDb(); }, [fetchDb])` — proper React pattern for fetch-on-mount
- **Files modified:** `src/components/StatusDashboard.tsx`
- **Verification:** TypeScript passes; no side-effect-in-render warning
- **Committed in:** `a69d421` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Fix was required for correct React data fetching behavior. No scope creep.

## Issues Encountered
- `import.meta.env.VITE_SIDECAR_URL` caused TS2339 error because tsconfig.json lacks `vite/client` reference. Fixed by using a plain constant — correct approach for Phase 1 where port is fixed.

## User Setup Required
None — no new external service configuration beyond existing Rust toolchain blocker.

## Next Phase Readiness
- Complete React diagnostic frontend: launch `npm run tauri dev` and verify end-to-end IPC (Task 3 checkpoint)
- After Task 3 verification: Phase 1 foundation is complete — Tauri app, Python sidecar, SQLite database, Rust lifecycle, and React status dashboard all wired together
- Phase 2 (Model Registry) can build on the established sidecar API pattern and Tauri command pattern

## Self-Check: PASSED

Files verified on disk:
- FOUND: src/lib/sidecar.ts
- FOUND: src/hooks/useSidecarHealth.ts
- FOUND: src/hooks/useSystemInfo.ts
- FOUND: src/components/StatusDashboard.tsx
- FOUND: src/components/StatusBar.tsx
- FOUND: src/components/DevConsole.tsx
- FOUND: src/App.tsx

Task commits `a69d421` and `38bc812` verified in git history.

---
*Phase: 01-foundation*
*Completed: 2026-02-19 (partial — Task 3 pending human verification)*
