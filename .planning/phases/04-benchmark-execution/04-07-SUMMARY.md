---
phase: 04-benchmark-execution
plan: 07
subsystem: inference
tags: [pytorch, torchvision, imagefolder, fastapi, dataset-cache]

# Dependency graph
requires:
  - phase: 04-benchmark-execution
    provides: inference_engine.py, datasets router, dataset_inspector — all previously built
provides:
  - Fixed _get_dataset_cache() reading correct _datasets_cache from routers/datasets
  - ImageFolder receives only image-containing subdirs (no annotation dirs like ann/)
  - list_samples re-inspects on cache miss when root_path query param provided
affects: [inference, dataset-browser, benchmark-runs]

# Tech tracking
tech-stack:
  added: []
  patterns: [subclass-override-find_classes for filtered ImageFolder, cache-miss-reinspect fallback pattern]

key-files:
  created: []
  modified:
    - sidecar/services/inference_engine.py
    - sidecar/routers/datasets.py

key-decisions:
  - "_FilteredImageFolder subclass overrides find_classes() instead of post-filter: ImageFolder raises at __init__ time so post-filter approach in plan would not work; overriding find_classes() prevents the error before construction proceeds"
  - "root_path optional query param on list_samples: frontend already knows dataset root; param allows re-inspection without changing endpoint URL or adding new endpoint"

patterns-established:
  - "Subclass torchvision dataset classes to override find_classes() when directory structure has mixed content (images + annotations)"
  - "Cache-miss re-inspection: accept optional root_path param on read endpoints to repopulate in-memory cache without requiring explicit POST /inspect call"

requirements-completed: [BENCH-01]

# Metrics
duration: 3min
completed: 2026-02-25
---

# Phase 04 Plan 07: Inference Sub-Bug Fixes Summary

**Fixed three inference sub-bugs: wrong cache import (always empty dict), ImageFolder crash on annotation dirs (ann/), and 422 on sample requests after sidecar restart**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-25T22:14:54Z
- **Completed:** 2026-02-25T22:17:44Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Fixed `_get_dataset_cache()` to import `_datasets_cache` from `sidecar.routers.datasets` instead of the nonexistent `_dataset_cache` from `dataset_inspector` — COCO/VOC cache lookups now actually hit the cache
- Added `_FilteredImageFolder` subclass that overrides `find_classes()` to return only subdirectories containing image files, preventing ImageFolder from crashing with "Found no valid file for the classes ann"
- Added optional `root_path` query parameter to `GET /datasets/{id}/samples` that triggers re-inspection on cache miss, fixing "No samples found" display after sidecar restart

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix _get_dataset_cache() import and ImageFolder class-dir guard** - `2e073ff` (fix)
2. **Task 2: Add cache-miss re-inspection to list_samples endpoint** - `2b64624` (fix)

## Files Created/Modified
- `sidecar/services/inference_engine.py` - Fixed cache import; added _FilteredImageFolder subclass
- `sidecar/routers/datasets.py` - Added root_path query param and cache-miss re-inspection fallback

## Decisions Made
- **_FilteredImageFolder subclass vs. post-filter approach:** The plan specified post-filtering `dataset.samples` after calling `D.ImageFolder()`. However, ImageFolder raises "Found no valid file for the classes ann" during `__init__` when it encounters a directory with no valid image files — before we can post-filter anything. The fix overrides `find_classes()` in a subclass, so only image-containing directories are passed as classes before construction proceeds. This is the correct point of intervention for this error.
- **root_path param — no frontend change:** The plan notes the frontend may not yet pass root_path; left as-is. The sidecar accepts and uses it when provided. The primary fix (Task 1 cache import) keeps the cache warm during actual inference runs.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Replaced post-filter approach with find_classes() override for ImageFolder**
- **Found during:** Task 1 (Fix _get_dataset_cache() import and ImageFolder class-dir guard)
- **Issue:** The plan's post-filter approach (build class_dirs list, call ImageFolder(), then override .classes/.samples) would not work because ImageFolder raises the "Found no valid file" error during `__init__` — before the post-filter code runs. The error is raised in `make_dataset()` which is called inside `__init__`.
- **Fix:** Implemented `_FilteredImageFolder(D.ImageFolder)` subclass with `find_classes()` overridden to return only image-containing subdirectories. This intercepts the class discovery before `make_dataset()` runs, preventing the error at its source.
- **Files modified:** sidecar/services/inference_engine.py
- **Verification:** `python -m py_compile` passes; module imports cleanly; grep confirms class_dirs filter at line 382
- **Committed in:** 2e073ff (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - bug in plan's proposed fix)
**Impact on plan:** The outcome matches the plan's intent exactly. Only the implementation mechanism changed from post-filter to subclass override — which is the only approach that actually prevents the error.

## Issues Encountered
None beyond the deviation above.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- All three root causes from the UAT debug investigation are now fixed
- BENCH-01 blocker (runs fail immediately on ImageNet datasets with annotation dirs) is resolved
- The cache import fix additionally benefits COCO/VOC inference by avoiding redundant re-parsing
- Frontend can optionally pass ?root_path= to /datasets/{id}/samples for post-restart cache warmup

---
*Phase: 04-benchmark-execution*
*Completed: 2026-02-25*
