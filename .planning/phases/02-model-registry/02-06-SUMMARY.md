---
phase: 02-model-registry
plan: 06
subsystem: database, ui
tags: [rust, sqlx, sqlite, react, tauri, typescript, react-strictmode]

# Dependency graph
requires:
  - phase: 02-model-registry
    provides: Model registry with tags, drag-drop file loading, and UAT test suite

provides:
  - Dynamic SQL bind parameter indexing in update_model (fixes tag persistence)
  - Frontend error handling with state rollback on tag add/remove failure
  - Cancelled flag pattern preventing duplicate drag-drop listeners under StrictMode
  - Wired file-size loading spinner for HubSearchModal FileBrowser

affects:
  - 03-dataset-manager
  - future-phases-using-drag-drop

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Dynamic SQL bind indexing: increment bind_idx counter per optional field so SQL ?N positions always match sequential .bind() order"
    - "Cancelled flag pattern: synchronous bool declared at effect scope captured by cleanup closure, checked post-await so async listener cleanup survives StrictMode double-invoke"
    - "Optimistic UI with state rollback: store previous state snapshot before mutating, restore in catch block on backend failure"

key-files:
  created: []
  modified:
    - src-tauri/src/models.rs
    - src/components/ModelRegistry/ModelDetail.tsx
    - src/hooks/useModelRegistry.ts
    - src/hooks/useModelDrop.ts
    - src/components/ModelRegistry/HubSearchModal.tsx
    - src/hooks/useHubSearch.ts

key-decisions:
  - "Dynamic bind_idx over hardcoded ?2/?3 in update_model: SQL positional parameters must match sequential .bind() calls; when display_name is None tags would bind to position 2 but SQL expected ?3 — silently updating nothing"
  - "Cancelled flag over unlisten? optional chaining in useEffect: cleanup may run before await resolves in StrictMode; optional chaining on undefined is a no-op so first listener leaks; bool flag is synchronously available to cleanup immediately"
  - "Re-throw after state rollback in updateModelEntry: caller (ModelDetail.tsx) needs to know about failure to revert its own local tag state; swallowing the error would leave UI inconsistent"

patterns-established:
  - "Optimistic state rollback: capture previous = state before update, restore in catch, re-throw for callers"
  - "Async Tauri listener cleanup: let cancelled = false at effect scope, set cancelled = true in cleanup, check post-await and call unlistenFn() if already cancelled"

requirements-completed: [MODL-03, MODL-01]

# Metrics
duration: 3min
completed: 2026-02-19
---

# Phase 02 Plan 06: Tag Persistence and Drag-Drop Deduplication Summary

**Fixed SQLite bind parameter mismatch silently dropping tag updates and React StrictMode async race causing double drag-drop listener registration**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-19T03:53:54Z
- **Completed:** 2026-02-19T03:57:09Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- Fixed `update_model` SQL bind mismatch: `tags = ?3` was hardcoded but when `display_name` is None, tags binds at position 2 — fix uses dynamic `bind_idx` counter so parameter positions always match
- Added try/catch + state rollback in `updateModelEntry` and `ModelDetail.tsx` tag handlers so optimistic UI reverts correctly on backend failure
- Fixed `useModelDrop.ts` double-listener bug: replaced `unlisten?()` optional chaining (no-op before await resolves) with synchronous `cancelled` flag pattern that cleanup can always set immediately

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix SQL bind parameter mismatch and add frontend error handling for tags** - `8e32a67` (fix)
2. **Task 2: Fix drag-drop duplicate listener from React StrictMode async race** - `6a36805` (fix)

**Plan metadata:** (docs commit follows)

## Files Created/Modified

- `src-tauri/src/models.rs` - Dynamic `bind_idx` counter in `update_model` SET clause construction
- `src/hooks/useModelRegistry.ts` - `updateModelEntry` try/catch with `previous` state rollback and re-throw
- `src/components/ModelRegistry/ModelDetail.tsx` - `addTag`/`removeTag` try/catch with `previousTags` rollback
- `src/hooks/useModelDrop.ts` - `cancelled` boolean flag pattern replacing `unlisten?()` optional chaining
- `src/components/ModelRegistry/HubSearchModal.tsx` - Wire `handleSelectModel` and `fileSizesLoading` prop (Rule 2 deviation)
- `src/hooks/useHubSearch.ts` - `fetchModelFiles` exported standalone function (pre-existing WIP)

## Decisions Made

- Dynamic `bind_idx` counter over hardcoded `?2`/`?3` in `update_model`: SQL positional parameters must match the order of sequential `.bind()` calls; with `display_name = None` the tags value was binding to position 2 but the SQL expected `?3`, silently updating nothing
- Cancelled flag over `unlisten?.()` optional chaining: cleanup closure may fire before the async IIFE finishes `await webview.onDragDropEvent()`; optional chaining on `undefined` is a no-op so the first listener leaks; a synchronous boolean is available to the cleanup immediately
- Re-throw after rollback in `updateModelEntry`: `ModelDetail.tsx` tag handlers need to know the backend call failed so they can revert their own local `tags` state; swallowing the error here would leave UI inconsistent

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Wire file-size loading UI in HubSearchModal — pre-existing WIP incomplete wiring broke tsc**
- **Found during:** Task 2 (TypeScript verification step)
- **Issue:** Uncommitted WIP changes on the working tree had added `fileSizesLoading` state and `handleSelectModel` callback to `HubSearchModal.tsx` but hadn't wired them: `fileSizesLoading` was set but never read, `handleSelectModel` was defined but `ResultsPanel` still received `setSelectedModel` directly. TypeScript `noUnusedLocals` flagged both as errors, blocking `tsc --noEmit` verification.
- **Fix:** Added `fileSizesLoading?: boolean` prop to `ResultsPanelProps`, threaded `fileSizesLoading` through `ResultsPanel` to `FileBrowser loading` prop, changed `ResultsPanel` call-site `onSelectModel={setSelectedModel}` to `onSelectModel={handleSelectModel}` so file-size fetching fires on model selection
- **Files modified:** `src/components/ModelRegistry/HubSearchModal.tsx`
- **Verification:** `npx tsc --noEmit` passes with no errors
- **Committed in:** `6a36805` (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 2 - missing critical wiring blocked TSC verification)
**Impact on plan:** The deviation completes the HubSearch file-size loading feature that was partially implemented in prior UAT debugging work. No scope creep — the code was already written, just unwired.

## Issues Encountered

- Pre-existing uncommitted WIP in `HubSearchModal.tsx` and `useHubSearch.ts` caused `tsc --noEmit` to fail during Task 2 verification. The WIP added `fileSizesLoading` state and `fetchModelFiles` import but had not wired `fileSizesLoading` to `FileBrowser` or connected `handleSelectModel` to the `ResultsPanel` call-site. Fixed by completing the wiring (Rule 2).

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Tags now persist correctly across model switches (SQL bind bug resolved)
- Drag-drop adds models exactly once even under React StrictMode double-invoke
- HubSearch file-size loading spinner now fires on model selection
- Phase 03 Dataset Manager can proceed — no blockers from Phase 02

---
*Phase: 02-model-registry*
*Completed: 2026-02-19*

## Self-Check: PASSED

- FOUND: src-tauri/src/models.rs
- FOUND: src/components/ModelRegistry/ModelDetail.tsx
- FOUND: src/hooks/useModelRegistry.ts
- FOUND: src/hooks/useModelDrop.ts
- FOUND: .planning/phases/02-model-registry/02-06-SUMMARY.md
- FOUND: commit 8e32a67 (Task 1)
- FOUND: commit 6a36805 (Task 2)
- FOUND: bind_idx in models.rs
- FOUND: catch in ModelDetail.tsx
- FOUND: catch in useModelRegistry.ts
- FOUND: cancelled in useModelDrop.ts
