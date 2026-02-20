---
phase: 03-dataset-registry
plan: 04
subsystem: ui
tags: [huggingface, datasets, sse, fastapi, react, typescript]

# Dependency graph
requires:
  - phase: 03-02
    provides: DatasetRegistryPanel, useDatasetRegistry, onLoadDatasetFolder wiring
  - phase: 02-04
    provides: HuggingFace model hub pattern (hub.py, HubSearchModal, useDownloadProgress, SSE progress)
provides:
  - HuggingFace Datasets Hub search via /hub/datasets/search (HfApi.list_datasets)
  - Dataset info inspection via /hub/datasets/{repo_id}/info (load_dataset_builder — no download)
  - Background dataset download via POST /hub/datasets/download (daemon threading.Thread)
  - SSE download progress stream via /hub/datasets/download/{job_id}/stream
  - useHubDatasetSearch hook with 300ms debounce and fetchDatasetInfo
  - HubDatasetSearchModal with search/select/inspect/download/register flow
  - useDownloadProgress extended with configurable streamUrlBuilder and completePathKey
affects: [04-inference-runner, 05-annotation-overlay, 06-metrics-dashboard]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - HuggingFace datasets download via load_dataset() in daemon thread (mirrors hub.py hf_hub_download pattern)
    - SSE dataset progress stream with progress/processing/complete/error events
    - Dataset format detection from features dict (coco/imagenet/huggingface)
    - useDownloadProgress options object for reuse across model and dataset download flows

key-files:
  created:
    - sidecar/routers/hub_datasets.py
    - src/hooks/useHubDatasetSearch.ts
    - src/components/DatasetRegistry/HubDatasetSearchModal.tsx
  modified:
    - sidecar/main.py
    - src/hooks/useDownloadProgress.ts
    - src/components/DatasetRegistry/DatasetRegistryPanel.tsx

key-decisions:
  - "useDownloadProgress extended with streamUrlBuilder/completePathKey options to support both /hub/download/{id}/stream (models) and /hub/datasets/download/{id}/stream (datasets) — backward-compatible, no duplication"
  - "Dataset download uses load_dataset() in daemon thread (not async) — synchronous requests internally would block event loop (mirrors Research Pitfall 4 decision from 02-04)"
  - "Format detection uses features dict key inspection: image+objects/bbox=coco, image+label=imagenet, else huggingface — implemented in both sidecar _detect_format() and modal badge display"
  - "HfApi.list_datasets() uses keyword args (no deprecated DatasetFilter class) — consistent with 02-04 decision for list_models()"
  - "load_dataset_builder() used for info without downloading — some datasets fall back to get_dataset_split_names() when builder fails"
  - "useDownloadProgress adds 'processing' status for the post-download processing phase in dataset downloads — purple progress bar distinguishes from blue downloading state"

patterns-established:
  - "Hub download pattern: POST /hub/{type}/download -> job_id -> GET /hub/{type}/download/{job_id}/stream (SSE) -> complete with root_path"
  - "useDownloadProgress reuse via options: streamUrlBuilder + completePathKey allow same hook for model and dataset downloads"

requirements-completed: [DATA-04]

# Metrics
duration: 5min
completed: 2026-02-20
---

# Phase 3 Plan 4: HuggingFace Datasets Hub Integration Summary

**HuggingFace Datasets search, info inspection, and background download with SSE progress, auto-registered in dataset registry using root_path from load_dataset() cache**

## Performance

- **Duration:** 5 min
- **Started:** 2026-02-20T00:07:45Z
- **Completed:** 2026-02-20T00:12:45Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- Sidecar hub_datasets router with 4 endpoints: search, info (no-download inspection), download (daemon thread), SSE progress stream
- useHubDatasetSearch hook with 300ms debounce, HubDataset/DatasetInfo types, and fetchDatasetInfo function
- HubDatasetSearchModal with full search → select → inspect splits → download → auto-register flow
- DatasetRegistryPanel updated with orange HuggingFace button opening the search modal
- useDownloadProgress extended with configurable options for reuse across model and dataset download flows

## Task Commits

Each task was committed atomically:

1. **Task 1: HuggingFace Datasets sidecar endpoints** - `f93c710` (feat)
2. **Task 2: HubDatasetSearchModal frontend component and registry wiring** - `57c6a84` (feat)

**Plan metadata:** (pending docs commit)

## Files Created/Modified

- `sidecar/routers/hub_datasets.py` - 4 FastAPI endpoints: GET /search, GET /{repo_id}/info, POST /download, GET /download/{job_id}/stream; format detection; daemon thread download
- `sidecar/main.py` - Imports and registers hub_datasets_router
- `src/hooks/useHubDatasetSearch.ts` - HubDataset/DatasetInfo types; 300ms debounced search hook; fetchDatasetInfo function
- `src/hooks/useDownloadProgress.ts` - Extended with streamUrlBuilder/completePathKey options; 'processing' status added; backward-compatible
- `src/components/DatasetRegistry/HubDatasetSearchModal.tsx` - Search results, dataset info panel, split selector, format badge, SSE progress, auto-close on complete
- `src/components/DatasetRegistry/DatasetRegistryPanel.tsx` - HuggingFace button (orange), HubDatasetSearchModal state/wiring, onDownloadComplete calling onLoadDatasetFolder

## Decisions Made

- Extended `useDownloadProgress` with options object rather than creating a duplicate hook — preserves DRY principle while supporting different SSE URLs and payload shapes (models use `path`, datasets use `root_path`)
- Added `'processing'` status to `DownloadStatus` type to distinguish the post-download data processing phase (shown with purple progress bar) from the blue downloading phase
- Dataset format detection logic (`_detect_format`) placed in sidecar Python (single source of truth) and referenced in modal for badge display
- `load_dataset_builder()` used for info endpoint — avoids downloading the actual data while still providing split counts and features
- Fallback chain in info endpoint: `load_dataset_builder()` → `get_dataset_split_names()` → default `[{name: 'train'}]` for datasets that require authentication or trust_remote_code

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Extended useDownloadProgress to support configurable SSE URL**
- **Found during:** Task 2 (HubDatasetSearchModal implementation)
- **Issue:** Plan said "reuse useDownloadProgress" but the hook hardcoded `/hub/download/{jobId}/stream` — dataset SSE uses `/hub/datasets/download/{jobId}/stream`. The complete event also has `root_path` key instead of `path`.
- **Fix:** Added `UseDownloadProgressOptions` interface with `streamUrlBuilder` and `completePathKey` fields. Default values preserve existing model download behavior (backward-compatible).
- **Files modified:** `src/hooks/useDownloadProgress.ts`
- **Verification:** TypeScript compiles, HubSearchModal (model) continues to work with no args; HubDatasetSearchModal uses the options to hit dataset SSE endpoint
- **Committed in:** `57c6a84` (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 2 — missing critical for correct SSE URL routing)
**Impact on plan:** Required for correct operation. The hook extension is backward-compatible and cleaner than duplicating the hook.

## Issues Encountered

None — sidecar Python import verified with venv, TypeScript compiles clean, Vite build succeeds.

## User Setup Required

None - no external service configuration required. HuggingFace Hub is accessed without authentication for public datasets.

## Next Phase Readiness

- Phase 3 dataset registry is now complete: local folder load, drag-drop, HuggingFace Hub download, format detection, auto-registration
- Phase 4 (Inference Runner) can now receive datasets from the registry via `useDatasetRegistry` and the `Dataset` type
- The `detected_format` field from both local detection (03-01) and hub download (03-04) provides format context for inference configuration

## Self-Check: PASSED

All created files verified on disk:
- sidecar/routers/hub_datasets.py: FOUND
- sidecar/main.py: FOUND (updated)
- src/hooks/useHubDatasetSearch.ts: FOUND
- src/hooks/useDownloadProgress.ts: FOUND (updated)
- src/components/DatasetRegistry/HubDatasetSearchModal.tsx: FOUND
- src/components/DatasetRegistry/DatasetRegistryPanel.tsx: FOUND (updated)

All commits verified:
- f93c710: FOUND (Task 1 — sidecar hub_datasets router)
- 57c6a84: FOUND (Task 2 — frontend modal and registry wiring)

---
*Phase: 03-dataset-registry*
*Completed: 2026-02-20*
