---
phase: 03-dataset-registry
plan: 09
subsystem: api
tags: [sse, fastapi, threading, eventsource, typescript, datasets]

# Dependency graph
requires:
  - phase: 03-dataset-registry
    provides: HuggingFace dataset download via SSE stream, useDownloadProgress hook, inspect endpoint

provides:
  - SSE heartbeat every 15s during load_dataset() blocking call (threading.Timer loop)
  - inspect_dataset_endpoint as plain def (FastAPI thread pool, not event loop blocking)
  - retryCount reset to 0 on each successful SSE event to prevent premature stream closure
  - Heartbeat event listener on frontend that silently ignores keep-alive events

affects: [04-inference-runner, any future SSE streaming over long-running background operations]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - threading.Timer heartbeat for SSE keep-alive during blocking synchronous calls
    - FastAPI sync def for CPU-intensive endpoints (thread pool via anyio)
    - SSE retryCount reset on successful events to prevent stale exhaustion

key-files:
  created: []
  modified:
    - sidecar/routers/hub_datasets.py
    - sidecar/routers/datasets.py
    - src/hooks/useDownloadProgress.ts

key-decisions:
  - "threading.Timer heartbeat (not asyncio) — _run_dataset_download runs in a thread (not async), asyncio.run_coroutine_threadsafe posts heartbeat events back to the event loop queue"
  - "retryCount reset in all three success handlers (progress, complete, heartbeat) — reset on any received event prevents accumulated count from earlier blips killing a healthy long download"
  - "Dedicated heartbeat event listener on frontend (not handled in generic message listener) — backend sends named SSE events via yield {event: event_type, ...}; named events do not trigger the generic message handler"

patterns-established:
  - "SSE heartbeat pattern: threading.Timer loop fires every 15s, stops via threading.Event in finally block; safe for daemon threads"
  - "Sync def for blocking FastAPI endpoints: async def blocks event loop; plain def gets run in anyio thread pool automatically"

requirements-completed: [DATA-04]

# Metrics
duration: 4min
completed: 2026-02-23
---

# Phase 03 Plan 09: SSE Reliability Fixes Summary

**SSE heartbeat via threading.Timer in load_dataset(), sync def inspect endpoint, and retryCount reset on successful events to prevent HF download stream disconnection**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-23T22:21:11Z
- **Completed:** 2026-02-23T22:25:00Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- Added threading.Timer heartbeat loop that fires every 15s during load_dataset() blocking call, posting heartbeat SSE events to prevent browser stream timeout (browsers close idle SSE streams after 45-120s)
- Converted inspect_dataset_endpoint from async def to def so FastAPI runs it in the anyio thread pool, eliminating event loop blocking during CPU-intensive annotation parsing
- Reset retryCount to 0 in progress, complete, and heartbeat event handlers — prevents accumulated blip count from a 3-minute-ago transient failure from exhausting the retry budget during an otherwise healthy download

## Task Commits

Each task was committed atomically:

1. **Task 1: Add SSE heartbeat during load_dataset and convert inspect to sync def** - `7342cbb` (fix)
2. **Task 2: Reset SSE retry counter on successful events in useDownloadProgress.ts** - `49768f5` (fix)

**Plan metadata:** (docs commit to follow)

## Files Created/Modified
- `sidecar/routers/hub_datasets.py` - Added threading.Timer heartbeat before load_dataset(), cancelled in finally block; heartbeat events pass through stream generator unchanged
- `sidecar/routers/datasets.py` - Changed inspect_dataset_endpoint from async def to def (FastAPI thread pool via anyio)
- `src/hooks/useDownloadProgress.ts` - Moved retryCount declaration before event listeners; added retryCount = 0 in progress/complete/heartbeat handlers; added heartbeat event listener that silently ignores keep-alive events

## Decisions Made
- threading.Timer used (not asyncio.call_later) because _run_dataset_download runs in a thread — asyncio primitives are not directly usable; asyncio.run_coroutine_threadsafe posts events back to the event loop queue
- retryCount reset added to all three successful event handlers (progress, complete, heartbeat) for defense in depth — any successful event reception resets the failure counter
- Dedicated `heartbeat` named event listener on frontend rather than a generic `message` listener — the backend emits named SSE events (event: heartbeat) which do not fire the generic `message` handler; a named listener is required

## Deviations from Plan

None - plan executed exactly as written.

The plan specified a `'message'` event listener for retryCount reset; however, since the backend sends named SSE events (`event: heartbeat`, `event: progress`, `event: complete`) rather than bare `data:` lines, named event listeners were used instead. This is the correct behavior for the existing architecture (decision 03-04: named event listeners for all SSE event types). The outcome matches the plan's intent: retryCount resets on every successful event.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- SSE stream reliability fixes complete — long HF downloads (minutes) will maintain connection via heartbeat keep-alive events
- inspect endpoint no longer blocks event loop — concurrent requests (SSE stream reads, other API calls) process normally during dataset inspection
- Phase 3 gap closure complete — all UAT-identified issues resolved
- Ready to begin Phase 4 (Inference Runner)

---
*Phase: 03-dataset-registry*
*Completed: 2026-02-23*

## Self-Check: PASSED

- FOUND: sidecar/routers/hub_datasets.py
- FOUND: sidecar/routers/datasets.py
- FOUND: src/hooks/useDownloadProgress.ts
- FOUND: .planning/phases/03-dataset-registry/03-09-SUMMARY.md
- FOUND commit: 7342cbb (fix: heartbeat + sync inspect)
- FOUND commit: 49768f5 (fix: retryCount reset + heartbeat handler)
