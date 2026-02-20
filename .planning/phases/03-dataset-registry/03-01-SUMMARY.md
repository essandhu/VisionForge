---
phase: 03-dataset-registry
plan: 01
subsystem: database
tags: [python, fastapi, rust, sqlx, sqlite, pillow, coco, voc, imagenet, tauri]

# Dependency graph
requires:
  - phase: 02-model-registry
    provides: models.rs pattern (Tauri commands, SQLite persist, sidecar IPC), FastAPI router pattern

provides:
  - COCO/VOC/ImageNet format detection and annotation parsing via dataset_inspector.py
  - Unified bbox_xywh annotation format across all three dataset types
  - FastAPI endpoints: POST /datasets/inspect, GET /datasets/{id}/samples, GET /datasets/{id}/samples/{idx}/thumbnail
  - SQLite datasets table migration with format/source indexes
  - Tauri commands: load_dataset, list_datasets, delete_dataset

affects: [03-02, 03-03, 03-04, 04-inference-runner]

# Tech tracking
tech-stack:
  added: [datasets>=2.0.0 (HuggingFace, future Plan 04 use), PIL.Image.thumbnail for JPEG serving]
  patterns:
    - Module-level _datasets_cache dict keyed by UUID dataset_id for in-memory state
    - VOC [xmin,ymin,xmax,ymax] → COCO [x,y,w,h] conversion at parse time (never in frontend)
    - RLE segmentation gracefully skipped with Python warnings.warn (pycocotools not required)
    - FastAPI Response(content=..., media_type="image/jpeg") for thumbnail bytes
    - Datasets router mirrors models router exactly (prefix, 422 error pattern, JSONResponse)

key-files:
  created:
    - sidecar/services/dataset_inspector.py
    - sidecar/routers/datasets.py
    - src-tauri/migrations/20260219000000_datasets.sql
    - src-tauri/src/datasets.rs
  modified:
    - sidecar/main.py
    - sidecar/requirements.txt
    - src-tauri/src/lib.rs

key-decisions:
  - "Pure Python stdlib (json, xml.etree.ElementTree) for COCO/VOC parsing — no pycocotools required for polygon annotations"
  - "detect_format checks COCO before VOC before ImageNet — order matters because some COCO datasets also have image subdirs"
  - "COCO internal indexes (_categories_map, _ann_by_image) stored in cache with _ prefix to exclude from API responses"
  - "PIL Pillow available transitively from existing torch dependency — no new install needed for thumbnails"
  - "datasets>=2.0.0 added to requirements.txt now for HuggingFace Plan 04 cold-start avoidance"
  - "derive_display_name for datasets uses last directory component (not file stem like models) — datasets are folders"

patterns-established:
  - "Dataset format detection: COCO JSON keys check > VOC XML root tag check > ImageNet subdirectory images check"
  - "All annotation formats normalize to bbox_xywh at parse time — frontend never sees raw VOC xyxy coordinates"
  - "Sidecar cache keyed by UUID: inspect populates cache, samples/thumbnail consume from cache"
  - "Rust datasets.rs mirrors models.rs exactly: generate_id, derive_display_name, chrono_now, days_to_ymd helpers duplicated"

requirements-completed: [DATA-01, DATA-02, DATA-03]

# Metrics
duration: 4min
completed: 2026-02-19
---

# Phase 3 Plan 01: Dataset Backend Summary

**COCO/VOC/ImageNet format detection, unified annotation parsing with bbox_xywh normalization, JPEG thumbnail serving via FastAPI, and SQLite datasets table with Rust Tauri CRUD commands**

## Performance

- **Duration:** 4 min
- **Started:** 2026-02-19T23:54:14Z
- **Completed:** 2026-02-19T23:58:17Z
- **Tasks:** 2
- **Files modified:** 7 (4 created, 3 modified)

## Accomplishments

- Dataset inspector service with detect_format, parse_coco, parse_voc, parse_imagenet, inspect_dataset, and get_sample_annotations — all formats normalized to unified bbox_xywh (COCO convention)
- FastAPI datasets router with POST /inspect (populates in-memory cache by UUID), GET samples (paginated with class_filter), GET thumbnail (PIL JPEG at quality=85)
- SQLite datasets table migration with CHECK constraints on source/format, two indexes (format, source), and JSON storage for class_names and metadata
- Rust Tauri commands load_dataset (sidecar POST + SQLite INSERT), list_datasets (SELECT DESC), delete_dataset (DELETE) with DatasetRow sqlx::FromRow struct
- cargo check passes cleanly with all three commands registered in generate_handler

## Task Commits

Each task was committed atomically:

1. **Task 1: Python dataset inspector service and FastAPI router** - `6b1a6d4` (feat)
2. **Task 2: SQLite datasets migration and Rust Tauri commands** - `7b85c38` (feat)

**Plan metadata:** (docs commit follows)

## Files Created/Modified

- `sidecar/services/dataset_inspector.py` - detect_format, parse_coco, parse_voc, parse_imagenet, inspect_dataset, get_sample_annotations (380 lines)
- `sidecar/routers/datasets.py` - FastAPI router with /inspect, /samples, /thumbnail endpoints and _datasets_cache
- `sidecar/main.py` - Added datasets_router import and include_router registration
- `sidecar/requirements.txt` - Added datasets>=2.0.0
- `src-tauri/migrations/20260219000000_datasets.sql` - datasets table DDL with format/source CHECK constraints and indexes
- `src-tauri/src/datasets.rs` - load_dataset, list_datasets, delete_dataset Tauri commands + DatasetRow struct
- `src-tauri/src/lib.rs` - Added mod datasets + three commands in generate_handler

## Decisions Made

- Pure Python stdlib for COCO/VOC parsing: json + xml.etree.ElementTree cover all polygon/bbox use cases; pycocotools only needed for RLE crowd masks (deferred, graceful fallback).
- VOC bounding box conversion at parse time: all annotation data leaving the sidecar uses COCO bbox_xywh convention to prevent coordinate system bugs in the frontend canvas renderer.
- In-memory cache with UUID key: inspect populates cache, samples/thumbnail consume from it. UUID generated per inspection session — no persistence needed since the SQLite record stores root_path for reload.
- Pillow available transitively from torch — no new install needed beyond the already-required dependencies.
- datasets>=2.0.0 added now to avoid cold-start penalty when HuggingFace dataset loading is implemented in Plan 04.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Dataset backend complete and ready for frontend consumption in Plan 03-02 (Dataset Registry UI)
- Frontend can call load_dataset Tauri command with a folder path to inspect and persist
- Thumbnail grid can use `http://127.0.0.1:8765/datasets/{id}/samples/{idx}/thumbnail?size=224` directly — CORS already configured
- Annotation canvas renderer has unified bbox_xywh and polygon data available from /samples endpoint

---
*Phase: 03-dataset-registry*
*Completed: 2026-02-19*

## Self-Check: PASSED

All files present and all commits verified.
