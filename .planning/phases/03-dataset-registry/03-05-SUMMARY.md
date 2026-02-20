---
phase: 03-dataset-registry
plan: 05
subsystem: dataset-registry
tags: [rust, typescript, fastapi, eventsource, sse, cors, sqlite, sidecar]

# Dependency graph
requires:
  - phase: 03-dataset-registry
    provides: Dataset inspect endpoint with UUID cache key, SSE download stream, useDownloadProgress hook
  - phase: 03-dataset-registry
    provides: UAT diagnosis of ID mismatch and EventSource error handler collision
provides:
  - Dataset ID in SQLite now matches sidecar cache key (UUID from inspect response)
  - EventSource error handler distinguishes server-sent errors from connection-level errors
  - CORS allows both localhost and 127.0.0.1 Tauri webview origins for SSE streams
affects: [04-inference-runner, any phase using useDownloadProgress or sidecar datasets endpoint]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - EventSource error discrimination via typeof event.data === 'string' before JSON.parse
    - Retry counter in onerror for graceful degradation (3 retries before giving up)
    - Sidecar UUID used as authoritative ID — Rust extracts from response instead of generating independently

key-files:
  created: []
  modified:
    - src-tauri/src/datasets.rs
    - src/hooks/useDownloadProgress.ts
    - sidecar/main.py

key-decisions:
  - "Extract sidecar's dataset_id UUID as SQLite record ID — unwrap_or_else(generate_id) as defensive fallback. Fixes ID mismatch root cause cleanly without adding a separate sidecar_id column (Option A chosen over Option B from debug doc)."
  - "EventSource 'error' addEventListener discriminates server-sent vs connection-level errors via typeof event.data === 'string' — this is the canonical approach since connection-level errors produce a plain Event with no .data, while server-sent error frames have string .data."
  - "onerror retry counter (3 retries) over immediately closing connection — EventSource auto-reconnect is a valuable browser primitive; we only escalate to error state after repeated connection-level failures."
  - "http://127.0.0.1:1420 added to CORS allow_origins — belt-and-suspenders fix alongside EventSource handler fix; covers Tauri webview that reports 127.0.0.1 origin instead of localhost."

patterns-established:
  - "Sidecar UUID as canonical ID: When a sidecar endpoint generates an identifier for a cache entry, the Rust command must extract and propagate that identifier as the SQLite record ID. Never generate a parallel ID independently."
  - "EventSource error discrimination: Always cast event to MessageEvent and check typeof me.data === 'string' before attempting JSON.parse on SSE error event listeners. Connection-level errors have no .data."
  - "Retry gate in onerror: Use a retryCount variable inside useEffect to allow EventSource auto-reconnect for transient failures, closing only after N retries."

requirements-completed: [DATA-04, DATA-05]

# Metrics
duration: 3min
completed: 2026-02-20
---

# Phase 3 Plan 05: UAT Gap Closure Summary

**Fixed dataset ID mismatch (Rust hex ID vs sidecar UUID) and EventSource error handler collision that killed SSE connections on transient network errors, eliminating root causes for UAT Tests 7, 11, and 14.**

## Performance

- **Duration:** ~3 min
- **Started:** 2026-02-20T05:48:26Z
- **Completed:** 2026-02-20T05:51:00Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- Fixed ID mismatch: Rust `load_dataset` now extracts `dataset_id` UUID from the sidecar inspect response and stores it as the SQLite record ID — the sidecar cache lookup for GET /datasets/{id}/samples now succeeds
- Fixed EventSource error handler: `addEventListener('error', ...)` now guards on `typeof me.data === 'string'` before JSON.parse, so connection-level errors (plain Event, no .data) no longer trigger `es.close()` and kill the SSE stream
- Added retry counter to `onerror`: allows up to 3 automatic EventSource reconnections before escalating to error state
- Added `http://127.0.0.1:1420` to sidecar CORS `allow_origins` (now 5 origins total) to cover Tauri webview sending 127.0.0.1 origin instead of localhost

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix dataset ID mismatch** - `a93c78a` (fix)
2. **Task 2: Fix EventSource error handling + CORS** - `c622401` (fix)

## Files Created/Modified
- `src-tauri/src/datasets.rs` - `load_dataset` now extracts `dataset_id` from sidecar response; `generate_id()` retained as defensive fallback only
- `src/hooks/useDownloadProgress.ts` - EventSource error handler guards on `.data` presence; `onerror` replaced with retry-aware handler (3 retries max)
- `sidecar/main.py` - Added `http://127.0.0.1:1420` to CORS `allow_origins`

## Decisions Made
- Used Option A (extract sidecar UUID as SQLite ID) over Option B (separate `sidecar_id` column) — minimal, correct fix that aligns both systems on a single identifier without schema migration
- Kept `generate_id()` function and used it as `unwrap_or_else` fallback — defensive without removing existing infrastructure
- Set retry limit at 3 in `onerror` — enough for transient network hiccups, not so many as to mask real failures

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None. Both `cargo check` and `npx tsc --noEmit` passed cleanly after each change.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- UAT Tests 7, 11, and 14 root causes eliminated — dataset thumbnail browsing and HuggingFace download should now work end-to-end
- Phase 3 (Dataset Registry) fully complete — all plans executed, all UAT gaps closed
- Phase 4 (Inference Runner) can begin: TanStack Query adapter and react-konva React 19 compatibility should be verified before first plan executes (existing blocker in STATE.md)

---
*Phase: 03-dataset-registry*
*Completed: 2026-02-20*
