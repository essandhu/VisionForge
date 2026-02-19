# Project Research Summary

**Project:** VisionForge
**Domain:** Vision model benchmarking, debugging, and profiling desktop studio
**Researched:** 2026-02-18
**Confidence:** MEDIUM

## Executive Summary

VisionForge is a local-first desktop application that unifies vision model evaluation, interpretability, and operational profiling in a single tool — a combination no existing competitor (FiftyOne, W&B, MLflow, TensorBoard) offers completely. The recommended architecture is a strict three-tier design: a React/TypeScript frontend, a Rust/Tauri orchestration core, and a Python ML sidecar process. The tiers communicate via Tauri IPC (React ↔ Rust) and HTTP+SSE over localhost (Rust ↔ Python). This separation is not just organizational — it is a security and performance boundary. Rust owns all persistent state (SQLite) and all file-system validation; Python owns all ML computation; React owns all UI rendering. Violating these boundaries is the single biggest architectural risk.

The core product thesis — local, unified benchmark+debug+profile — is technically achievable with well-established libraries: PyTorch + ONNX Runtime for inference, torchmetrics + pycocotools for metrics, pytorch-grad-cam + captum for interpretability, and TanStack Table + Recharts + Konva for the frontend. The MVP scope is well-defined: get from "load model + dataset" to "view per-class metrics, confusion matrix, worst predictions, and GradCAM overlays" with model-vs-model comparison. Features like failure clustering, attention visualization, and custom plugin APIs are high-value but correctly deferred to v2.

The critical risks are all architectural, not technical. Three must be solved before any feature work begins: (1) the IPC protocol must be event-streaming from day one — retrofitting streaming onto a blocking call design requires rewriting every command handler; (2) the Python sidecar distribution strategy (embedded venv vs. user-managed) must be decided before packaging — PyTorch cannot be frozen with PyInstaller and will fail on clean machines; (3) the sidecar process lifecycle (startup, heartbeat, clean shutdown) must be wired before Phase 2, or GPU memory leaks and Windows file locks will plague every subsequent phase. These are Phase 1 concerns and cannot be deferred.

---

## Key Findings

### Recommended Stack

The stack is built around Tauri 2.x (Rust core + WebView2/WebKit frontend shell) as the desktop layer, with React 19 + TypeScript + Vite on the frontend and Python 3.11+ as the ML sidecar. This combination delivers a ~5 MB binary (vs Electron's ~150 MB), native OS integration, and full access to the Python ML ecosystem without compromise. Frontend state uses Zustand (global UI state) + TanStack Query (async IPC calls); data display uses Recharts for standard charts, Visx for custom ML visualizations (confusion matrices, heatmaps), TanStack Table for sortable result grids, and react-konva for canvas-based image overlays. SQLite (via sqlx in Rust, aiosqlite in Python) is the single structured data store.

The Python sidecar stack is: PyTorch 2.3+ and ONNX Runtime 1.18+ for inference, torchmetrics 1.4+ and pycocotools 2.0+ for metrics (never implement mAP from scratch), pytorch-grad-cam 1.5+ for GradCAM visualization, captum 0.7+ for deeper attribution, and HuggingFace datasets/hub for frictionless model and dataset access. All Python dependencies managed with uv (not pip, not Poetry). Development tooling: Ruff for Python linting/formatting, ESLint 9 flat config + Prettier for TypeScript, Clippy + rustfmt for Rust.

**Core technologies:**
- **Tauri 2.x (Rust):** Desktop shell — smaller binary than Electron, native APIs, stable plugin system for sidecar management
- **React 19 + TypeScript 5.4 + Vite 5:** Frontend — Tauri's scaffold default; strong ecosystem for data-vis and annotation libraries
- **shadcn/ui + TailwindCSS 3.x:** UI components — copy-paste ownership model avoids bundle bloat; enables conference-quality polish
- **TanStack Table v8 + TanStack Virtual:** Data grids — headless, Tailwind-compatible, handles 10K+ rows with virtualization
- **Recharts 2.x + Visx 3.x:** Charting — Recharts for standard charts; Visx for custom ML charts (confusion matrix via @visx/heatmap)
- **react-konva 18.x:** Canvas annotation overlay — layered rendering of images + bboxes + masks + saliency heatmaps
- **Zustand 4.x + TanStack Query 5.x:** State management — Zustand for UI state, TQ with Tauri IPC adapter for async server state
- **PyTorch 2.3+ / ONNX Runtime 1.18+:** ML inference — PyTorch for .pt/.safetensors, ONNX Runtime for cross-platform ONNX execution
- **torchmetrics 1.4+ + pycocotools 2.0+:** Metrics — reference-quality implementations; never implement mAP from scratch
- **pytorch-grad-cam 1.5+ + captum 0.7+:** Interpretability — GradCAM/EigenCAM for CNNs; Integrated Gradients for deeper attribution
- **SQLite via sqlx (Rust) + aiosqlite (Python):** Persistence — zero-config, file-based, fully queryable; shared file between Rust and Python
- **uv:** Python packaging — 10-100x faster than pip, lockfile support, 2025 standard

### Expected Features

See `.planning/research/FEATURES.md` for full feature table with complexity ratings and competitive gap analysis.

**Must have (table stakes):**
- Standard metrics: mAP, IoU, accuracy, precision, recall, F1 — per-class and macro averages
- Confusion matrix with interactive drill-down (not a static image)
- Per-class performance breakdown (table + bar chart, sortable)
- Sample-level prediction viewer with ground truth vs. prediction overlay
- Worst predictions list (sort by loss/confidence/IoU error, click to inspect)
- Dataset loading: COCO JSON, Pascal VOC XML, ImageNet folder structure
- Model loading: ONNX, PyTorch .pt/.safetensors
- Inference execution with progress bar, ETA, and cancellation
- Inference latency measurement: warmup runs, mean/median/p95/p99
- Project and experiment organization (named runs, timestamps)
- Export results to CSV and JSON
- Cross-platform desktop (Windows, macOS, Linux via Tauri)
- CPU-only operation (ONNX Runtime CPU backend)
- Empty-state onboarding wizard for first-run friction

**Should have (competitive differentiators):**
- GradCAM / saliency map visualization with layer selection UI
- Model vs. model side-by-side comparison (metrics + image-level)
- Run vs. run delta view (same model, different checkpoints/hyperparams)
- HuggingFace Hub model pull (reduces friction dramatically)
- HuggingFace Datasets integration
- Quantization accuracy vs. latency tradeoff visualization (FP32/FP16/INT8 pareto)
- Conference-demo-ready dark-mode UI with image-first layout
- Fully local — zero telemetry, zero cloud accounts

**Defer to v2+:**
- Failure clustering via embedding-based error analysis (high complexity, requires UMAP/t-SNE + clustering infrastructure)
- Attention map visualization for ViT/transformer models (high complexity, niche until transformer user base grows)
- Dataset variation / distribution shift comparison (requires dataset pairing UI)
- Custom model and dataset adapter plugin API (needs core to stabilize first)
- Batch size sensitivity sweep
- Edge deployment suitability report card
- Segmentation-specific metrics beyond IoU (Dice, boundary IoU)
- Video model support (completely different data model and metrics)

**Anti-features — do not build:**
- Cloud sync, model registry, user accounts — contradicts local-first thesis
- Real-time training monitoring — TensorBoard's domain; different architecture required
- Annotation / labeling tools — Label Studio and CVAT solve this; dilutes focus
- Model training / fine-tuning — different problem domain; undermines credibility if done poorly

### Architecture Approach

VisionForge uses a hard-separated three-tier architecture where each tier has exclusive responsibilities and communicates only with its adjacent tier. React never touches the file system or ML libraries. Rust orchestrates but never computes ML metrics. Python computes everything ML but never writes to SQLite and never emits events directly to the frontend. The IPC pattern between React and Rust uses Tauri's `invoke()` command system for request/response and `listen()` for streaming events. The IPC between Rust and Python uses FastAPI on a random localhost port with Server-Sent Events for streaming — chosen over stdio (fragile for large payloads) and gRPC (complex setup) because it is cross-platform, debuggable with curl, and has first-class FastAPI support. Python announces its port on startup via stdout; Rust stores it and uses it for all subsequent calls.

**Major components:**
1. **React Frontend** — All UI rendering, user interaction, data presentation. No ML logic, no direct file I/O. Sub-components: Project Shell, Dashboard, Model Registry Panel, Dataset Registry Panel, Benchmark Wizard, Run Monitor, Results Viewer, Visualization Layer, Comparison View, Error Analysis View, Interpretability View, Profiling View.
2. **Rust/Tauri Core** — Orchestration, security boundary, persistent storage (SQLite), Python process lifecycle, file-system access and validation. Never does ML computation. Exposes `#[tauri::command]` handlers to frontend; communicates with Python via HTTP.
3. **Python Sidecar (FastAPI)** — All ML computation: model loading (PT/ONNX/HF), inference, metrics, profiling, GradCAM, quantization analysis. Stateless with respect to persistence — returns results to Rust, which writes to SQLite. Single persistent process, launched at app startup, terminated gracefully at shutdown.
4. **Storage Layer** — SQLite (structured: projects, runs, metrics, sample results, comparisons) + file system (images referenced by path, generated heatmap PNGs, exported artifacts). Images never pass through Python or SQLite; served directly to WebView via Tauri asset protocol.

**Key patterns:**
- Lazy dataset iteration (Python generators, never load full dataset into memory)
- Model caching in Python sidecar (LRU cache, evict on model switch)
- Async Tauri commands (`#[tauri::command] async fn`) that return a `job_id` immediately and stream progress via Tauri events
- Rust as security boundary (validate all file paths from frontend before passing to Python)
- Cursor-based pagination for all result table queries (never return 10K+ rows at once)

### Critical Pitfalls

See `.planning/research/PITFALLS.md` for full detail on 17 identified pitfalls with phase-specific warnings.

1. **Blocking IPC design** — Modeling Rust-to-Python as synchronous request/response causes unresponsive UI and requires full rewrite to add streaming. Prevention: define event-streaming protocol in Phase 1 with `progress | result | error | log` envelope; every long-running operation must be event-driven from day one.

2. **Freezing PyTorch with PyInstaller** — PyTorch dynamically loads CUDA kernels at runtime; frozen executables fail on clean machines. Prevention: decide on Python distribution strategy in Phase 1 — either bundled Python interpreter with wheels installed on first run, or user-managed venv with a setup wizard.

3. **Implementing mAP from scratch** — Subtle definition differences (COCO 101-point vs. VOC 11-point interpolation, duplicate GT box matching) cause results that diverge from published benchmarks. Prevention: use torchmetrics.detection.MeanAveragePrecision and pycocotools exclusively; write regression tests against known ground truth before any UI is built on top of metrics.

4. **Orphaned sidecar processes** — Python process and its DataLoader workers survive app close, leaking GPU memory and holding file locks on Windows. Prevention: implement heartbeat + graceful shutdown handshake in Phase 1; kill process group on Unix; use Windows job objects to bind workers to parent.

5. **No cancellation path** — Users cannot stop a 30-60 minute benchmark run; force-kill triggers orphan process pitfall and loses all partial results. Prevention: design `cancel` message into IPC protocol in Phase 1; check cancellation event between batches (not mid-batch) in Python inference loop.

---

## Implications for Roadmap

The architecture research defines a clear 7-phase build order where each phase unblocks the next. The feature research confirms the MVP scope (15 features across phases 1-4). The pitfalls research adds hard constraints: 5 critical pitfalls must all be addressed in Phases 1-2 or they become structural debt. The phase ordering below matches the architecture research's suggested build order with pitfall mitigations integrated.

### Phase 1: Foundation — Shell, IPC, and Sidecar Lifecycle

**Rationale:** Every subsequent phase depends on a working Tauri shell, a Python sidecar that can be spawned and killed cleanly, and an IPC protocol that supports streaming. This is the highest-risk phase because wrong decisions here require rewriting everything above it. All 5 critical pitfalls have roots here.

**Delivers:**
- Tauri project scaffold (Rust + React + Vite) running on all 3 platforms
- Python sidecar spawn, port negotiation, health-check, heartbeat, and graceful shutdown
- Event-streaming IPC protocol: `{ type, job_id, payload }` envelope with progress/complete/error/cancel message types
- SQLite schema initialized (projects table; migration versioning in place from day one)
- Ping/pong command proving the full invoke() → Rust → Python HTTP → SSE → Tauri event → React listen() stack
- CI running on Windows, macOS, and Linux
- CONTRIBUTING.md with dev setup instructions and `--no-gpu` sidecar mode

**Avoids:** Pitfall 1 (blocking IPC), Pitfall 2 (PyTorch freeze — decide distribution strategy), Pitfall 4 (orphaned processes), Pitfall 12 (broken DX)

**Research flag:** Verify exact Tauri v2 sidecar spawn API in `tauri-plugin-shell` — may differ from v1 patterns in training data.

---

### Phase 2: Model and Dataset Registry

**Rationale:** Model loading and dataset loading are the entry points for all downstream features. They are independent of each other but both must be complete before Phase 3 (inference). ONNX shape validation, bounding box format canonicalization, and HuggingFace download handling must be solved here before metrics are built on top.

**Delivers:**
- Model loading: ONNX (with input shape inspection and static-shape warnings), PyTorch .pt/.safetensors, HuggingFace Hub pull with progress events
- Dataset loading: COCO JSON, Pascal VOC XML, ImageNet folder structure — all lazy (metadata only at load time, images on demand)
- SQLite tables: models, datasets
- Model Registry Panel + Dataset Registry Panel UI
- Canonical internal bounding box format (XYXY absolute pixels) with converter unit tests for all input formats
- File system watcher for directory monitoring
- Schema version field on all stored artifacts; migration framework in place

**Uses:** react-konva for image preview, TanStack Table for registry lists, HuggingFace hub Python API with background-thread download, ONNX Runtime InferenceSession.get_inputs() for shape inspection

**Avoids:** Pitfall 7 (eager dataset loading), Pitfall 9 (ONNX static shape), Pitfall 13 (bbox format mismatch), Pitfall 14 (blocking HF downloads), Pitfall 16 (schema migration breakage)

---

### Phase 3: Benchmark Execution and Core Results

**Rationale:** This is the product's core loop — load model + dataset, run inference, compute metrics, view results. All table-stakes features are completed here. Metrics must be correct before the UI is built on top of them. Cancellation must be designed before the first benchmark runs are implemented.

**Delivers:**
- Batch inference runner with lazy dataset iteration, configurable batch size, GPU/CPU/MPS device selection
- Standard metrics: mAP (COCO-compatible via torchmetrics + pycocotools), IoU, accuracy, precision, recall, F1 — per-class and macro
- Inference latency: warmup runs excluded, mean/median/p95/p99, device/batch size/resolution recorded
- SSE streaming progress protocol; cancellation via cancel message + per-batch check
- SQLite tables: benchmark_runs, run_metrics, sample_results (paginated, cursor-based queries)
- Benchmark Wizard UI + Run Monitor with live progress
- Results Viewer: per-class metrics table (TanStack Table), bar chart breakdown (Recharts)
- Worst predictions list (sort by IoU/score/loss)
- Confusion matrix (interactive via Visx heatmap)
- Sample-level prediction viewer with ground truth + prediction overlay (react-konva)
- Project/experiment organization
- Export results to CSV and JSON

**Avoids:** Pitfall 1 (blocking IPC — cancel and streaming required), Pitfall 3 (mAP from scratch — use torchmetrics), Pitfall 5 (no cancellation), Pitfall 6 (OOM errors not surfaced), Pitfall 10 (non-deterministic results — seed all RNG), Pitfall 11 (IPC payload size — paginate, never return 10K+ rows inline)

**Research flag:** Verify torch.backends.cudnn.deterministic interaction with ONNX Runtime evaluation runs. Verify cursor-based SQLite pagination query performance at 1M sample_results rows.

---

### Phase 4: Comparison and Model-vs-Model Analysis

**Rationale:** Run comparison and model-vs-model comparison are high-value differentiators that require completed benchmark runs from Phase 3. They share infrastructure (comparison queries, delta computation) and belong in the same phase. HuggingFace Datasets integration added here to enable instant access to standard benchmarks.

**Delivers:**
- Model vs. model side-by-side comparison: metrics diff table + same-image prediction viewer showing both models simultaneously
- Run vs. run delta view: metrics diff, per-sample disagreement highlighting
- SQLite table: comparisons
- Comparison View UI (side-by-side layout)
- HuggingFace Datasets integration (dataset loader adapter for HF datasets library)
- Empty-state onboarding wizard (final integration now that all major flows exist)

**Avoids:** Pitfall 15 (different preprocessing per model — display preprocessing params in comparison view and warn on mismatch)

---

### Phase 5: Interpretability — GradCAM and Saliency

**Rationale:** GradCAM requires gradient access to the PyTorch model (ONNX models need special handling), architecture-aware layer detection, and an artifact storage pattern for heatmap PNGs. This is complex enough to warrant its own phase but can partially overlap with Phase 4.

**Delivers:**
- GradCAM engine using pytorch-grad-cam: GradCAM, GradCAM++, EigenCAM with automatic target layer suggestion based on model architecture inspection
- Architecture-aware layer selection UI (tree view of model modules)
- ViT/transformer detection with appropriate CAM variant routing (EigenCAM or EigenGradCAM)
- Saliency output validation (warn if >95% values are near zero — indicates wrong layer target)
- Artifact storage pattern: heatmap PNGs saved to project /artifacts/ directory, paths referenced in SQLite
- Interpretability View with Konva-based heatmap overlay renderer (semi-transparent heatmap over image)
- Integrated Gradients via captum for deeper attribution (batch mode, slower)

**Avoids:** Pitfall 8 (GradCAM wrong layer — architecture detection + output validation)

**Research flag:** Verify pytorch-grad-cam compatibility with React 19 / Tauri 2.x asset protocol for PNG artifact delivery. Verify captum 0.7+ API for Integrated Gradients with PyTorch 2.3+.

---

### Phase 6: Operational Profiling

**Rationale:** Profiling (latency, throughput, quantization comparison) is a major differentiator but depends on Phase 3's inference infrastructure and shares no critical path with Phase 5 — the two can run concurrently if team size allows. Quantization analysis requires ONNX export, so PyTorch-only models need a conversion step.

**Delivers:**
- Standardized profiling protocol: 3 warmup batches, 10 measurement batches, report mean ± std with full context (device, batch size, resolution, versions)
- Memory profiling: torch.cuda.memory_stats, tracemalloc, psutil for CPU RAM
- ONNX quantization export (FP32 → FP16 → INT8) with accuracy/latency/memory tradeoff visualization
- Batch size sensitivity sweep
- SQLite table: profiling_results (with all context columns)
- Profiling View: latency distribution charts (Recharts), accuracy-vs-latency pareto scatter plot (Visx)

**Avoids:** Pitfall 6 (OOM errors — query VRAM before load, warn at 80%), Pitfall 17 (misleading throughput — store all context with every measurement)

**Research flag:** Verify ONNX Runtime quantization Python API (onnxruntime.quantization module) against current docs — API has evolved. Verify pynvml / nvidia-ml-py package name consistency across platforms.

---

### Phase 7: Polish, Dashboard, and Release Readiness

**Rationale:** Final integration and quality phase. Every feature exists; now make them discoverable, fast, and visually excellent. Performance audit and startup time optimization are important for "conference demo" credibility.

**Delivers:**
- Dashboard: project overview, recent runs, quick stats, entry points
- Report export: PDF/HTML with charts and metrics summary
- UI polish pass: dark mode completeness, image-first layout, smooth transitions, consistent Tailwind/shadcn design language
- Performance audit: startup time target (<2s cold start), large dataset handling (100K image dataset), SQLite query profiling
- Cross-platform packaging: Tauri bundle for Windows (.msi), macOS (.dmg), Linux (.AppImage/.deb)
- First-run experience validation: full onboarding wizard flow end-to-end

---

### Phase Ordering Rationale

- **Phases 1-2 are prerequisite to everything:** IPC foundation and data registry are the load-bearing infrastructure; no inference, metrics, or visualization can work without them.
- **Phase 3 delivers the complete MVP value loop:** A user can load a model, run inference, view metrics, inspect failures. Phases 4-7 add value on top of a working core.
- **Phases 4 and 5 can partially overlap:** Comparison UI and GradCAM share no code; a two-person team can parallelize them after Phase 3 completes.
- **Phase 6 can begin after Phase 3:** Profiling uses the same inference infrastructure; it does not depend on comparison or interpretability.
- **Phase 7 is always last:** Polish requires all features to be feature-complete; dashboard content depends on all result types existing.
- **Pitfall mitigation drives phase constraints more than feature grouping:** The reason IPC streaming, cancellation, orphan process handling, and schema migration are all Phase 1-2 concerns is that retrofitting them after later phases are built is disproportionately expensive.

### Research Flags

Phases needing deeper research during planning (verify before implementation):

- **Phase 1:** Exact Tauri v2 sidecar spawn API (`tauri-plugin-shell` v2) — training data reflects v1 patterns; sidecar API changed between versions. Also verify `reqwest` SSE consumption in Rust (may need `eventsource-client` crate).
- **Phase 2:** HuggingFace `snapshot_download` and `hf_hub_download` API — HF Hub Python API changes frequently; verify current pattern before implementing the download manager.
- **Phase 3:** Verify `reqwest` async streaming body for SSE consumption in Rust; verify TanStack Query custom Tauri IPC adapter pattern; verify react-konva compatibility with React 19.
- **Phase 6:** ONNX Runtime quantization Python API (`onnxruntime.quantization`) — API has evolved significantly; check current docs before implementing the quantization analyzer.

Phases with well-established patterns (lighter research needed):

- **Phase 3 (metrics):** torchmetrics and pycocotools are extremely stable; their APIs are well-documented and unlikely to have changed.
- **Phase 5 (GradCAM):** pytorch-grad-cam is the clear standard; the layer targeting pattern is stable and well-documented.
- **Phase 7 (Tauri packaging):** Tauri's cross-platform build pipeline is well-documented and widely used; standard patterns apply.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM | Core choices (Tauri/React/PyTorch) are HIGH confidence. Specific versions (sqlx 0.7, react-konva React 19 compat, Tailwind v4 status) need verification against live registries before pinning. Web access was unavailable during research. |
| Features | MEDIUM | Table stakes and feature prioritization are HIGH confidence (stable domain knowledge). Competitor feature matrices (FiftyOne, W&B, MLflow current state) are MEDIUM — verify before using in marketing copy. |
| Architecture | MEDIUM-HIGH | Three-tier separation, Tauri IPC patterns, FastAPI SSE, SQLite ownership — all well-documented and stable. Specific Tauri v2 sidecar API details need live verification. |
| Pitfalls | MEDIUM-HIGH | PyTorch freeze failure modes, mAP correctness issues, GradCAM layer targeting, ONNX static shape handling — all HIGH confidence from stable documentation and well-known ecosystem patterns. Tauri IPC payload size limits are MEDIUM (WebView2 constraints vary). |

**Overall confidence: MEDIUM**

All research was conducted from training data (cutoff August 2025) without live web access. The technology choices are sound and the patterns are established, but specific version numbers and Tauri v2 API details must be verified against live sources before committing to dependency declarations.

### Gaps to Address

- **Tauri v2 sidecar API:** The exact `tauri-plugin-shell` v2 API for sidecar process spawning, stdout reading, and port negotiation must be verified against current Tauri docs/changelog before Phase 1 implementation begins. This is the single highest-priority gap.
- **react-konva React 19 compatibility:** React 19 compatibility issues have appeared with canvas libraries historically. Verify `react-konva` compatibility before adopting — may require a different version or workaround.
- **numpy 2.0 compatibility:** Hold at `numpy>=1.26,<2.0` until PyTorch/ONNX Runtime/torchvision all confirm numpy 2.x ABI compatibility. Check current status before creating pyproject.toml.
- **Tailwind v4 status:** Tailwind v4 was in alpha as of August 2025 and rewrites the config format. Pin to Tailwind 3.4.x; do not adopt v4 until it is confirmed stable.
- **Python distribution strategy:** The choice between bundled Python interpreter (complex build, best UX) vs. user-managed venv (simpler build, more user friction) must be decided in Phase 1 planning before any packaging work begins. This is a product and engineering decision with no single right answer.
- **Competitor feature verification:** FiftyOne, W&B, and MLflow competitive gap analysis is based on August 2025 training data. Reverify before using in positioning or roadmap justification.

---

## Sources

### Primary (HIGH confidence)
- PyTorch 2.x documentation — inference, GradCAM hooks, torch.profiler, deterministic evaluation settings
- ONNX Runtime documentation — inference, quantization, execution providers, input shape inspection
- torchmetrics documentation — MeanAveragePrecision COCO-compatible implementation
- pycocotools — COCO reference mAP implementation (stable standard)
- pytorch-grad-cam (Jacob Gildenblat) — GradCAM variants and architecture compatibility
- TanStack Table v8 documentation — headless data grid patterns
- Tauri 2.0 announcement (October 2024) — stable API confirmation
- FastAPI / Starlette SSE documentation — EventSourceResponse pattern
- SQLite documentation — WAL mode, cursor pagination patterns

### Secondary (MEDIUM confidence)
- Training data knowledge of Tauri v2 sidecar API (tauri-plugin-shell v2) — needs live verification
- Training data knowledge of FiftyOne, W&B, MLflow, TensorBoard feature sets as of August 2025 — needs reverification
- Training data knowledge of react-konva React 19 compatibility — needs live verification
- Community patterns for Zustand + TanStack Query in Tauri apps
- uv package manager documentation and adoption patterns as of mid-2025

### Tertiary (LOW confidence — verify before use)
- Specific version numbers for sqlx, tauri-plugin-shell, recharts, react-konva — check crates.io/npm before pinning
- Tauri IPC payload size limits on Windows/WebView2 — community reports, not official specification
- Tailwind v4 stable release status — was in alpha as of August 2025

---
*Research completed: 2026-02-18*
*Ready for roadmap: yes*
