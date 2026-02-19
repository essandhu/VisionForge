---
phase: 02-model-registry
plan: 01
subsystem: api
tags: [python, fastapi, pytorch, onnx, safetensors, sqlite, rust, tauri, reqwest, sqlx]

# Dependency graph
requires:
  - phase: 01-foundation
    provides: FastAPI sidecar with health/system routers, Tauri app with SQLite DB setup, DbPool managed state, reqwest client dependency

provides:
  - Format-aware model metadata extraction for PyTorch (.pt/.pth), ONNX (.onnx), SafeTensors (.safetensors)
  - POST /models/inspect FastAPI endpoint on sidecar
  - SQLite models table with all required columns and indexes
  - Tauri commands: load_model, list_models, delete_model, update_model

affects: [02-02, 02-03, 02-04, 02-05, 03-inference, 04-annotation]

# Tech tracking
tech-stack:
  added:
    - onnx>=1.16.0 (ONNX model graph inspection)
    - safetensors>=0.4.0 (SafeTensors binary header parsing)
    - huggingface_hub>=0.26.0 (pre-added for Plan 04 HuggingFace integration)
  patterns:
    - Format dispatcher pattern: unified inspect_model_file() entry point dispatches by file extension
    - Binary header parsing for SafeTensors to avoid memory spikes (struct.unpack + json.loads)
    - ONNX initializer filtering: skip weight names from graph.input to handle opset<9 quirk
    - PyTorch safe loading: TorchScript first, then weights_only=True state dict — never weights_only=False
    - Rust ID generation via SystemTime + DefaultHasher without adding uuid crate
    - Dynamic UPDATE query builder in Rust for partial field updates

key-files:
  created:
    - sidecar/services/model_inspector.py
    - sidecar/routers/models.py
    - src-tauri/migrations/20240201000000_models.sql
    - src-tauri/src/models.rs
  modified:
    - sidecar/requirements.txt
    - sidecar/main.py
    - src-tauri/src/lib.rs

key-decisions:
  - "weights_only=True enforced in PyTorch loader — weights_only=False rejected for security (arbitrary pickle execution)"
  - "Binary header parsing for SafeTensors avoids loading full tensor data into memory during inspection"
  - "ONNX initializer name set used to filter graph.input — required for opset<9 models that put weights in inputs"
  - "Architecture inference from key/op-type patterns: transformer (attention keys), cnn (conv+bn), rnn (lstm/gru), mlp (linear/fc)"
  - "layer_summary capped at 200 entries for all formats — prevents JSON payload bloat for large models"
  - "ID generation via SystemTime + DefaultHasher avoids adding uuid crate as dependency"
  - "Dynamic SET clause in update_model avoids overwriting fields the caller did not specify"

patterns-established:
  - "Inspector pattern: all format inspectors return same unified dict shape regardless of format"
  - "Error boundary: all inspectors wrap in try/except and raise ValueError with descriptive message — never crash the sidecar"
  - "Sidecar HTTP 422 on any inspection failure with {error: ...} body — Rust interprets non-2xx as Err(String)"

requirements-completed: [MODL-01, MODL-02, MODL-03, MODL-05]

# Metrics
duration: 4min
completed: 2026-02-19
---

# Phase 2 Plan 01: Model Inspector Service and Tauri Commands Summary

**PyTorch/ONNX/SafeTensors metadata extraction pipeline with POST /models/inspect FastAPI endpoint, SQLite models table migration, and four Tauri CRUD commands (load, list, delete, update)**

## Performance

- **Duration:** ~4 min
- **Started:** 2026-02-19T06:56:34Z
- **Completed:** 2026-02-19T07:00:40Z
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments

- Created format-aware `inspect_model_file()` in Python that handles PyTorch TorchScript, PyTorch state dicts, ONNX graphs, and SafeTensors files — all returning the same unified metadata dict shape
- Built POST /models/inspect FastAPI endpoint with HTTP 422 error responses and registered it in sidecar main.py
- Created SQLite migration for the models table with all required columns (id, display_name, source, format, file_path, file_size_bytes, hub_repo_id, tags, metadata, timestamps) and 3 indexes
- Implemented four Tauri commands in Rust (load_model calls sidecar + persists to DB, list_models fetches all records, delete_model, update_model with dynamic SET clause) — all registered in generate_handler and passing cargo check

## Task Commits

Each task was committed atomically:

1. **Task 1: Python model inspector service** - `881af9c` (feat)
2. **Task 2: Models router, SQLite migration, Rust Tauri commands** - `da68f15` (feat)

## Files Created/Modified

- `sidecar/services/model_inspector.py` - Format-aware model metadata extraction (PyTorch, ONNX, SafeTensors) with unified return dict
- `sidecar/routers/models.py` - FastAPI router with POST /models/inspect endpoint, HTTP 422 on failure
- `sidecar/requirements.txt` - Added onnx, safetensors, huggingface_hub
- `sidecar/main.py` - Registered models_router (import + app.include_router)
- `src-tauri/migrations/20240201000000_models.sql` - models table DDL with constraints and indexes
- `src-tauri/src/models.rs` - Tauri commands: load_model, list_models, delete_model, update_model with ModelRow sqlx type
- `src-tauri/src/lib.rs` - Added `mod models;` and all 4 commands to generate_handler!

## Decisions Made

- **weights_only=True enforced** in PyTorch state dict loading — `weights_only=False` is rejected because it executes arbitrary pickle code (security risk documented in research)
- **Binary header parsing** for SafeTensors via `struct.unpack("<Q", ...)` + `json.loads()` avoids loading tensor data into memory during inspection — critical for large model files
- **ONNX initializer filtering**: builds set of initializer names and skips them from `graph.input` — required for models saved with opset < 9 which embed weight tensors as inputs
- **ID generation** uses SystemTime microseconds + DefaultHasher of thread ID — avoids adding the `uuid` crate while producing unique IDs
- **Architecture inference heuristics** established: transformer (attention/self_attn keys), cnn (conv + bn/batchnorm), rnn (lstm/gru), mlp (linear/fc/dense), unknown otherwise

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- System Python (3.14.3) lacks fastapi/onnx packages, so router import verification was done using the AppData venv Python (`/c/Users/erick/AppData/Roaming/VisionForge/venv/Scripts/python.exe`) which is the runtime Python used by the sidecar bootstrap. The verification confirmed the router loads with prefix `/models` as expected.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- POST /models/inspect is live and ready for Plan 02 (Model Registry UI) to call via Tauri `load_model` command
- SQLite models table is migrated and all CRUD commands are available to the frontend
- huggingface_hub package is pre-installed in requirements.txt for Plan 04 (Hub integration)
- No blockers — cargo check passes, Python module loads cleanly

---
*Phase: 02-model-registry*
*Completed: 2026-02-19*
