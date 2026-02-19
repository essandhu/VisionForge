# Architecture Patterns

**Project:** VisionForge
**Domain:** Vision model benchmarking/debugging desktop studio
**Researched:** 2026-02-18
**Confidence:** MEDIUM-HIGH (training data through Aug 2025; external tools unavailable for live verification)

---

## Recommended Architecture

VisionForge is a three-tier local desktop application: a React UI layer, a Rust orchestration layer (Tauri core), and a Python ML engine layer. The tiers are hard-separated with well-defined IPC contracts. A SQLite database (managed by the Rust tier) serves as the single source of truth for all persistent state.

```
┌─────────────────────────────────────────────────────────────────┐
│  REACT FRONTEND (Tauri WebView)                                  │
│  ┌────────────┐ ┌──────────────┐ ┌───────────────────────────┐  │
│  │ Dashboard  │ │ Benchmark    │ │ Visualization             │  │
│  │ & Projects │ │ Wizard/UI   │ │ (Charts, Heatmaps, Overlays│  │
│  └────────────┘ └──────────────┘ └───────────────────────────┘  │
│           │ Tauri invoke() / event listeners                     │
└───────────┼─────────────────────────────────────────────────────┘
            │
┌───────────▼─────────────────────────────────────────────────────┐
│  RUST / TAURI CORE                                               │
│  ┌─────────────────┐  ┌──────────────────┐  ┌────────────────┐  │
│  │ Command Router  │  │ SQLite Manager   │  │ File System    │  │
│  │ (tauri::command)│  │ (rusqlite)       │  │ Watcher        │  │
│  └────────────────-┘  └──────────────────┘  └────────────────┘  │
│  ┌─────────────────┐  ┌──────────────────┐                       │
│  │ Python Sidecar  │  │ Event Emitter    │                       │
│  │ Manager         │  │ (streaming back) │                       │
│  └─────────────────┘  └──────────────────┘                       │
│           │ HTTP (localhost) + SSE for streaming                  │
└───────────┼─────────────────────────────────────────────────────┘
            │
┌───────────▼─────────────────────────────────────────────────────┐
│  PYTHON SIDECAR (FastAPI process)                                │
│  ┌──────────────┐ ┌──────────────┐ ┌────────────────────────┐   │
│  │ Model Loader │ │ Dataset      │ │ Metrics Engine         │   │
│  │ (PT/ONNX/HF) │ │ Loader       │ │ (mAP, IoU, Acc, F1)   │   │
│  └──────────────┘ └──────────────┘ └────────────────────────┘   │
│  ┌──────────────┐ ┌──────────────┐ ┌────────────────────────┐   │
│  │ Inference    │ │ Profiler     │ │ Interpretability       │   │
│  │ Runner       │ │ (latency/mem)│ │ (GradCAM, saliency)   │   │
│  └──────────────┘ └──────────────┘ └────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
            │
┌───────────▼─────────────────────────────────────────────────────┐
│  STORAGE                                                         │
│  ┌──────────────────────┐  ┌───────────────────────────────┐    │
│  │ SQLite DB            │  │ File System                   │    │
│  │ (projects, runs,     │  │ (images, raw outputs,         │    │
│  │  metrics, metadata)  │  │  heatmaps, saliency PNGs)     │    │
│  └──────────────────────┘  └───────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

---

## Component Boundaries

### 1. React Frontend

**Responsibility:** All UI rendering, user interaction, and data presentation. No ML logic, no direct file I/O.

**Communicates with:** Rust/Tauri core only — via `invoke()` for request/response and `listen()` for streamed events.

**Key sub-components:**

| Sub-Component | Responsibility |
|---------------|---------------|
| Project Shell | Top-level navigation, project context, sidebar |
| Dashboard | Recent runs, quick stats, entry points |
| Model Registry Panel | Browse/load models, display metadata |
| Dataset Registry Panel | Browse/load datasets, preview sample images |
| Benchmark Wizard | Multi-step configuration flow for new benchmark runs |
| Run Monitor | Live progress updates during benchmark execution |
| Results Viewer | Metrics display, per-class breakdown, sortable tables |
| Visualization Layer | Charts (recharts/Victory), image overlays, heatmap renderer |
| Comparison View | Side-by-side model/run/dataset diffs |
| Error Analysis View | Worst predictions, confusion matrices, failure clusters |
| Interpretability View | GradCAM/saliency overlays on selected images |
| Profiling View | Latency curves, memory usage, quantization tradeoff charts |

**State management:** Zustand (lightweight, no boilerplate). Server state (run results, model lists) via React Query with Tauri invoke as the "fetch" transport.

**Image handling:** Never load full datasets into frontend memory. Display images by requesting individual images from the Rust layer (file:// protocol or Tauri asset protocol), which reads from disk on demand.

---

### 2. Rust / Tauri Core

**Responsibility:** Orchestration, security boundary, persistent storage, Python process lifecycle, file system access.

**Communicates with:**
- React frontend: Tauri command system (`#[tauri::command]`) and event emitter
- Python sidecar: HTTP (FastAPI on localhost ephemeral port)
- Storage: Direct SQLite via `rusqlite` or `sqlx`

**Key sub-components:**

| Sub-Component | Responsibility |
|---------------|---------------|
| Command Router | Exposes `invoke()`-able commands to frontend; validates inputs |
| Python Sidecar Manager | Spawn/terminate/restart Python process; port negotiation; health checks |
| SQLite Manager | Schema migrations, CRUD for projects/runs/metrics/models/datasets |
| File System Watcher | Monitors model/dataset directories for changes; notifies frontend |
| Event Emitter | Forwards streaming progress events from Python to frontend |
| Asset Server | Serves individual images from dataset paths via Tauri asset protocol |

**Rust handles:**
- File path validation and sandboxing
- Project CRUD and metadata
- All writes to SQLite (Python does not touch the DB directly — it returns data to Rust which persists it)
- Process lifecycle (Python sidecar starts on app open, terminates on app close)

**Rust does NOT handle:**
- Any ML computation
- Any dataset format parsing
- Any metrics calculation

---

### 3. Python Sidecar (FastAPI)

**Responsibility:** All ML computation — model loading, inference, metrics, profiling, interpretability.

**Communicates with:** Rust core only — via HTTP REST + Server-Sent Events (SSE). Never communicates directly with the frontend.

**Process model:** Single persistent FastAPI process. Launched by Rust at startup on a random available localhost port (communicated back to Rust via stdout on first startup line). Rust stores the port and uses it for all subsequent HTTP calls.

**Key sub-components:**

| Sub-Component | Responsibility |
|---------------|---------------|
| Model Loader | Load .pt, .onnx, .safetensors, HuggingFace Hub models; validate format; extract metadata |
| Dataset Loader | Parse COCO/VOC/ImageNet/HF Datasets; return sample iterators, never full arrays |
| Inference Runner | Batch inference with configurable batch size; streams per-batch results |
| Metrics Engine | Compute mAP, IoU, accuracy, precision, recall, F1 per class and overall |
| Profiler | Measure latency (warm/cold), throughput, peak memory; ONNX vs PyTorch comparison |
| Interpretability Engine | GradCAM, Integrated Gradients, attention map extraction; saves PNGs to disk |
| Quantization Analyzer | INT8/FP16/FP32 ONNX export, accuracy/perf comparison |
| Failure Clusterer | k-means or embedding-based clustering on failure cases |
| SSE Streamer | Pushes progress events to Rust during long-running benchmarks |

**Python handles:**
- Everything requiring PyTorch, ONNX Runtime, torchvision, HuggingFace libraries
- Image preprocessing (normalize, resize, augment)
- Large dataset iteration (lazy loading, never full dataset in RAM)

**Python does NOT handle:**
- Persistent storage (returns results to Rust/SQLite)
- UI communication (Rust is the intermediary)
- File system watching

---

### 4. Storage Layer

**Responsibility:** Persist all project state, benchmark results, model registry, dataset registry, comparison history.

**Two-part storage:**

| Store | Technology | What Lives There |
|-------|-----------|-----------------|
| Structured data | SQLite (single file per project, or one app-wide DB) | Projects, benchmark runs, metrics, model metadata, dataset metadata, comparison records |
| Binary/large files | Native file system | Raw images (referenced by path, never copied), generated heatmaps/saliency PNGs, exported reports |

**SQLite schema overview (key tables):**
```
projects         (id, name, description, created_at, updated_at)
models           (id, project_id, name, format, path, metadata_json, created_at)
datasets         (id, project_id, name, format, path, num_samples, metadata_json, created_at)
benchmark_runs   (id, project_id, model_id, dataset_id, config_json, status, started_at, finished_at)
run_metrics      (id, run_id, metric_name, metric_value, class_name, split)
sample_results   (id, run_id, sample_id, prediction_json, ground_truth_json, score)
comparisons      (id, project_id, name, run_ids_json, created_at)
profiling_results(id, run_id, device, batch_size, latency_ms, throughput_rps, peak_memory_mb)
```

**Why not JSON files:** JSON files cannot be queried efficiently — worst predictions, per-class metrics, failure clustering all require filtering/sorting. SQLite provides SQL queries with negligible overhead for this data scale.

**Why SQLite over PostgreSQL/embedded alternatives:** Zero-config, single-file portability, excellent Rust support via `rusqlite`/`sqlx`, well within performance envelope for local tool (thousands of runs, millions of sample results max). Standard in local-first desktop tools (Obsidian, Bear, etc.).

---

## IPC Decision: HTTP + SSE (Not stdio, not gRPC)

**Recommendation: FastAPI on localhost + Server-Sent Events for streaming.**

Rationale:

| Option | Verdict | Reason |
|--------|---------|--------|
| stdio (line-delimited JSON) | Reject | Simple but fragile — framing, large payloads (heatmap bytes), backpressure all painful. Tauri sidecar stdio is designed for short exchanges not ML workloads. |
| gRPC | Reject | Excellent for services but requires generated code, Protobuf schemas, complex streaming setup. Overkill; Python gRPC setup nontrivial. |
| Unix sockets | Reject | Not cross-platform (Windows named pipes differ). VisionForge must support Windows. |
| HTTP + SSE (FastAPI) | **Accept** | Cross-platform, well-understood, FastAPI has first-class SSE support (`starlette.responses.EventSourceResponse`), trivial to add endpoints, easy to debug with curl during development. Rust `reqwest` crate handles both request/response and SSE consumption. |
| WebSocket | Possible alternative | Bidirectional but adds complexity for mostly unidirectional streaming (Python → Rust). SSE is simpler and sufficient. |

**Port negotiation pattern:**
```
1. Rust spawns Python: `python sidecar.py --port 0`
2. Python binds on OS-assigned port, prints: `VISIONFORGE_PORT=54321`
3. Rust reads first stdout line, parses port, stores it
4. All subsequent calls: `http://127.0.0.1:54321/api/...`
5. On app exit: Rust sends DELETE /shutdown or kills PID
```

**Confidence:** MEDIUM-HIGH. This pattern is well-established in Tauri + Python sidecar projects. The exact Tauri v2 sidecar API may have minor differences from training data.

---

## Data Flow

### Benchmark Execution Flow (Primary Flow)

```
User configures benchmark in Wizard (React)
  │
  ▼
invoke("start_benchmark", { model_id, dataset_id, config })
  │  [Tauri Command]
  ▼
Rust: validates IDs, looks up paths from SQLite
Rust: inserts benchmark_run row (status: "running")
Rust: POST http://localhost:{port}/api/benchmark/start
  │  { model_path, dataset_path, config }
  │
  ▼
Python: loads model into memory
Python: opens dataset iterator (lazy)
Python: begins batch inference loop
Python: SSE stream → Rust
  │  event: progress { batch: N, total: M, metrics_so_far: {...} }
  │
  ▼
Rust: receives SSE events
Rust: emits Tauri events → Frontend
  │  app.emit("benchmark_progress", payload)
  │
  ▼
React: listen("benchmark_progress") → updates Run Monitor UI
  │
  ▼ [On completion]
Python: SSE final event: { status: "complete", metrics: {...}, sample_results: [...] }
  │
  ▼
Rust: writes metrics to SQLite (run_metrics, sample_results tables)
Rust: updates benchmark_run status → "complete"
Rust: emits "benchmark_complete" event → Frontend
  │
  ▼
React: navigates to Results Viewer, fetches structured data via invoke("get_run_results", run_id)
```

### Image Serving Flow (Memory-Safe)

```
Results Viewer needs to display image for sample_id=42
  │
  ▼
invoke("get_sample_image_path", { run_id, sample_id })
  │
  ▼
Rust: queries SQLite → gets file path
Rust: validates path is within allowed directories
Rust: returns file:// URL or uses Tauri asset protocol
  │
  ▼
React: renders <img src={tauri_asset_url} />
  [Image loads directly from disk — never passes through Python or SQLite]
```

### Interpretability Flow (Heatmap Generation)

```
User selects sample in Error Analysis, requests GradCAM
  │
  ▼
invoke("generate_gradcam", { run_id, sample_id, layer_name? })
  │
  ▼
Rust: looks up model_path and image_path from SQLite
Rust: POST http://localhost:{port}/api/interpretability/gradcam
  │  { model_path, image_path, layer_name }
  │
  ▼
Python: loads model (cached in memory if already loaded)
Python: runs GradCAM
Python: saves heatmap PNG to project's /artifacts/ directory
Python: returns { artifact_path: "/path/to/heatmap_42.png" }
  │
  ▼
Rust: stores artifact_path in SQLite
Rust: returns path to frontend
  │
  ▼
React: renders heatmap overlay via Tauri asset protocol
```

---

## Patterns to Follow

### Pattern 1: Lazy Dataset Iteration

**What:** Dataset loader in Python yields batches on demand using Python generators. Never loads entire dataset into memory.

**When:** Always — even "small" ImageNet subsets can be tens of GB.

**Example:**
```python
# Good: generator-based iteration
def iter_coco_batches(annotation_path, image_dir, batch_size=32):
    with open(annotation_path) as f:
        coco = json.load(f)
    images = coco["images"]
    for i in range(0, len(images), batch_size):
        batch_meta = images[i:i+batch_size]
        batch_images = [load_and_preprocess(m, image_dir) for m in batch_meta]
        yield torch.stack(batch_images), batch_meta

# Bad: eager loading
all_images = [load_image(m) for m in coco["images"]]  # OOM risk
```

### Pattern 2: Model Caching in Python Sidecar

**What:** Python sidecar keeps the most recently used model loaded in memory (LRU cache, size=1 or 2). Loading a new model evicts the previous. Rust tracks which model is "hot" and can signal the sidecar to pre-warm.

**When:** Interpretability and repeated profiling runs on the same model — avoids reloading multi-GB weights each call.

**Example:**
```python
from functools import lru_cache

_loaded_model = None
_loaded_model_path = None

def get_model(model_path: str, device: str):
    global _loaded_model, _loaded_model_path
    if _loaded_model_path != model_path:
        _loaded_model = load_model(model_path, device)
        _loaded_model_path = model_path
    return _loaded_model
```

### Pattern 3: SSE Progress Protocol

**What:** Standardized SSE event schema for all long-running operations. Rust interprets and re-emits as Tauri events.

**When:** Any operation taking >500ms — benchmark runs, profiling, heatmap generation (batch).

**Schema:**
```json
// Progress event
{ "type": "progress", "job_id": "uuid", "step": 42, "total": 1000, "message": "Batch 42/1000", "partial_metrics": {} }

// Complete event
{ "type": "complete", "job_id": "uuid", "result": { ... } }

// Error event
{ "type": "error", "job_id": "uuid", "code": "CUDA_OOM", "message": "...", "recoverable": false }
```

### Pattern 4: Rust as Security Boundary

**What:** All file system paths that come from the frontend are validated by Rust before being passed to Python. Python receives absolute paths that Rust has confirmed exist and are within allowed project directories.

**When:** Every file-system operation — model loading, dataset loading, artifact saving.

**Why:** Tauri's security model relies on the Rust core to enforce boundaries. If Python were path-traversal-vulnerable, the app would be compromised. Rust validates; Python trusts what Rust gives it.

### Pattern 5: Sample Result Pagination

**What:** `sample_results` table can hold millions of rows for large benchmark runs. Never return all at once. Use cursor-based pagination in SQLite queries exposed via Tauri commands.

**When:** Results Viewer, Error Analysis, Comparison View — any view that iterates per-sample results.

**Example:**
```sql
-- Cursor-based pagination for worst predictions
SELECT sr.*, bm.metric_value as score
FROM sample_results sr
JOIN run_metrics bm ON bm.run_id = sr.run_id AND bm.sample_id = sr.sample_id
WHERE sr.run_id = ?
  AND sr.id > ?  -- cursor
ORDER BY score ASC
LIMIT 50;
```

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Python Writing to SQLite Directly

**What:** Python sidecar connects to the SQLite database directly and writes results.

**Why bad:** Creates race conditions with Rust writes. Bypasses Rust's validation. Python's async model (asyncio/FastAPI) and SQLite's write-locking interact poorly. Sidecar restarts corrupt partial writes.

**Instead:** Python returns results as JSON in HTTP response body (or final SSE event). Rust receives and writes to SQLite. Python is stateless with respect to persistence.

### Anti-Pattern 2: Polling for Benchmark Progress

**What:** Frontend polls `invoke("get_benchmark_status")` every N seconds to check progress.

**Why bad:** High latency feedback loop, unnecessary Rust overhead, jerky UI. Benchmarks can generate hundreds of progress events per second during GPU inference.

**Instead:** SSE stream (Python → Rust) re-emitted as Tauri events (Rust → React). Frontend listens via `appWindow.listen()`. Immediate push-based updates.

### Anti-Pattern 3: Loading Full Dataset Images into React State

**What:** Benchmark results include base64-encoded images stored in React state or fetched as large payloads.

**Why bad:** A single ImageNet benchmark can have 50K+ images. Even thumbnails at 10KB each = 500MB in browser heap. WebView crashes.

**Instead:** Images stay on disk. Frontend requests individual images on demand via Tauri asset protocol. Virtualized lists ensure only visible images are requested.

### Anti-Pattern 4: Single Monolithic Python Endpoint

**What:** One `/api/run_everything` endpoint that does model loading, inference, metrics, and profiling in one call.

**Why bad:** No granular progress reporting. No cancellation points. Errors lose all partial work. Cannot resume. Cannot run subset operations.

**Instead:** Decomposed endpoints: `/api/models/load`, `/api/benchmark/run`, `/api/benchmark/profile`, `/api/interpretability/gradcam`. Each supports SSE streaming. Rust orchestrates the sequence.

### Anti-Pattern 5: Blocking Rust on Long HTTP Calls

**What:** Tauri command handler makes synchronous HTTP call to Python and blocks.

**Why bad:** Blocks the Tauri command thread. Frontend appears frozen. Long benchmarks (minutes) deadlock the app.

**Instead:** Tauri commands are async (`#[tauri::command] async fn`). Rust spawns a Tokio task that connects to Python SSE stream, re-emitting events back to frontend while non-blocking. The command returns immediately with a job_id.

```rust
#[tauri::command]
async fn start_benchmark(app: AppHandle, config: BenchmarkConfig) -> Result<String, String> {
    let job_id = uuid::Uuid::new_v4().to_string();
    let job_id_clone = job_id.clone();
    tokio::spawn(async move {
        // Connect to Python SSE, re-emit as Tauri events
        stream_benchmark_to_frontend(app, job_id_clone, config).await;
    });
    Ok(job_id)  // Returns immediately
}
```

---

## Scalability Considerations

| Concern | At 10 runs / 1K samples | At 100 runs / 100K samples | At 1K runs / 1M samples |
|---------|------------------------|---------------------------|-------------------------|
| SQLite query speed | Trivial | Fast with indexes | Add indexes on run_id, sample_id, score; consider WAL mode |
| Sample result storage | ~1MB | ~100MB | ~1GB — consider pruning old per-sample data, keeping only aggregates |
| Python model cache | 1 model loaded | LRU cache(2) sufficient | Still LRU cache(2); memory is the bottleneck, not count |
| Image serving | Direct file:// | Direct file:// | Direct file:// — doesn't scale with run count, only with concurrent viewers |
| Frontend state | Trivial | Paginate results tables | Virtualized lists, cursor pagination mandatory |
| Comparison view | Diff 2-3 runs trivially | Pre-compute comparison aggregates in SQLite | Pre-compute; avoid in-memory joins |

---

## Suggested Build Order (Dependency Chain)

This ordering minimizes blocked phases — each phase builds on working foundations from the prior.

```
Phase 1: Shell + IPC Foundation
  ├── Tauri project scaffold (Rust + React + Vite)
  ├── Python sidecar spawn/health-check lifecycle
  ├── Port negotiation protocol
  ├── invoke() / listen() plumbing proved with a ping/pong command
  └── SQLite schema (projects table only)
  [UNBLOCKED: Everything else depends on this]

Phase 2: Model + Dataset Registry
  ├── Model loading endpoints (PyTorch, ONNX, safetensors)
  ├── HuggingFace Hub integration
  ├── Dataset loaders (COCO, VOC, ImageNet)
  ├── SQLite tables: models, datasets
  ├── Frontend: Model Registry Panel + Dataset Registry Panel
  └── File System Watcher for directory monitoring
  [REQUIRES: Phase 1]

Phase 3: Benchmark Execution + Storage
  ├── Inference runner (batch, lazy dataset iteration)
  ├── Metrics engine (mAP, IoU, accuracy, F1)
  ├── SSE streaming progress protocol
  ├── SQLite tables: benchmark_runs, run_metrics, sample_results
  ├── Frontend: Benchmark Wizard + Run Monitor
  └── Frontend: Results Viewer (metrics tables, per-class breakdown)
  [REQUIRES: Phase 1 + 2]

Phase 4: Error Analysis + Comparison
  ├── Worst-predictions query (paginated)
  ├── Confusion matrix computation
  ├── Failure clustering (embedding-based)
  ├── SQLite table: comparisons
  ├── Frontend: Error Analysis View
  └── Frontend: Comparison View (side-by-side)
  [REQUIRES: Phase 3]

Phase 5: Interpretability
  ├── GradCAM engine (PyTorch hooks)
  ├── Saliency maps (Integrated Gradients)
  ├── Attention visualization (ViT support)
  ├── Artifact storage pattern (heatmap PNGs → disk → SQLite path ref)
  └── Frontend: Interpretability View with overlay renderer
  [REQUIRES: Phase 3; can partially overlap with Phase 4]

Phase 6: Operational Profiling
  ├── Latency/throughput measurement (warm/cold)
  ├── Memory profiling (torch.cuda.memory_stats, tracemalloc)
  ├── ONNX quantization export + accuracy comparison
  ├── Batch size sensitivity analysis
  ├── SQLite table: profiling_results
  └── Frontend: Profiling View (charts, tradeoff curves)
  [REQUIRES: Phase 3; can parallel with Phase 4/5]

Phase 7: Polish + Dashboard
  ├── Dashboard with project overview, recent runs
  ├── Quick-start wizard (empty state)
  ├── Report export (PDF/HTML)
  ├── UI polish pass
  └── Performance audit (startup time, large dataset handling)
  [REQUIRES: All prior phases]
```

---

## Key Architectural Boundaries Summary

| Boundary | What Crosses It | What Does NOT Cross It |
|----------|----------------|------------------------|
| React → Rust | `invoke()` calls with serializable args, `listen()` event subscriptions | Raw file paths from user (Rust validates), large image blobs |
| Rust → Python | HTTP JSON (model/dataset paths, config); SSE consumer | UI concerns, SQLite queries |
| Python → Rust | HTTP JSON responses, SSE progress events | SQLite writes, Tauri events (Python never emits directly to frontend) |
| Rust → SQLite | All structured reads/writes | Python (Python never touches SQLite) |
| Images | Served via Tauri asset protocol (disk → WebView directly) | Never through Python, never base64 in SQLite |

---

## Sources

**Confidence notes:** All findings drawn from training data (cutoff August 2025). External tools unavailable for live verification during this research session. The following claims are rated MEDIUM-HIGH based on stability of the underlying technologies:

- Tauri v2 command system and sidecar pattern: MEDIUM-HIGH (stable API, well-documented by Aug 2025)
- FastAPI SSE via `starlette.responses.EventSourceResponse`: HIGH (stable since FastAPI 0.90+)
- SQLite via rusqlite/sqlx in Rust: HIGH (extremely stable)
- Tokio async Tauri commands (`async fn` with `#[tauri::command]`): MEDIUM-HIGH
- PyTorch GradCAM hooks pattern: HIGH (stable API)
- ONNX Runtime quantization export: MEDIUM (API evolves; verify against current `onnxruntime` docs)
- HuggingFace Hub Python API (`huggingface_hub`): MEDIUM (API occasionally changes; verify snapshot_download pattern)

**Verify before implementation:**
- Tauri v2 exact sidecar spawn API (may differ from v1 — `tauri-plugin-shell` vs old `process::Command`)
- `reqwest` SSE consumption in Rust (use `eventsource-client` crate or `reqwest`'s streaming body)
- ONNX Runtime Python API for quantization (use `onnxruntime.quantization` module docs)
