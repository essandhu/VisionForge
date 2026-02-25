# Roadmap: VisionForge

## Overview

VisionForge builds from the ground up in nine phases. The first three phases establish
the load-bearing infrastructure: a cross-platform Tauri shell, a streaming IPC sidecar
protocol, and the model/dataset registries that feed every downstream feature. Phase 4
delivers the complete core evaluation loop — load model, run inference, view metrics.
Phase 5 adds the error analysis and export capabilities that make results actionable.
Phases 6-8 layer in the three major differentiating capabilities: model comparison,
interpretability visualization, and operational profiling. Phase 9 integrates everything
into a polished, demo-ready application with a first-run wizard and conference-quality UI.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Foundation** - Tauri shell, Python sidecar lifecycle, streaming IPC protocol, and SQLite schema (completed 2026-02-19)
- [x] **Phase 2: Model Registry** - Load PyTorch, ONNX, SafeTensors, and HuggingFace Hub models with metadata inspection (UAT gap closure in progress) (completed 2026-02-19)
- [x] **Phase 3: Dataset Registry** - Load COCO, VOC, ImageNet, and HuggingFace Datasets with browse-before-run preview (UAT gap closure in progress) (completed 2026-02-20)
- [ ] **Phase 4: Benchmark Execution** - Run inference with progress/cancellation, compute standard metrics, view confusion matrix (UAT gap closure in progress)
- [ ] **Phase 5: Results and Error Analysis** - Worst predictions, sample-level inspection, per-class breakdown, and export
- [ ] **Phase 6: Comparison** - Model-vs-model and run-vs-run side-by-side comparison with dataset variation support
- [ ] **Phase 7: Interpretability** - GradCAM heatmaps, saliency maps, and overlay rendering on predictions
- [ ] **Phase 8: Operational Profiling** - Latency, memory, quantization comparison, batch sweep, and edge suitability report
- [ ] **Phase 9: UX and Polish** - Dashboard, first-run wizard, project organization, dark-mode UI, CPU-only validation

## Phase Details

### Phase 1: Foundation
**Goal**: The application launches reliably on all three platforms, the Python sidecar
starts and stops cleanly without resource leaks, and the full IPC stack is verified
end-to-end with streaming support.
**Depends on**: Nothing (first phase)
**Requirements**: FOUND-01, FOUND-02, FOUND-03, FOUND-04
**Success Criteria** (what must be TRUE):
  1. App opens on Windows, macOS, and Linux from a fresh install without errors
  2. Python sidecar starts automatically on app open and terminates cleanly on app close — no orphaned processes or GPU memory leaks
  3. A ping command flows from the React UI through Tauri IPC to the Python sidecar and returns a streamed response visible in the UI
  4. SQLite database initializes on first launch with schema migration versioning in place
  5. GPU is detected and reported in the UI; app falls back gracefully to CPU when no GPU is present
**Plans:** 7/7 plans complete

Plans:
- [x] 01-01-PLAN.md -- Tauri 2.x scaffold with React/TypeScript/Vite, Tailwind dark theme, SQLite database with WAL mode and migrations
- [x] 01-02-PLAN.md -- Python sidecar with FastAPI server, health/SSE endpoints, bootstrap script, GPU/hardware detection
- [x] 01-03-PLAN.md -- Rust sidecar lifecycle management, health polling, branded splashscreen, window transition
- [x] 01-04-PLAN.md -- Status dashboard UI, developer console, status bar, end-to-end verification checkpoint
- [x] 01-05-PLAN.md -- Gap closure: generate Tauri icon files to unblock Rust build
- [ ] 01-06-PLAN.md -- Gap closure: fix splashscreen path for Vite dev server, CORS origins, error handling
- [ ] 01-07-PLAN.md -- Gap closure: fix DB status response shape, install tauri-plugin-http

### Phase 2: Model Registry
**Goal**: Users can load any supported model format — local files or pulled from
HuggingFace Hub — and immediately see model metadata without running inference.
**Depends on**: Phase 1
**Requirements**: MODL-01, MODL-02, MODL-03, MODL-04, MODL-05
**Success Criteria** (what must be TRUE):
  1. User can open a .pt or .pth file from the filesystem and see it listed in the model registry
  2. User can open an .onnx file and see its input/output shapes and parameter count
  3. User can open a .safetensors file and see its architecture metadata
  4. User can search HuggingFace Hub, select a model, and watch it download with a progress bar — model is usable after download completes
  5. Model registry panel shows all loaded models with their format, architecture, and input/output shape metadata
**Plans:** 7/7 plans complete

Plans:
- [x] 02-01-PLAN.md -- Python model inspector (PyTorch/ONNX/SafeTensors), sidecar API, SQLite models table, Rust Tauri commands
- [x] 02-02-PLAN.md -- Dialog plugin, model registry sidebar panel, model cards with format badges, drag-drop loading
- [x] 02-03-PLAN.md -- Model detail view with format-aware metadata sections, expandable layer tree, name/tag editing
- [x] 02-04-PLAN.md -- HuggingFace Hub search, download with SSE progress streaming, paste-URL support
- [x] 02-05-PLAN.md -- Gap closure: fix react-resizable-panels v4 sizing (pixels vs percentages) in App.tsx
- [ ] 02-06-PLAN.md -- Gap closure: fix tag persistence (SQL bind mismatch) and drag-drop duplicate (StrictMode race)
- [ ] 02-07-PLAN.md -- Gap closure: fix HuggingFace file sizes (model_info endpoint) and download progress (tqdm TTY fix)

### Phase 3: Dataset Registry
**Goal**: Users can load any supported dataset format and browse sample images with
annotations before committing to a full evaluation run.
**Depends on**: Phase 1
**Requirements**: DATA-01, DATA-02, DATA-03, DATA-04, DATA-05
**Success Criteria** (what must be TRUE):
  1. User can load a COCO-format dataset directory (JSON + images) and see it listed in the dataset registry with sample count
  2. User can load a Pascal VOC dataset directory and see it listed with per-class sample counts
  3. User can load an ImageNet-style folder-structure dataset and see class names and image counts
  4. User can search and load a dataset from HuggingFace Datasets with a progress indicator
  5. User can browse dataset thumbnails with ground truth annotation overlays before running any evaluation
**Plans:** 9/9 plans complete

Plans:
- [x] 03-01-PLAN.md -- Python dataset inspector (COCO/VOC/ImageNet), sidecar API, SQLite datasets table, Rust Tauri commands
- [x] 03-02-PLAN.md -- Dataset registry UI with tabbed sidebar, dataset cards, folder picker + drag-drop loading
- [x] 03-03-PLAN.md -- Dataset browser with thumbnail grid, Canvas annotation overlays, class filtering, pagination
- [x] 03-04-PLAN.md -- HuggingFace Datasets Hub search, download with SSE progress, auto-registration
- [ ] 03-05-PLAN.md -- Gap closure: fix dataset ID mismatch (samples not loading) and HF download EventSource error handling
- [ ] 03-06-PLAN.md -- Gap closure: fix missing sample index in API response (thumbnails not loading) and VOC/ImageNet metadata keys
- [ ] 03-07-PLAN.md -- Gap closure: add HuggingFace Arrow cache format detection, parsing, and thumbnail serving
- [ ] 03-08-PLAN.md -- Gap closure: fix HF dataset duplicate in list and dataset selection not updating UI
- [ ] 03-09-PLAN.md -- Gap closure: fix sidecar SSE disconnect during HF download (heartbeat + sync inspect + retry reset)

### Phase 4: Benchmark Execution
**Goal**: Users can run a complete inference evaluation on a loaded model and dataset,
monitor progress in real time, cancel if needed, and view standard accuracy metrics
and an interactive confusion matrix when done.
**Depends on**: Phase 2, Phase 3
**Requirements**: BENCH-01, BENCH-02, BENCH-03, BENCH-04
**Success Criteria** (what must be TRUE):
  1. User can start a benchmark run by selecting a model and dataset — inference begins with a live progress bar showing batches completed, ETA, and samples/sec
  2. User can cancel a running benchmark at any time and see partial results preserved up to the cancellation point
  3. User can view mAP, IoU, accuracy, precision, recall, and F1 scores for a completed run
  4. User can view a per-class performance table sortable by any metric, with a bar chart breakdown
  5. User can click a cell in an interactive confusion matrix and see the samples responsible for that cell
**Plans:** 9 plans (8 complete + 1 UAT gap closure)

Plans:
- [x] 04-01-PLAN.md -- Backend infrastructure: runs SQLite migration, Rust Tauri commands, sidecar router, TypeScript types, npm/pip deps
- [x] 04-02-PLAN.md -- Inference engine: format-agnostic model loading, dataset iteration, torchmetrics computation, cancel token, SSE events
- [x] 04-03-PLAN.md -- Run setup + progress UI: model/dataset selection form, live progress dashboard, floating indicator, App.tsx benchmark tab
- [x] 04-04-PLAN.md -- Metrics results dashboard: run metadata header, metric stat cards, per-class sortable table + recharts bar chart
- [x] 04-05-PLAN.md -- Confusion matrix: react-konva interactive canvas, cell click drill-down panel, wiring into results view
- [x] 04-06-PLAN.md -- Gap closure: fix dataset_id wiring gap in runs.py (blocks all benchmark execution)
- [x] 04-07-PLAN.md -- UAT gap closure: fix _get_dataset_cache import, ImageFolder ann/ filter, cache-miss re-inspection
- [x] 04-08-PLAN.md -- UAT gap closure: add error-status useEffect in App.tsx so failed runs show correct status in history
- [ ] 04-09-PLAN.md -- UAT gap closure: fix benchmark navigation dead-end (+ New Run button, onViewResults handler, RunResultsView back button)

### Phase 5: Results and Error Analysis
**Goal**: Users can drill into benchmark results to find exactly which predictions failed,
inspect them at the sample level, and export results for external use.
**Depends on**: Phase 4
**Requirements**: BENCH-05, BENCH-06, BENCH-07
**Success Criteria** (what must be TRUE):
  1. User can view a sorted list of worst predictions ranked by confidence, loss, or IoU error — clickable to inspect each sample
  2. User can view any individual sample with its ground truth annotation and model prediction overlaid on the image simultaneously
  3. User can export benchmark results as a CSV file and as a JSON file from any completed run
**Plans**: TBD

Plans: TBD

### Phase 6: Comparison
**Goal**: Users can compare two models or two runs of the same model side by side — on
the same dataset and across dataset variations — to understand which performs better
and where differences emerge.
**Depends on**: Phase 4
**Requirements**: COMP-01, COMP-02, COMP-03
**Success Criteria** (what must be TRUE):
  1. User can select two models, pick a shared dataset, and view a side-by-side metrics diff table — clicking any sample shows both models' predictions on the same image
  2. User can select two runs of the same model (different checkpoints or hyperparameters) and view a delta view highlighting metric changes and per-sample disagreements
  3. User can select two versions of a dataset (different augmentations or distribution conditions) and see how a single model's metrics change across them
**Plans**: TBD

Plans: TBD

### Phase 7: Interpretability
**Goal**: Users can generate gradient-based explanation heatmaps for any prediction and
overlay them on the source image to understand what the model attended to.
**Depends on**: Phase 4
**Requirements**: INTP-01, INTP-02, INTP-03
**Success Criteria** (what must be TRUE):
  1. User can select a classification prediction and generate a GradCAM heatmap by choosing a target layer from the model's module tree
  2. User can generate a saliency map for a detection or segmentation prediction showing feature attribution across the input
  3. User can view any generated heatmap overlaid semi-transparently on the original image, with controls to adjust overlay opacity
**Plans**: TBD

Plans: TBD

### Phase 8: Operational Profiling
**Goal**: Users can measure how a model performs operationally — latency, memory, and
throughput — and understand accuracy/performance tradeoffs across quantization levels,
batch sizes, and deployment targets.
**Depends on**: Phase 4
**Requirements**: PROF-01, PROF-02, PROF-03, PROF-04, PROF-05
**Success Criteria** (what must be TRUE):
  1. User can run a latency profiling session and see mean, median, p95, and p99 inference latency with configurable warmup runs excluded from measurement
  2. User can view peak GPU memory and peak CPU RAM usage recorded during an inference profiling session
  3. User can compare model accuracy, latency, and memory side by side across FP32, FP16, and INT8 quantization levels on a pareto-style chart
  4. User can run a batch size sensitivity sweep and see throughput (images/sec) and memory charts for each batch size tested
  5. User can view an edge deployment suitability report showing parameter count, FLOPs, memory footprint, and latency summary for a model
**Plans**: TBD

Plans: TBD

### Phase 9: UX and Polish
**Goal**: Every feature is discoverable through a coherent project-based workspace with
a first-run wizard, a dashboard showing recent work, and a dark-mode UI that is
visually excellent enough to demo at a conference.
**Depends on**: Phase 5, Phase 6, Phase 7, Phase 8
**Requirements**: UX-01, UX-02, UX-03, UX-04, UX-05
**Success Criteria** (what must be TRUE):
  1. User sees a dashboard on launch showing recent projects, recent benchmark runs, and quick-access entry points to load a model or dataset
  2. First-time user with no existing data sees an empty state with a step-by-step wizard that walks through: load model, load dataset, run evaluation — completing it produces a real result
  3. User can create a named project and organize models, datasets, and runs inside it; switching projects shows only that project's data
  4. The entire application renders in a dark-mode theme with consistent image-first layout — every screen passes a visual polish review
  5. App completes a full benchmark run on CPU only (no GPU present) without errors or degraded functionality
**Plans**: TBD

Plans: TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 -> 8 -> 9

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation | 7/7 | Complete   | 2026-02-19 |
| 2. Model Registry | 7/7 | Complete   | 2026-02-19 |
| 3. Dataset Registry | 9/9 | Complete   | 2026-02-23 |
| 4. Benchmark Execution | 8/9 | In progress (UAT gap closure) | - |
| 5. Results and Error Analysis | 0/TBD | Not started | - |
| 6. Comparison | 0/TBD | Not started | - |
| 7. Interpretability | 0/TBD | Not started | - |
| 8. Operational Profiling | 0/TBD | Not started | - |
| 9. UX and Polish | 0/TBD | Not started | - |
