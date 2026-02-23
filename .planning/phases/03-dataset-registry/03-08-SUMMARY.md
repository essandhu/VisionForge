---
phase: 03-dataset-registry
plan: 08
subsystem: ui
tags: [react, typescript, sqlite, rust, tauri, huggingface, dataset-registry]

# Dependency graph
requires:
  - phase: 03-dataset-registry
    provides: HF download pipeline (plans 04-07) that this fixes race conditions in

provides:
  - selectDataset fires setSelectedDatasetId before awaiting sidecar (optimistic UI)
  - handleHubModalClose stable memoized callback prevents onClose identity changes
  - HubDatasetSearchModal setTimeout callback is synchronous (no async split)
  - datasets.rs INSERT OR REPLACE prevents duplicate rows on same root_path
  - UNIQUE INDEX on root_path in migration as defense-in-depth

affects:
  - 04-inference-runner (dataset selection must work reliably before running inference)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Optimistic UI update: call setState before firing async sidecar request
    - Fire-and-forget with .catch(): sidecarPost().catch(() => {}) for non-critical background calls
    - Memoize callbacks passed as props: useCallback + stable ref prevents prop identity change re-renders
    - Synchronous setTimeout: remove async from timer callback to keep React batching intact
    - Upsert over insert: INSERT OR REPLACE prevents duplicate DB rows from race conditions

key-files:
  created: []
  modified:
    - src/hooks/useDatasetRegistry.ts
    - src/components/DatasetRegistry/DatasetRegistryPanel.tsx
    - src/components/DatasetRegistry/HubDatasetSearchModal.tsx
    - src-tauri/src/datasets.rs
    - src-tauri/migrations/20260219000000_datasets.sql

key-decisions:
  - "Optimistic selectDataset: setSelectedDatasetId called first, sidecar fire-and-forget — UI responsiveness over cache warmth"
  - "Promise.resolve(onDownloadComplete(...)).then(() => onClose()): wraps void|Promise return to allow sequential non-async chaining"
  - "INSERT OR REPLACE uses sidecar UUID as PK — same dataset_id from sidecar will replace its own prior row, not a random new ID collision"

patterns-established:
  - "Optimistic state update: always set UI state first, background work second"
  - "Stable prop references: memoize all callbacks passed to child modal components"

requirements-completed:
  - DATA-04

# Metrics
duration: 3min
completed: 2026-02-23
---

# Phase 03 Plan 08: HF Dataset Duplicate + Selection Bug Fix Summary

**Three interacting race conditions fixed: optimistic selectDataset, memoized onClose, synchronous setTimeout callback, and SQL upsert prevent HF dataset from appearing twice and clicking dataset cards from having no effect**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-23T22:21:03Z
- **Completed:** 2026-02-23T22:23:09Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Fixed dataset selection being non-responsive (UI waited for multi-second sidecar round-trip before updating)
- Fixed HF dataset appearing twice in the list after download completes (three-way race: prop identity + async split + INSERT duplicate)
- Added database-level defense: UNIQUE INDEX on root_path and INSERT OR REPLACE upsert

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix selectDataset to update UI state optimistically** - `7f6df5a` (fix)
2. **Task 2: Fix duplicate dataset on download — frontend race + Rust upsert** - `1f016b1` (fix)

**Plan metadata:** `(pending docs commit)` (docs: complete plan)

## Files Created/Modified
- `src/hooks/useDatasetRegistry.ts` - selectDataset now calls setSelectedDatasetId first, sidecarPost fires without await
- `src/components/DatasetRegistry/DatasetRegistryPanel.tsx` - onClose memoized as handleHubModalClose with useCallback
- `src/components/DatasetRegistry/HubDatasetSearchModal.tsx` - setTimeout callback no longer async; uses Promise.resolve chain
- `src-tauri/src/datasets.rs` - INSERT OR REPLACE prevents duplicate rows on same root_path
- `src-tauri/migrations/20260219000000_datasets.sql` - UNIQUE INDEX on root_path added

## Decisions Made
- `Promise.resolve(onDownloadComplete(...)).then(...)` instead of `.then()` directly: the prop type is `void` (TypeScript doesn't guarantee Promise return), so wrapping in `Promise.resolve()` handles both `void` and `Promise<void>` callers. This is cleaner than changing the interface type.
- INSERT OR REPLACE chosen over ON CONFLICT DO UPDATE: simpler syntax, and we want the full row replaced (new sidecar UUID if different) rather than partial update.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Promise.resolve wrap for void-typed onDownloadComplete prop**
- **Found during:** Task 2 (Fix B — setTimeout callback)
- **Issue:** Plan showed `onDownloadComplete(rootPath, repo).then(() => onClose())` but TypeScript rejected it because the prop is typed as `=> void`. Calling `.then()` on void is a compile error.
- **Fix:** Wrapped in `Promise.resolve(onDownloadComplete(rootPath, repo)).then(() => onClose())` — handles both void and Promise<void> returns, compiles clean.
- **Files modified:** `src/components/DatasetRegistry/HubDatasetSearchModal.tsx`
- **Verification:** `npx tsc --noEmit` passes with no errors
- **Committed in:** `1f016b1` (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - type error bug in plan's prescribed code)
**Impact on plan:** Minimal — same behavioral outcome, just correct TypeScript syntax. No scope creep.

## Issues Encountered
- TypeScript rejected the plan's prescribed `.then()` chain because the prop interface typed `onDownloadComplete` as returning `void`. Resolved by wrapping in `Promise.resolve()` which is idiomatic for handling mixed void/Promise return types.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Dataset selection and HF download are now reliable — clicking dataset cards immediately updates UI
- No duplicate datasets after HF download
- Phase 3 UAT gaps (plans 08-09) are gap closures; Phase 4 (inference runner) can proceed
- TypeScript and Rust compile clean

---
*Phase: 03-dataset-registry*
*Completed: 2026-02-23*
