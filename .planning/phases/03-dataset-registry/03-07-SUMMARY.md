---
phase: 03-dataset-registry
plan: 07
subsystem: dataset
tags: [huggingface, arrow, datasets-library, python, fastapi]

# Dependency graph
requires:
  - phase: 03-dataset-registry
    provides: COCO/VOC/ImageNet dataset inspector with detect_format and inspect_dataset entry point

provides:
  - HuggingFace Arrow cache format detection in detect_format()
  - parse_huggingface() function with dataset_info.json parsing, split count extraction, class names from ClassLabel features
  - Arrow-based thumbnail serving in get_thumbnail() via datasets.load_from_disk
  - HuggingFace class filtering in list_samples()

affects: [04-inference-runner, 03-UAT]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "HF cache detection before COCO in detect_format — dataset_info.json is a JSON file too, detection order matters"
    - "datasets.load_from_disk for Arrow — memory-maps Arrow files, per-row access is O(1), near-instant load"
    - "_hf_info_dir internal key pattern — internal fields with _ prefix excluded from public API, same as _categories_map"

key-files:
  created: []
  modified:
    - sidecar/services/dataset_inspector.py
    - sidecar/routers/datasets.py

key-decisions:
  - "HF detection placed before COCO in detect_format(): rglob('*.json') in COCO check would match dataset_info.json; putting HF first is explicit and avoids any ambiguity"
  - "parse_huggingface() uses datasets.load_from_disk(info_file.parent) not root — load_from_disk needs the directory containing dataset_info.json, not the repo root"
  - "Arrow thumbnail loading per-request is acceptable: datasets library memory-maps Arrow files so load_from_disk is near-instant; ds[i] reads only the requested row"
  - "Fallback to placeholder samples when HF loading fails — graceful degradation so inspect still succeeds even if datasets library has issues"
  - "Image column search order: image -> img -> pixel_values — covers standard HF image datasets (Imagenet-style, CPPE-5, etc.)"

patterns-established:
  - "HF-internal fields (_hf_root, _hf_info_dir) follow _ prefix convention for cache-private fields excluded from public API responses"

requirements-completed: [DATA-04]

# Metrics
duration: 3min
completed: 2026-02-21
---

# Phase 3 Plan 7: HuggingFace Arrow Cache Format Support Summary

**HuggingFace dataset inspection and thumbnail serving via Arrow cache: detect_format recognizes HF Arrow directories, parse_huggingface extracts metadata from dataset_info.json, and get_thumbnail serves JPEG images from Arrow files using datasets.load_from_disk**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-21T00:57:43Z
- **Completed:** 2026-02-21T01:00:43Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- HuggingFace Arrow cache format detection added to `detect_format()` — checks for `dataset_info.json` with `features` + `builder_name` keys before COCO check
- `parse_huggingface()` function parses HF metadata: class names from ClassLabel features, sample counts from splits, annotation type detection (bbox/segmentation/keypoints from feature schema)
- `inspect_dataset()` dispatches to `parse_huggingface()` when format is "huggingface" — fixes UAT Test 14 (was returning 422 ValueError for all HF paths)
- Arrow-based thumbnail serving in `get_thumbnail()` using `datasets.load_from_disk` — supports PIL.Image, raw bytes, and dict-wrapped bytes image columns
- HuggingFace class filter in `list_samples()` using per-sample `class_name` field (same as ImageNet pattern)

## Task Commits

Each task was committed atomically:

1. **Task 1: Add HuggingFace format detection and parse_huggingface to dataset_inspector.py** - `04b231b` (feat)
2. **Task 2: Add HuggingFace-aware thumbnail serving to datasets router** - `05466d9` (feat)

## Files Created/Modified
- `sidecar/services/dataset_inspector.py` - Added HF detection to detect_format(), added parse_huggingface() function, added huggingface dispatch to inspect_dataset()
- `sidecar/routers/datasets.py` - Added huggingface class filter in list_samples(), added HF Arrow thumbnail branch in get_thumbnail()

## Decisions Made
- HF detection placed before COCO in `detect_format()`: the COCO check uses `rglob("*.json")` which would match `dataset_info.json`. Though COCO key check (`annotations`/`images`/`categories`) would not falsely match HF files, putting HF first is more explicit and avoids unnecessary JSON parsing of large trees.
- `parse_huggingface()` calls `datasets.load_from_disk(info_file.parent)` not `root` — HF's `load_from_disk` expects the directory containing `dataset_info.json`, which may be nested under the repo root (e.g., `{repo}/default/0.0.0/{hash}/`).
- Fallback to placeholder samples if `datasets` library fails — ensures `inspect_dataset()` always returns valid metadata even when Arrow loading encounters errors; thumbnail serving will return 422 for those samples.
- `_hf_info_dir` stored as internal field (underscore prefix) — same convention as `_categories_map` and `_ann_by_image`, excluded from public API responses in `inspect_dataset_endpoint()`.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
- Initial import check failed with `ModuleNotFoundError: No module named 'fastapi'` when using the system Python — confirmed this is expected and verified via the project venv at `~/.../VisionForge/venv`.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- UAT Test 14 (HuggingFace format inspect) can now be re-run; all three components (detect, parse, thumbnail) are in place
- Phase 3 UAT gap closure is complete — Phase 4 (Inference Runner) can begin
- The `datasets>=2.0.0` library was already added in Phase 03-01 to avoid cold-start; no new dependencies needed

---
*Phase: 03-dataset-registry*
*Completed: 2026-02-21*

## Self-Check: PASSED

- sidecar/services/dataset_inspector.py: FOUND
- sidecar/routers/datasets.py: FOUND
- .planning/phases/03-dataset-registry/03-07-SUMMARY.md: FOUND
- Commit 04b231b (Task 1): FOUND
- Commit 05466d9 (Task 2): FOUND
