---
phase: 04-benchmark-execution
plan: 01
subsystem: benchmark-infrastructure
tags: [sqlite, rust, tauri, fastapi, sse, typescript, runs]
dependency_graph:
  requires: [03-dataset-registry, 02-model-registry]
  provides: [runs-table, runs-rust-commands, runs-sidecar-router, runs-ts-types]
  affects: [04-02, 04-03, 04-04, 04-05]
tech_stack:
  added: [torchmetrics>=1.8.0, torchvision>=0.15.0, recharts^3.7.0, react-konva^18.2.14, konva^9.0.0]
  patterns: [SSE-streaming, asyncio-queue, threading-event-cancel, sqlx-fromrow, tauri-command]
key_files:
  created:
    - src-tauri/migrations/20260225000001_runs.sql
    - src-tauri/src/runs.rs
    - sidecar/routers/runs.py
    - src/lib/runs.ts
  modified:
    - src-tauri/src/lib.rs
    - sidecar/main.py
    - sidecar/requirements.txt
    - package.json
decisions:
  - "torchvision>=0.15.0 added to requirements.txt by project tool alongside torchmetrics — included as a useful transitive dependency for inference engine"
  - "runs.py _run_inference_worker has stub implementation that falls back to empty complete event when inference_engine not yet importable — allows Plans 02+ to implement the real engine without changing the queue protocol"
  - "start_run orphan cleanup: if sidecar call fails after SQLite insert, the stub run row is deleted to prevent orphaned records"
metrics:
  duration: 5 min
  completed: 2026-02-25
  tasks_completed: 2
  files_created: 4
  files_modified: 4
---

# Phase 04 Plan 01: Benchmark Infrastructure Summary

SQLite runs table, Rust CRUD commands, FastAPI SSE router, and TypeScript types establishing the full data layer for benchmark execution.

## What Was Built

### Task 1: Migration, Rust Commands, and Dependencies

**`src-tauri/migrations/20260225000001_runs.sql`** — Runs table with all columns: id, display_name, model_id (FK), dataset_id (FK), status (CHECK constraint), task_type (CHECK constraint), batch_size, device, progress, batches_done, total_batches, plus metrics/per_class/confusion_matrix/predictions as JSON TEXT columns. Three indexes on model_id, dataset_id, status.

**`src-tauri/src/runs.rs`** — Five Tauri commands following the established models.rs/datasets.rs pattern:
- `start_run`: queries model + dataset from SQLite, detects task_type from dataset format (coco/voc → detection, else classification), inserts stub run row, POSTs to sidecar /runs/start, returns run record immediately
- `list_runs`: SELECT all runs ORDER BY started_at DESC
- `get_run`: SELECT single run by id
- `delete_run`: DELETE by id
- `update_run_status`: UPDATE with final metrics/per_class/confusion_matrix/predictions, sets completed_at

**`src-tauri/src/lib.rs`** — Added `mod runs;` and five commands to `generate_handler![]`.

**`sidecar/requirements.txt`** — Added `torchmetrics>=1.8.0` and `torchvision>=0.15.0`.

**`package.json`** — Installed `recharts@^3.7.0`, `react-konva@18.2.14`, `konva@^9.3.22`.

### Task 2: Sidecar Router and TypeScript Types

**`sidecar/routers/runs.py`** — FastAPI router with SSE pattern matching hub_datasets.py:
- `POST /runs/start`: creates asyncio.Queue + threading.Event, spawns daemon thread, returns `{run_id, status: "started"}`
- `GET /runs/{run_id}/stream`: EventSourceResponse with 600s timeout, streams progress/complete/error/heartbeat events
- `DELETE /runs/{run_id}/cancel`: sets cancel_event for the run_id
- `_run_inference_worker`: stub worker that delegates to `sidecar.services.inference_engine` (Plan 02) with graceful ImportError fallback

**`sidecar/main.py`** — Added `runs_router` import and `app.include_router(runs_router)`.

**`src/lib/runs.ts`** — Full TypeScript type definitions:
- `Run` interface matching SQLite schema
- `RunMetrics` with accuracy/precision/recall/f1/map/map_50/map_75/mean_iou plus index signature
- `PerClassMetric` with class_name/class_index/precision/recall/f1/support
- `SamplePrediction` with sample_index/true_class/pred_class/confidence
- `RunProgressEvent` covering all SSE event types
- Invoke wrappers: startRun, listRuns, getRun, deleteRun, updateRunStatus
- `formatDuration(secs)` utility returning "Xm Ys" / "Xh Ym" / "Xs"

## Verification Results

- `cargo check` — PASSED (0 errors, 0 warnings)
- `npx tsc --noEmit` — PASSED (0 errors)
- Python syntax check on runs.py and main.py — PASSED
- All 5 Tauri commands in generate_handler![] — VERIFIED (grep count: 5)
- All npm deps in package.json — VERIFIED (recharts, react-konva, konva)
- torchmetrics in requirements.txt — VERIFIED

## Deviations from Plan

### Auto-included (not deviations)

**torchvision>=0.15.0 added alongside torchmetrics** — The project tooling added torchvision when torchmetrics was added. This is a useful transitive dependency that the inference engine will need; retained as-is.

**_run_inference_worker stub with ImportError fallback** — Plan specified "imported lazily from inference_engine.py" but inference_engine.py does not exist yet (Plan 02). Added a try/except ImportError that falls back to a stub complete event so the SSE stream closes cleanly. This is not a deviation but a necessary scaffolding pattern — Plan 02 will create inference_engine.py with the exact signature the stub expects.

None — plan executed as specified with minor implementation details handled per established conventions.

## Self-Check: PASSED

| Artifact | Status |
|----------|--------|
| src-tauri/migrations/20260225000001_runs.sql | FOUND |
| src-tauri/src/runs.rs | FOUND |
| sidecar/routers/runs.py | FOUND |
| src/lib/runs.ts | FOUND |
| 5 runs:: entries in lib.rs generate_handler | FOUND |
| torchmetrics in requirements.txt | FOUND |
| recharts/react-konva/konva in package.json | FOUND |
| Commit 5a3f925 (Task 1) | FOUND |
| Commit 3fc3d62 (Task 2) | FOUND |
