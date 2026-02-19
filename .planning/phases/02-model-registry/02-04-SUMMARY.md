---
phase: 02-model-registry
plan: 04
subsystem: ui
tags: [huggingface, hub, sse, download, search, react, fastapi, python]

# Dependency graph
requires:
  - phase: 02-model-registry
    plan: 01
    provides: "Model inspect + SQLite persistence via Tauri load_model command"
  - phase: 02-model-registry
    plan: 03
    provides: "ModelRegistryPanel toolbar UI pattern"
provides:
  - HuggingFace Hub search endpoint (GET /hub/search) with downloads sort
  - Background download endpoint (POST /hub/download) returning job_id
  - SSE download progress stream (GET /hub/download/{job_id}/stream)
  - useHubSearch hook with 300ms debounce
  - useDownloadProgress hook consuming SSE progress events
  - HubSearchModal component with search, file browser, paste URL/ID support
  - DownloadProgress inline progress bar component
  - Hub-sourced model records stored with source="huggingface" and hub_repo_id
affects: [02-05, phase-03, phase-04]

# Tech tracking
tech-stack:
  added: [huggingface_hub (HfApi, hf_hub_download), sse-starlette EventSourceResponse, threading.Thread, asyncio.Queue, uuid4]
  patterns: [background-thread-download, SSE-progress-stream, debounced-search-hook, modal-file-browser]

key-files:
  created:
    - sidecar/routers/hub.py
    - src/hooks/useHubSearch.ts
    - src/hooks/useDownloadProgress.ts
    - src/components/ModelRegistry/HubSearchModal.tsx
    - src/components/ModelRegistry/DownloadProgress.tsx
  modified:
    - sidecar/main.py
    - src/lib/models.ts
    - src/hooks/useModelRegistry.ts
    - src-tauri/src/models.rs
    - src/components/ModelRegistry/ModelRegistryPanel.tsx

key-decisions:
  - "hf_hub_download() runs in daemon thread via threading.Thread — synchronous requests under the hood would block event loop if called in async context (Research Pitfall 4)"
  - "tqdm_class lambda pattern wraps _ProgressReporter per-call to capture job_id/loop/queue closure (Research Pitfall 5)"
  - "HfApi.list_models() uses keyword args (not deprecated ModelFilter) — filter=[library] passed directly per Research State of the Art"
  - "ResultsPanel extracted as separate component to avoid TypeScript narrowing issue with selectedModel in ternary JSX branches"
  - "onSelect in HubSearchModal comparison uses isSelected=false in ResultsPanel (selectedModel already captured in parent) — simplifies narrowing"
  - "loadModel Rust command accepts Option<String> hub_repo_id — inserts source='huggingface' and hub_repo_id into SQLite when provided"
  - "Modal onDownloadComplete callback calls loadModelFile(path, repoId) for auto-registration — closes modal after 800ms complete display"

patterns-established:
  - "SSE download stream: background thread posts to asyncio.Queue, event_generator reads with asyncio.wait_for(timeout=300s)"
  - "Debounced hook: useRef timer cleared on each setQuery call, new setTimeout scheduled — clears results on empty query"
  - "Modal URL parsing: huggingface.co URL → extract first two path segments; regex /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+$/ for direct model ID"

requirements-completed: [MODL-04]

# Metrics
duration: 6min
completed: 2026-02-19
---

# Phase 2 Plan 4: HuggingFace Hub Integration Summary

**HF Hub search + SSE download streaming: FastAPI background-thread download with asyncio.Queue progress bridge, React HubSearchModal with debounced search and paste-URL support, auto-registers downloaded models with source="huggingface"**

## Performance

- **Duration:** 6 min
- **Started:** 2026-02-19T07:18:09Z
- **Completed:** 2026-02-19T07:24:00Z
- **Tasks:** 2
- **Files modified:** 10

## Accomplishments

- HuggingFace Hub sidecar router with search, download, and SSE progress stream endpoints
- React modal with debounced search, file browser, paste URL/model-ID support, and download progress UI
- Auto-registration of downloaded models: source="huggingface" + hub_repo_id persisted in SQLite
- HuggingFace button added to ModelRegistryPanel toolbar
- TypeScript compiles clean, Vite build succeeds

## Task Commits

1. **Task 1: HuggingFace Hub sidecar endpoints** - `89d0208` (feat)
2. **Task 2: Hub search modal and download UI** - `4104340` (feat)

## Files Created/Modified

- `sidecar/routers/hub.py` - Hub search, download, and SSE progress stream router
- `sidecar/main.py` - Registered hub_router after models router
- `src/hooks/useHubSearch.ts` - Debounced 300ms search state with HubModel type
- `src/hooks/useDownloadProgress.ts` - SSE EventSource hook for download progress
- `src/components/ModelRegistry/HubSearchModal.tsx` - Modal with search results, file browser, paste URL support
- `src/components/ModelRegistry/DownloadProgress.tsx` - Inline progress bar with percentage and byte counts
- `src/components/ModelRegistry/ModelRegistryPanel.tsx` - Added HuggingFace toolbar button and HubSearchModal wiring
- `src/lib/models.ts` - loadModel() accepts optional hubRepoId parameter
- `src/hooks/useModelRegistry.ts` - loadModelFile() accepts optional hubRepoId parameter
- `src-tauri/src/models.rs` - load_model command accepts Option<String> hub_repo_id, sets source and hub_repo_id in DB

## Decisions Made

- **Thread not async for downloads:** `hf_hub_download()` uses synchronous `requests` internally — calling in async context blocks the event loop. Daemon thread with asyncio.Queue progress bridge is the correct pattern.
- **tqdm_class lambda closure:** The `tqdm_class` parameter must be a callable returning a tqdm instance. Lambda captures `job_id`, `loop`, `queue` per download job.
- **HfApi keyword args only:** Avoided deprecated `ModelFilter` class; using `filter=`, `sort=`, `direction=` kwargs directly.
- **TypeScript narrowing fix:** Extracted `ResultsPanel` as a separate component to break TS's narrowing of `selectedModel` to `never` inside the else branch of a JSX ternary.
- **Rust hub_repo_id:** `Option<String>` stored in SQLite with source field set to "huggingface" when present, "local" otherwise.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] TypeScript narrowing `selectedModel` to `never` in JSX ternary else branch**
- **Found during:** Task 2 verification (npx tsc --noEmit)
- **Issue:** `selectedModel?.id` in the else branch of `{selectedModel ? <browser> : <list>}` failed with TS2339 — TypeScript narrowed `selectedModel` to `null` in the else branch, making `.id` inaccessible via optional chain
- **Fix:** Extracted `ResultsPanel` sub-component that receives `selectedModel: HubModel | null` as a prop — TS infers from prop type not from narrowing context
- **Files modified:** `src/components/ModelRegistry/HubSearchModal.tsx`
- **Verification:** `npx tsc --noEmit` passes clean
- **Committed in:** 4104340 (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 — TypeScript type narrowing bug)
**Impact on plan:** Minor structural change (sub-component extraction). No scope creep.

## Issues Encountered

None beyond the TypeScript narrowing fix documented above.

## User Setup Required

None — HuggingFace Hub downloads use the default HF cache directory (`~/.cache/huggingface/hub/`). No API key required for public models.

## Next Phase Readiness

- Hub integration fully wired: search → file browser → download → auto-register
- Hub-sourced models show source="huggingface" with hub_repo_id in ModelDetail
- Plan 02-05 (UAT/validation) can now test full end-to-end Hub flow

---
*Phase: 02-model-registry*
*Completed: 2026-02-19*
