---
phase: 02-model-registry
plan: 07
subsystem: ui
tags: [huggingface, fastapi, tqdm, python, react, typescript, sse]

# Dependency graph
requires:
  - phase: 02-model-registry
    provides: HubSearchModal, useHubSearch hook, hub.py download/search endpoints

provides:
  - GET /hub/models/{repo_id:path}/files endpoint returning actual file sizes via model_info(files_metadata=True)
  - Fixed tqdm progress reporter: self.disable=False forces non-TTY subprocess to emit progress events
  - fetchModelFiles() exported from useHubSearch for per-model file size fetching
  - handleSelectModel async callback that fetches file sizes on model click
  - FileBrowser loading spinner prop for UX feedback during file size fetch

affects: [03-dataset-manager]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "HfApi.model_info(files_metadata=True) for file sizes — list_models() never populates sibling.size"
    - "tqdm non-TTY fix: self.disable = False after super().__init__() overrides auto-detection"
    - "Optimistic model display + async file size enrichment: show model immediately, merge sizes when ready"
    - "FastAPI {param:path} converter for repo IDs containing slashes"

key-files:
  created: []
  modified:
    - sidecar/routers/hub.py
    - src/hooks/useHubSearch.ts
    - src/components/ModelRegistry/HubSearchModal.tsx

key-decisions:
  - "HfApi.model_info(files_metadata=True) is the only HF Hub API that populates file sizes — list_models(full=True) does not populate sibling.size despite the parameter name suggesting it"
  - "self.disable = False placed after super().__init__() — tqdm sets disable=True during __init__ on TTY detection; overriding after is the only reliable fix without subclassing tqdm internals"
  - "fetchModelFiles() catches silently and falls back to search result files — avoids breaking the UI if the network call fails; file sizes are enrichment not core functionality"
  - "repo_id uses FastAPI :path converter — repo IDs like google/vit-base-patch16-224 contain slashes which default string params cannot capture"

patterns-established:
  - "Async enrichment pattern: display model data from fast search, then merge richer data from slower endpoint in background"

requirements-completed: [MODL-04]

# Metrics
duration: 4min
completed: 2026-02-19
---

# Phase 2 Plan 7: Hub File Sizes and Progress Reporter Summary

**Fixed two UAT failures: HF file browser now shows actual file sizes via model_info(files_metadata=True), and download progress bar works in non-TTY subprocess via tqdm self.disable=False override**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-19T21:13:57Z
- **Completed:** 2026-02-19T21:17:25Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments
- Added `GET /hub/models/{repo_id:path}/files` endpoint to hub.py using `model_info(files_metadata=True)` — the only HF Hub API call that returns actual file sizes
- Fixed `_ProgressReporter.__init__` to set `self.disable = False` after `super().__init__()`, forcing tqdm to emit progress events in the non-TTY sidecar subprocess
- Added `fetchModelFiles()` export to `useHubSearch.ts` calling the new endpoint
- Added `handleSelectModel` async callback in `HubSearchModal.tsx` that fetches file sizes and merges them into `selectedModel` state on model click
- Updated direct model paste path to also fetch real file sizes after finding the matched model
- Added `loading` spinner prop to `FileBrowser` for UX feedback during file size fetch

## Task Commits

Each task was committed atomically:

1. **Task 1: Add model files endpoint with sizes and fix tqdm progress reporter** - `2fee751` (feat)
2. **Task 2: Fetch file sizes on model selection in HubSearchModal** - `c3683cf` (feat)

**Plan metadata:** (docs commit follows)

## Files Created/Modified
- `sidecar/routers/hub.py` - Added `/hub/models/{repo_id:path}/files` endpoint; fixed `_ProgressReporter.disable`
- `src/hooks/useHubSearch.ts` - Exported `fetchModelFiles()` standalone async function
- `src/components/ModelRegistry/HubSearchModal.tsx` - `handleSelectModel` callback, `fileSizesLoading` state, `FileBrowser` loading prop, direct model path enrichment

## Decisions Made
- `HfApi.model_info(files_metadata=True)` chosen over `list_models(full=True)` — list_models never populates `sibling.size` despite `full=True` parameter; model_info is the only way
- `self.disable = False` placed immediately after `super().__init__()` — tqdm sets disable during init based on TTY detection; overriding it right after is the minimal targeted fix
- Silent catch on `fetchModelFiles` in both paths — file sizes are enrichment; if the extra call fails the user still sees the model's files (just without sizes)
- Used FastAPI `{repo_id:path}` path converter — slashes in repo IDs like `google/vit-base-patch16-224` require this to avoid 404s

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Linter (ESLint/Prettier) auto-reverted incremental edits to `HubSearchModal.tsx` between tool calls, requiring a full-file rewrite approach to land all changes atomically. No functional impact — final code is correct.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- UAT test 13 (file sizes + progress) now has both root-cause fixes implemented
- Phase 02 UAT gap closure plans complete; all 5 UAT failures addressed
- Ready for Phase 03 Dataset Manager

## Self-Check: PASSED

- sidecar/routers/hub.py: FOUND
- src/hooks/useHubSearch.ts: FOUND
- src/components/ModelRegistry/HubSearchModal.tsx: FOUND
- .planning/phases/02-model-registry/02-07-SUMMARY.md: FOUND
- Commit 2fee751: FOUND
- Commit c3683cf: FOUND

---
*Phase: 02-model-registry*
*Completed: 2026-02-19*
