# Technology Stack

**Project:** VisionForge
**Researched:** 2026-02-18
**Confidence Note:** WebSearch and WebFetch tools were unavailable during this research session.
All recommendations are drawn from training data (cutoff August 2025) with explicit confidence
levels. Verify pinned versions against npm/PyPI before committing to package.json / pyproject.toml.

---

## Recommended Stack

### Desktop Shell

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Tauri | 2.x (2.1+) | Desktop shell, IPC, file system, native menus | Smaller binary than Electron (~5 MB vs ~150 MB), Rust core eliminates Node.js overhead, V2 added mobile targets and a stable plugin API — we won't use mobile but the V2 plugin system is cleaner for IPC |
| Rust (stable) | 1.78+ | Tauri core, IPC handlers, sidecar process management | Required by Tauri; handles file I/O, subprocess spawning, and serialization without Python overhead |

**Confidence:** MEDIUM — Tauri 2.0 went stable in October 2024; 2.1 patch releases are likely by Feb 2026 but unverified. Check https://github.com/tauri-apps/tauri/releases.

---

### Frontend Framework

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| React | 19.x | UI component tree | Most ecosystem support for the data-vis and annotation libraries we need; team familiarity likely highest |
| TypeScript | 5.4+ | Type safety across frontend | Mandatory for a project this complex — IPC message types, metric result shapes, and annotation data structures need compile-time safety |
| Vite | 5.x | Dev server + build | Tauri's default frontend bundler; fast HMR, native ESM |
| TailwindCSS | 3.x | Utility-first styling | Fastest path to a "showpiece" UI; avoids component library lock-in for custom layouts |

**Confidence:** HIGH for React/TypeScript/Vite (Tauri scaffold defaults). MEDIUM for Tailwind (strong community choice but verify version — v4 alpha is in progress as of Aug 2025).

**Tailwind note:** Tailwind v4 rewrites the config format significantly. Stick with v3 (`3.4.x`) until v4 is stable to avoid churn in a greenfield project.

---

### UI Component Library

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| shadcn/ui | latest (not versioned, copy-paste) | Base components: dialogs, dropdowns, tables, forms | Not a dependency — components are copied into your repo and owned. Built on Radix UI primitives + Tailwind. Zero bundle bloat from unused components. Perfect for a "polished" desktop app that needs custom styling |
| Radix UI | 1.x | Accessible primitives (underlying shadcn) | Best-in-class accessibility, keyboard nav, focus management — pulled in transitively through shadcn |

**Do NOT use:** MUI (Material UI) — too opinionated and hard to override for a non-Material design. Ant Design — Chinese CDN dependencies, heavy bundle. Chakra UI — inferior Tailwind integration.

**Confidence:** HIGH — shadcn/ui is the dominant React component approach for custom-styled apps as of 2025.

---

### Charting / Data Visualization

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Recharts | 2.12+ | Line/bar/radar charts for benchmark metrics (accuracy curves, latency distributions, mAP by class) | Composable React components built on D3; easiest React integration; sufficient for 90% of benchmark charts |
| Visx (by Airbnb) | 3.x | Custom low-level charts where Recharts is too opinionated (e.g., confusion matrix heatmap, latency percentile plots) | D3 primitives wrapped as React components; full control without raw D3 complexity |

**Why not Plotly.js:** Heavy bundle (~3 MB), Python-first API surface that feels awkward in React, poor Tauri integration due to WebGL assumptions in some renderers.

**Why not Chart.js / react-chartjs-2:** Less composable than Recharts; harder to customize for ML-specific chart patterns (confusion matrices, PR curves, class distribution).

**Why not ECharts:** Apache ECharts is excellent but the React wrapper (`echarts-for-react`) lags behind ECharts releases; less TypeScript-native.

**Confusion matrix specific:** Build with Visx `@visx/heatmap` — this gives full color-scale control per cell, which Recharts cannot do cleanly.

**Confidence:** MEDIUM — Recharts 2.x is stable and widely used. Visx 3.x is actively maintained by Airbnb. Verify latest patch versions on npm before pinning.

---

### Data Grid (Benchmark Results Table)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| TanStack Table (React Table v8) | 8.x | Sortable/filterable benchmark results grid, model comparison table, per-class metrics | Headless — full control over rendering, works with Tailwind/shadcn. Handles 10K+ rows client-side with built-in virtualization hooks. The definitive React data grid primitive in 2025 |
| TanStack Virtual | 3.x | Row virtualization for large datasets | Companion to TanStack Table; needed when displaying per-image results (COCO val has 5K images) |

**Do NOT use:** AG Grid Community — non-commercial license restrictions complicate open-source distribution. react-data-grid — smaller ecosystem, less composable. MUI DataGrid — tied to MUI styling.

**Confidence:** HIGH — TanStack Table v8 is the standard headless grid solution. Confirmed production-grade as of Aug 2025.

---

### Image Display and Annotation Overlay

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Konva.js + react-konva | 9.x / 18.x | Canvas-based bounding box / segmentation mask overlay on images | HTML5 Canvas with React integration. Handles layered rendering (image + bbox layer + mask layer + label layer) efficiently. Supports drag handles for annotation editing if needed |
| fabric.js | — | **NOT recommended** | Heavier, more DOM-focused, poor React integration, harder to manage layers programmatically |

**Alternative worth evaluating:** OpenSeadragon for very large images (gigapixel pathology), but this is out of scope for standard vision model debugging images.

**GradCAM / saliency overlay:** Render as a semi-transparent canvas layer on top of the image using Konva. The heatmap data comes from Python sidecar as a float32 numpy array serialized to base64 PNG.

**Confidence:** MEDIUM — react-konva is the standard canvas-in-React choice. Verify it supports React 19 before adopting (React 18 compat issues have appeared with some canvas libs historically).

---

### State Management

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Zustand | 4.x | Global app state (current project, loaded models, active benchmark run, UI preferences) | Minimal boilerplate, works perfectly with React 19 concurrent features, no provider wrapping hell. Ideal for desktop app state where you don't need Redux's audit trail |
| TanStack Query (React Query) | 5.x | Async state for IPC calls to Rust backend (model loading, benchmark runs, metric fetching) | Caching, background refetch, loading/error states — all the patterns you'd build by hand for IPC result management. Pair with a custom Tauri IPC adapter |

**Do NOT use:** Redux Toolkit — overkill for a single-user desktop app. MobX — complexity without benefit here. Jotai — fine alternative to Zustand but smaller ecosystem for this use case.

**Confidence:** HIGH — Zustand + TanStack Query is the dominant 2025 React state pattern for complex data-fetching apps.

---

### Tauri IPC Patterns

| Pattern | Use Case | Implementation |
|---------|----------|----------------|
| Commands (`invoke`) | Request/response: load model, run single inference, get metrics | `@tauri-apps/api/core` `invoke()` on frontend; `#[tauri::command]` on Rust side |
| Events (`emit`/`listen`) | Streaming: progress updates during benchmark runs, live latency metrics | `@tauri-apps/api/event` `listen()` — Rust emits `benchmark_progress` events with partial results |
| Sidecar via `tauri-plugin-shell` | Python sidecar process lifecycle | Rust spawns Python sidecar, communicates via stdin/stdout JSON-lines or local Unix socket |

**IPC serialization:** Use `serde_json` on Rust side, plain JSON on TypeScript side. Define shared type schemas in a `types/` directory and validate with Zod on the frontend.

**Zod:** `5.x` — runtime validation of IPC payloads from Rust. Prevents type drift between Rust structs and TypeScript interfaces.

**Python sidecar communication:** Prefer `stdin/stdout` JSON-lines over HTTP localhost for simplicity and no port conflict risk. For streaming large tensors (saliency maps, feature maps), use memory-mapped files or base64-encoded binary in JSON messages.

**Confidence:** HIGH for invoke/events patterns (Tauri 2.x stable API). MEDIUM for sidecar IPC design — JSON-lines is the common pattern but verify `tauri-plugin-shell` v2 API for sidecar spawning.

---

### Python ML Backend (Sidecar)

#### Package Management

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| uv | 0.4+ | Python package management and virtual environment | 10-100x faster than pip, lockfile support, PEP 517 compliant. The 2025 standard for serious Python projects. NOT Poetry (slower, complex) |
| pyproject.toml | — | Dependency declaration | PEP 621 standard; works with uv |

**Confidence:** HIGH — uv became the dominant Python package manager in 2024-2025.

#### ML Core

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| PyTorch | 2.3+ | Model loading, inference, gradient computation for GradCAM | Dominant framework; `.pt` and `.safetensors` native support; `torch.compile()` for optional inference acceleration |
| torchvision | 0.18+ | Image transforms, standard model architectures, dataset utilities | Companion to PyTorch; built-in ImageNet preprocessing pipelines |
| ONNX Runtime | 1.18+ | ONNX model inference and profiling | Microsoft-maintained; best cross-platform ONNX execution; supports CUDA EP, CoreML EP, DirectML EP for GPU acceleration per-platform |
| safetensors | 0.4+ | Load `.safetensors` format | HuggingFace format; faster and safer than pickle-based `.pt`; growing standard |
| Pillow | 10.x | Image loading / conversion | Standard image I/O; PIL API is universal |
| numpy | 1.26+ / 2.0+ | Array operations, metric computation | Foundational; verify numpy 2.0 compatibility with all other deps before adopting (breaking ABI changes) |
| opencv-python-headless | 4.9+ | Image processing (resize, crop, color conversion) | `headless` variant avoids Qt/GTK GUI dependencies that conflict with desktop app |

**numpy 2.0 warning:** numpy 2.0 introduced ABI breaks. Many packages required updates. Use `numpy>=1.26,<2.0` until the full dep tree is confirmed compatible, then migrate to 2.x.

**Confidence:** HIGH for PyTorch/torchvision/ONNX Runtime versions — all stable and current as of Aug 2025. MEDIUM for numpy 2.0 compatibility note — verify current status.

#### Evaluation Metrics

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| torchmetrics | 1.4+ | mAP, IoU, accuracy, precision, recall, F1, confusion matrix — all GPU-aware | Built by Lightning AI; the standard metrics library for PyTorch projects; handles batching, device placement, and metric accumulation correctly |
| pycocotools | 2.0+ | COCO-standard mAP evaluation (the reference implementation) | Required for COCO benchmark comparison parity — competitions use this exact code. Use alongside torchmetrics, not instead of it |

**Do NOT implement metrics from scratch:** Floating point accumulation errors in naive metric implementations cause results that differ from published benchmarks. Use torchmetrics as the ground truth.

**Confidence:** HIGH — torchmetrics is the standard; pycocotools is the COCO reference.

#### Interpretability / Explainability

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| grad-cam (`pytorch-grad-cam`) | 1.5+ | GradCAM, GradCAM++, EigenCAM, ScoreCAM for CNN and ViT models | The Jacob Gildenblat library; most complete implementation of CAM variants; supports ViT attention rollout; actively maintained |
| captum | 0.7+ | Integrated Gradients, SHAP, feature attribution for deeper interpretability | Meta's PyTorch interpretability library; more comprehensive than grad-cam for non-spatial attribution |

**Use `pytorch-grad-cam` for:** Visual overlays (GradCAM heatmaps on images) — user-visible, real-time.
**Use `captum` for:** Deeper attribution reports (Integrated Gradients per-class) — slower, batch mode.

**Confidence:** HIGH — both libraries are production-grade as of Aug 2025.

#### Profiling

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| torch.profiler | (built-in PyTorch) | Inference latency, FLOP counting, memory profiling for PyTorch models | Built into PyTorch 2.x; no extra dep; ChromeTrace output format |
| onnxruntime profiling | (built-in ORT) | Node-level profiling for ONNX models | ORT has built-in JSON profiling — enable with `sess_options.enable_profiling = True` |
| psutil | 5.9+ | CPU/RAM usage sampling during benchmark runs | Lightweight, cross-platform system metrics |
| pynvml | (via nvidia-ml-py) | GPU memory and utilization sampling on CUDA systems | NVIDIA Management Library Python bindings; skip on non-NVIDIA systems |

**Confidence:** MEDIUM — psutil and torch.profiler are stable. pynvml version naming is inconsistent (use `nvidia-ml-py` package name on PyPI).

#### Dataset Handling

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| HuggingFace datasets | 2.20+ | Load datasets from HF Hub + COCO/VOC/ImageNet adapters | Unified API for dataset loading; caching built-in; Arrow-backed for fast iteration |
| HuggingFace hub | 0.23+ | Model download from HF Hub with caching | `hf_hub_download` for individual files; handles authentication, resumable downloads |
| pycocotools | 2.0+ | Parse COCO JSON annotations | Reference implementation; use for ground truth loading, not just metric computation |

**Confidence:** HIGH — HF datasets/hub are the 2025 standard for ML dataset access.

#### Python Sidecar Architecture

```
Frontend (React/TS)
    ↓ tauri invoke / events
Rust Core (Tauri)
    ↓ stdin/stdout JSON-lines
Python Sidecar (visionforge-sidecar)
    ├── inference/
    │   ├── pytorch_runner.py
    │   └── onnx_runner.py
    ├── metrics/
    │   ├── classification.py
    │   ├── detection.py
    │   └── segmentation.py
    ├── interpretability/
    │   ├── gradcam.py
    │   └── attribution.py
    ├── profiling/
    │   └── profiler.py
    └── datasets/
        ├── coco_adapter.py
        ├── voc_adapter.py
        └── hf_adapter.py
```

**Protocol:** Each message is a newline-delimited JSON object with a `type` field:
- `{"type": "run_inference", "model_id": "...", "image_path": "..."}` → request
- `{"type": "inference_result", "predictions": [...], "latency_ms": 42.3}` → response
- `{"type": "progress", "current": 50, "total": 5000}` → streaming update

**Confidence:** MEDIUM — JSON-lines IPC is established but the exact Tauri sidecar API for v2 should be verified against tauri-plugin-shell docs.

---

### Data Storage (Benchmark Results)

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| SQLite (via sqlx in Rust) | sqlx 0.7+ | Persistent storage for benchmark runs, metric results, model metadata, project state | File-based, zero-config, cross-platform. No server to manage. Perfect for local-first desktop apps. sqlx gives async Rust access with compile-time query checking |
| SQLite (via aiosqlite in Python) | aiosqlite 0.20+ | Read/write benchmark results from Python sidecar | Same SQLite file; Python writes results, Rust reads and serves to frontend. Share the DB file path via IPC at startup |

**Schema design note:** Store raw per-image predictions as JSON blobs in SQLite (not normalized) for flexibility. Store aggregated metrics as typed columns for fast queries. Index on `(run_id, model_id, dataset_id)`.

**Do NOT use:** PostgreSQL/MySQL — requires a server process, defeats local-first. IndexedDB (browser storage) — inaccessible from Rust/Python, not suitable for large result sets. JSON files — no queryability for comparison workflows.

**File format for large arrays:** Benchmark runs produce large tensors (per-image feature maps, attention weights). Store these as `.npy` or `.safetensors` files on disk, with paths recorded in SQLite. Do NOT store binary blobs in SQLite — it degrades performance above ~100KB.

**Confidence:** HIGH for SQLite as the storage choice. MEDIUM for sqlx 0.7 version — verify current release on crates.io.

---

### Rust Dependencies (Cargo)

| Crate | Version | Purpose | Why |
|-------|---------|---------|-----|
| tauri | 2.x | Desktop framework | Core |
| tauri-plugin-shell | 2.x | Sidecar process management | Spawns Python sidecar |
| tauri-plugin-dialog | 2.x | Native file open/save dialogs | Model and dataset file pickers |
| tauri-plugin-fs | 2.x | File system access beyond Tauri defaults | Read local model files, write results |
| serde / serde_json | 1.x | JSON serialization for IPC | Standard; compile-time derived |
| sqlx | 0.7+ | Async SQLite access | Compile-time query checking; async-native |
| tokio | 1.x | Async runtime | Required by sqlx and Tauri |
| anyhow | 1.x | Error handling | Ergonomic error propagation in command handlers |
| tracing | 0.1+ | Structured logging | Rust-native; integrates with tracing-subscriber for file logs |

**Confidence:** HIGH for serde/tokio/anyhow (foundational Rust crates, very stable). MEDIUM for sqlx 0.7 and tauri plugin versions — verify on crates.io.

---

### Frontend Testing

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| Vitest | 1.x | Unit tests for utility functions, metric formatting, data transforms | Vite-native; fast; same config as the build |
| Testing Library (React) | 14.x | Component integration tests | Standard React component testing |
| Playwright | 1.44+ | End-to-end tests for critical workflows | Tauri supports Playwright via WebDriver; can test full Tauri app flows |

**Confidence:** MEDIUM — Tauri + Playwright E2E is documented but has setup complexity. Verify `tauri-driver` compatibility with Tauri 2.x before investing heavily in E2E tests.

---

### Python Testing

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| pytest | 8.x | Test runner | Standard |
| pytest-asyncio | 0.23+ | Async test support | If sidecar uses async I/O |
| hypothesis | 6.x | Property-based testing for metric computations | Catch edge cases in metric implementations (empty predictions, zero-area boxes) |

**Confidence:** HIGH — pytest ecosystem is stable.

---

### Development Tooling

| Technology | Version | Purpose | Why |
|------------|---------|---------|-----|
| ESLint | 9.x (flat config) | TypeScript linting | ESLint 9 uses flat config — use it from day one, not the legacy config |
| Prettier | 3.x | Code formatting | |
| Ruff | 0.4+ | Python linting + formatting | Replaces flake8 + isort + black in one fast tool; the 2025 Python linting standard |
| Clippy | (rustup component) | Rust linting | Built into the Rust toolchain |
| rustfmt | (rustup component) | Rust formatting | |
| cargo-watch | 0.6+ | Auto-rebuild Rust on change during dev | |

**Confidence:** HIGH for Ruff (dominant Python linter as of 2025). HIGH for ESLint 9 flat config direction. MEDIUM for cargo-watch version.

---

## Alternatives Considered

| Category | Recommended | Alternative | Why Not |
|----------|-------------|-------------|---------|
| Desktop shell | Tauri 2 | Electron | 10-30x larger bundle, Node.js runtime adds complexity, worse native feel |
| Desktop shell | Tauri 2 | Qt/PySide6 | No web ecosystem; Python GIL limits performance; harder to build polished modern UI |
| Charting | Recharts + Visx | Plotly.js | 3MB+ bundle, React integration is a wrapper not native, WebGL issues in Tauri |
| Charting | Recharts + Visx | Chart.js | Less composable, harder to customize confusion matrices and PR curves |
| Data grid | TanStack Table | AG Grid | Non-commercial license restrictions; incompatible with permissive open-source goal |
| Component lib | shadcn/ui | MUI | Too opinionated, hard to un-Material for custom design |
| State | Zustand + TQ | Redux Toolkit | Overkill for single-user desktop; more boilerplate than value |
| Storage | SQLite (sqlx) | JSON files | No queryability for comparison workflows |
| Storage | SQLite (sqlx) | PostgreSQL | Requires server process; defeats local-first |
| Python pkg mgmt | uv | Poetry | Slower, more complex dependency resolution |
| Python pkg mgmt | uv | conda | Heavy, poor pip compatibility, slow |
| ML metrics | torchmetrics | Custom impl | Floating point accumulation errors cause benchmark parity failures |
| Annotation canvas | react-konva | fabric.js | Poor React integration, harder layer management |
| IPC | JSON-lines stdin/stdout | HTTP localhost | Port conflicts, more setup, no benefit for sidecar pattern |

---

## Installation

### Rust / Tauri

```bash
# Install Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# Install Tauri CLI
cargo install tauri-cli --version "^2"

# Create Tauri project with React+TypeScript+Vite
npm create tauri-app@latest visionforge -- --template react-ts
```

### Frontend

```bash
# Core UI
npm install @tauri-apps/api @tauri-apps/plugin-shell @tauri-apps/plugin-dialog @tauri-apps/plugin-fs

# Styling
npm install tailwindcss @tailwindcss/typography
npm install -D autoprefixer postcss

# shadcn/ui (CLI-based, copies components)
npx shadcn-ui@latest init

# Charts
npm install recharts @visx/heatmap @visx/scale @visx/group @visx/tooltip

# Data grid
npm install @tanstack/react-table @tanstack/react-virtual

# Canvas / annotation
npm install konva react-konva

# State
npm install zustand @tanstack/react-query

# Validation
npm install zod

# Dev
npm install -D vitest @testing-library/react @testing-library/jest-dom playwright
npm install -D eslint prettier @typescript-eslint/parser @typescript-eslint/eslint-plugin
```

### Rust (Cargo.toml additions)

```toml
[dependencies]
tauri = { version = "2", features = ["protocol-asset"] }
tauri-plugin-shell = "2"
tauri-plugin-dialog = "2"
tauri-plugin-fs = "2"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
sqlx = { version = "0.7", features = ["sqlite", "runtime-tokio", "macros"] }
tokio = { version = "1", features = ["full"] }
anyhow = "1"
tracing = "0.1"
tracing-subscriber = { version = "0.3", features = ["env-filter"] }
```

### Python Sidecar (pyproject.toml)

```toml
[project]
name = "visionforge-sidecar"
version = "0.1.0"
requires-python = ">=3.11"
dependencies = [
    "torch>=2.3",
    "torchvision>=0.18",
    "onnxruntime>=1.18",       # CPU; use onnxruntime-gpu for CUDA
    "safetensors>=0.4",
    "pillow>=10.0",
    "numpy>=1.26,<2.0",        # Hold at 1.x until dep compat confirmed
    "opencv-python-headless>=4.9",
    "torchmetrics>=1.4",
    "pycocotools>=2.0",
    "pytorch-grad-cam>=1.5",
    "captum>=0.7",
    "datasets>=2.20",
    "huggingface-hub>=0.23",
    "aiosqlite>=0.20",
    "psutil>=5.9",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"
```

```bash
# Install uv, then install sidecar deps
pip install uv
uv venv
uv pip install -e .
```

---

## Version Pinning Strategy

1. **Rust crates:** Pin major version (`"2"`, `"1"`) in Cargo.toml; let Cargo.lock pin exact versions
2. **npm packages:** Pin minor version in package.json (`"^2.12.0"`); commit package-lock.json
3. **Python:** Pin minimum versions in pyproject.toml; use `uv lock` to generate uv.lock for reproducible installs
4. **numpy:** Hard cap at `<2.0` until full compatibility is verified with the dep tree

---

## Sources

- Tauri 2.0 announcement and docs: https://tauri.app/blog/tauri-2-0/ (October 2024)
- TanStack Table v8 docs: https://tanstack.com/table/v8
- torchmetrics docs: https://lightning.ai/docs/torchmetrics/stable/
- pytorch-grad-cam: https://github.com/jacobgil/pytorch-grad-cam
- captum: https://captum.ai/
- uv: https://github.com/astral-sh/uv
- Ruff: https://docs.astral.sh/ruff/
- shadcn/ui: https://ui.shadcn.com/

**IMPORTANT — Verify before pinning:**
- Tauri 2.x current patch: https://github.com/tauri-apps/tauri/releases
- sqlx current version: https://crates.io/crates/sqlx
- recharts current version: https://www.npmjs.com/package/recharts
- react-konva React 19 compatibility: https://www.npmjs.com/package/react-konva
- numpy 2.0 compat status with torch/onnxruntime: https://github.com/numpy/numpy/issues
- Tailwind v4 stable status: https://tailwindcss.com/blog

All URLs listed under Sources were not fetched during this session (tool access was restricted).
Confidence in specific version numbers is MEDIUM — drawn from training data cutoff August 2025.
