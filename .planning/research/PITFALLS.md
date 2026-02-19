# Domain Pitfalls: VisionForge

**Domain:** Vision model benchmarking / debugging desktop studio
**Researched:** 2026-02-18
**Confidence:** MEDIUM — based on training data through August 2025. Tool-access restrictions prevented live verification; flag items marked LOW for phase-specific confirmation.

---

## Critical Pitfalls

Mistakes that cause rewrites, data loss, or fundamental architectural dead-ends.

---

### Pitfall 1: Treating the Python Sidecar as a Simple Request/Response API

**What goes wrong:** Developers model the Rust-to-Python IPC channel as a synchronous HTTP-like interface — send a request, wait for a response. This works for fast calls but catastrophically blocks the UI thread during multi-minute benchmark runs. Engineers then bolt on polling or fake streaming after the fact, which requires re-architecting every command handler.

**Why it happens:** Tauri's `Command` API and sidecar stdin/stdout feel like a simple pipe. The temptation is to write `run_benchmark()` as one blocking call and wait for the JSON result.

**Consequences:** UI becomes unresponsive during inference. User cannot cancel jobs. Progress reporting requires a complete rewrite of the IPC layer. Rust side must be restructured to use async channels rather than blocking reads.

**Prevention:** Design the IPC protocol as a streaming event protocol from day one. Define a message envelope: `{ "event": "progress" | "result" | "error" | "log", "payload": {...} }`. The Python sidecar emits newline-delimited JSON to stdout; Rust reads via async `BufReader` and forwards events to the frontend via Tauri `emit()`. Every long-running operation must be event-driven, not response-driven.

**Detection (warning signs):**
- Your first Python command handler returns a single large JSON blob
- You have no `cancel` message in the IPC protocol
- Progress bars are computed in the frontend by guessing, not from backend events

**Phase:** Address in Phase 1 (IPC foundation). Retrofitting costs 2-3x the original implementation.

---

### Pitfall 2: Bundling PyTorch as a Frozen Python Executable

**What goes wrong:** Teams use PyInstaller or Nuitka to freeze the Python sidecar into a single executable to avoid "user must install Python." PyTorch with CUDA does not freeze cleanly — it dynamically loads CUDA kernels, `.so`/`.dll` files, and JIT-compiled extensions at runtime. The frozen app either crashes on CUDA operations or fails to find system CUDA libraries.

**Why it happens:** PyInstaller works fine for pure-Python CLI tools. Developers assume it will work for ML runtimes. It appears to work in testing (on the developer's machine where CUDA is installed system-wide) but fails on clean user machines.

**Consequences:** CUDA inference silently falls back to CPU with no error, or crashes entirely. Debugging frozen executables is extremely difficult — no tracebacks reach the user. macOS MPS (Metal Performance Shaders) has its own dynamic framework loading that similarly breaks in frozen contexts.

**Prevention:** Do not freeze PyTorch. Use one of two strategies instead:
1. **Embedded venv approach:** Ship a bundled Python interpreter (python-build-standalone) and install wheels into a bundled venv on first launch. Tauri's resource bundling can include the interpreter; wheels can be downloaded on first run or pre-bundled for offline use.
2. **User-managed Python approach:** Detect a system Python, create a managed venv in the app data directory on first run, install pinned requirements. Show a setup wizard in the UI for first-run configuration.

Strategy 2 is simpler to ship but adds UX friction. Strategy 1 is the correct long-term approach but adds significant build pipeline complexity.

**Detection (warning signs):**
- Your CI builds a frozen executable and only tests it on a machine with CUDA already installed
- You are using `--hidden-import torch` in a PyInstaller spec
- Your app works in dev but fails on a coworker's clean machine

**Phase:** Address in Phase 1 (project foundation / build pipeline). Cannot be deferred — it affects every subsequent phase.

---

### Pitfall 3: mAP Computed Incorrectly for Object Detection

**What goes wrong:** The team implements mAP from scratch (or copies a Stack Overflow snippet) that gives plausible-looking numbers. The implementation handles the "happy path" (single IoU threshold, single class) but silently produces wrong results for multi-class, COCO-style mAP@[.5:.95], or when ground truth boxes are duplicated across images.

**Why it happens:** mAP has several subtly incompatible definitions. COCO mAP and Pascal VOC mAP use different interpolation methods (101-point vs. 11-point vs. all-point). Matching predictions to ground truth requires careful handling of duplicate detections — a common mistake is allowing the same GT box to be matched by two predictions (inflating recall).

**Consequences:** Users report "my model gets 52 mAP in VisionForge but 48 mAP in the COCO eval server." Trust in the tool collapses. Fixing metric computation after users have built benchmarks on top of it breaks reproducibility.

**Prevention:** Do not implement mAP from scratch. Use `torchmetrics.detection.MeanAveragePrecision` (PyTorch ecosystem, actively maintained, COCO-compatible) or `pycocotools` (the reference implementation). Document exactly which mAP variant is computed (COCO 2017, VOC 2012, etc.) in the UI. Show the IoU threshold(s) used in every result display.

**Detection (warning signs):**
- Your metric code is in a file called `metrics.py` with no external dependency on a metrics library
- You have no test that compares your mAP output against COCO eval server ground truth
- Your mAP implementation handles `len(predictions) == 0` with a special case that returns 0 — this is correct, but if it's your only edge case test, you are missing dozens of others

**Phase:** Address in Phase 2 (core benchmarking). Write a regression test suite for metric correctness before any UI is built on top of metrics.

---

### Pitfall 4: Sidecar Process Lifecycle Not Managed by the Rust Host

**What goes wrong:** The Python sidecar is launched but never explicitly stopped. On app close, the Python process becomes an orphan — consuming GPU memory, holding model weights in VRAM, and sometimes keeping file locks on dataset files. On Windows, orphaned processes block subsequent app launches from loading the same model files.

**Why it happens:** Tauri's sidecar management API handles launch but process teardown on app exit is not automatic if the sidecar misbehaves. If the Python process spawns child workers (e.g., PyTorch DataLoader workers), these are not children of the sidecar in the OS process tree and survive even if the sidecar is killed.

**Consequences:** GPU memory leaks between sessions. Windows users report "file in use" errors on reopening. macOS Activity Monitor shows zombie Python processes accumulating. Users with 8 GB VRAM lose capacity to other processes.

**Prevention:**
- Register a Tauri `on_window_event` or shutdown hook that sends a `{ "event": "shutdown" }` message to the sidecar before terminating it.
- Python sidecar must handle this message: flush state, call `torch.cuda.empty_cache()`, and exit cleanly.
- Use a process group (on Unix: `os.setpgrp()` at sidecar start; kill the group on shutdown) to catch DataLoader workers.
- On Windows, use a named event or job object to bind worker processes to the parent.
- Implement a heartbeat: the Rust host pings the sidecar every 5s; if the frontend closes without a clean shutdown (crash), the sidecar detects missed heartbeats and self-terminates.

**Detection (warning signs):**
- Running `ps aux | grep python` after closing the app shows processes still running
- Your CI never runs a "clean shutdown" test
- GPU memory is not released between benchmark runs in the same session

**Phase:** Address in Phase 1 (IPC and process lifecycle). Critical for Windows correctness.

---

### Pitfall 5: No Cancellation Path for Long-Running Operations

**What goes wrong:** Benchmark runs on large datasets (10K+ images) take 30-60 minutes. Users have no way to cancel a run that is taking longer than expected or that was started with wrong settings. The only option becomes force-killing the app, which triggers Pitfall 4 (orphaned processes) and loses all partial results.

**Why it happens:** Cancellation requires threading through a cancellation token from the frontend all the way into Python inference loops. Teams defer this as "nice to have" but it becomes critical the first time a user runs a benchmark on the wrong dataset.

**Consequences:** Poor UX that undermines trust. Force-kills leave corrupted partial result files. Users cannot experiment iteratively.

**Prevention:**
- Define a `cancel` message in the IPC protocol from the start.
- Python sidecar checks a `threading.Event` (or `asyncio.Event`) between batches. Do not check mid-batch — check at batch boundaries for clean cancellation.
- Return partial results on cancellation with a `{ "status": "cancelled", "completed_batches": N, "total_batches": M }` envelope.
- Store partial results to disk; let the user decide whether to save or discard.

**Detection (warning signs):**
- The `cancel` message is not in your IPC protocol specification
- Your Python inference loop is a single `for batch in dataloader:` with no interruption point
- No button exists in the UI to stop a running benchmark

**Phase:** Address in Phase 2 (core benchmarking). Must be designed before the first benchmark runs are implemented.

---

## Moderate Pitfalls

Mistakes that cause significant rework or user pain, but not fundamental architectural failure.

---

### Pitfall 6: CUDA / MPS Detection Done Once at Startup

**What goes wrong:** GPU availability is checked once at app startup (`torch.cuda.is_available()`) and cached. If the user later connects an external GPU, changes their CUDA driver, or moves to a different machine profile, the app reports stale availability. Worse, the startup check may take 2-5 seconds on first CUDA initialization, making the app feel slow to launch.

**Prevention:**
- Detect GPU availability lazily (on first inference request) rather than eagerly at startup.
- Expose a "Refresh GPU status" button in settings.
- Catch `RuntimeError: CUDA out of memory` and `torch.cuda.OutOfMemoryError` specifically — surface them as user-actionable errors ("reduce batch size" or "switch to CPU") rather than stack traces.
- On macOS, check `torch.backends.mps.is_available()` AND `torch.backends.mps.is_built()` — both must be true. MPS requires macOS 12.3+ and an M-series chip.
- Never assume CUDA availability means a specific VRAM amount. Query `torch.cuda.get_device_properties(0).total_memory` and warn if models exceed 80% of available VRAM.

**Detection (warning signs):**
- App startup takes >3 seconds on a machine without CUDA
- GPU status is shown in a static header that never updates
- OOM errors surface as unhandled exceptions rather than structured error messages

**Phase:** Address in Phase 2 (inference backend setup).

---

### Pitfall 7: Dataset Loading Reads Everything into Memory

**What goes wrong:** To make "any dataset" work, developers load the entire dataset into a Python list or dict at startup — image paths, annotations, and sometimes decoded images. This works for datasets up to ~1K images. At 10K-100K images (a normal COCO-scale dataset), startup takes minutes and RAM usage hits 16+ GB.

**Prevention:**
- Use lazy loading: only load annotation metadata at startup (file paths + labels). Decode images on demand per batch.
- Use PyTorch `IterableDataset` for streaming, not `Dataset` with a full `__len__`.
- For COCO-format datasets, use `pycocotools.coco.COCO` which indexes annotations without loading images. Do not re-implement COCO parsing.
- Implement pagination in the UI: never send >500 items to the frontend in a single IPC message. Use cursor-based pagination for result lists.
- Profile memory usage with `tracemalloc` during dataset loading in development; set a target of <100 MB for metadata of a 100K image dataset.

**Detection (warning signs):**
- Dataset loading step shows no progress bar (all-or-nothing load)
- `dataset = list(all_images)` appears in your dataset adapter code
- Frontend receives a single JSON message with 10K+ items

**Phase:** Address in Phase 2 (dataset loading). Performance requirements should be defined before implementation, not discovered during user testing.

---

### Pitfall 8: GradCAM and Saliency Maps Silently Fail on Non-Standard Architectures

**What goes wrong:** GradCAM requires hooking into a specific convolutional layer by name. Standard implementations hardcode layer names like `model.layer4[-1]` (ResNet convention). When users load a HuggingFace model with a different architecture (EfficientNet, ViT, ConvNeXt, SWIN), the hook targets a non-existent layer and either raises a cryptic `AttributeError` or returns all-zero saliency maps.

**Why it happens:** The pytorch-grad-cam library requires the user to specify target layers. This is trivial for familiar architectures but requires knowing the architecture's layer naming convention — which varies widely.

**Consequences:** Interpretability features appear to work (no crash) but produce meaningless outputs. Users trust incorrect saliency maps. For transformer architectures (ViT), standard GradCAM is not applicable — `GradCAMPlusPlus` or attention rollout must be used instead.

**Prevention:**
- Use `pytorch-grad-cam` (Jacob Gildenblat's library) rather than implementing from scratch.
- Implement architecture detection: inspect the model's named modules to suggest appropriate target layers automatically. Provide a "Select target layer" UI with a tree view of the model's layer hierarchy.
- Document that ViT/transformer models require `EigenGradCAM` or attention-based methods, and provide separate code paths for them.
- For unknown architectures, show a warning: "Auto-detected target layer: [name]. Verify this is the final convolutional block."
- Validate saliency output: if >95% of the saliency map is <0.01, warn the user that the layer target may be wrong.

**Detection (warning signs):**
- GradCAM target layer is hardcoded as a string constant
- No test with a non-ResNet architecture
- Saliency map displays a uniform gray/blank image without an error

**Phase:** Address in Phase 3 (interpretability). Requires architecture-aware layer detection before user-facing features ship.

---

### Pitfall 9: Model Format Assumptions Break on ONNX Dynamic Axes

**What goes wrong:** ONNX models are loaded and run at a fixed batch size and input resolution because the model was exported without dynamic axes. When users load such a model with a different batch size or input image size than the export-time values, ONNX Runtime throws a shape mismatch error. The error message is cryptic and users assume the model file is corrupted.

**Prevention:**
- On model load, inspect the ONNX model's input shapes using `onnxruntime.InferenceSession.get_inputs()`. If shapes are static, display a warning: "This model has fixed input shape [B, 3, H, W]. It will only run at this batch size and resolution."
- Provide a model export helper that adds dynamic axes (`dynamic_axes={'input': {0: 'batch_size'}}`) when re-exporting from PyTorch.
- For inference, resize/pad inputs to match model input shapes rather than assuming dataset images match.
- Catch `InvalidGraph` and shape mismatch errors from ONNX Runtime specifically and surface them as "Input size mismatch" rather than a raw exception.

**Detection (warning signs):**
- Your model loading code does not inspect ONNX input/output shapes
- You have no test for a model with static batch size
- Inference errors from ONNX RT surface as unformatted stack traces in the UI

**Phase:** Address in Phase 2 (model loading). Shape validation should be part of the model registration step.

---

### Pitfall 10: Benchmark Results Not Reproducible Across Runs

**What goes wrong:** Running the same benchmark twice produces different metric values. Root causes include: random DataLoader worker seeding, non-deterministic CUDA operations, images processed in different order due to `shuffle=True`, or floating-point non-determinism across GPU drivers.

**Consequences:** Users cannot trust comparisons between runs. "Is this model better or was the last run just lucky?" becomes unanswerable. Side-by-side comparison (a core VisionForge feature) is undermined.

**Prevention:**
- Set seeds explicitly for every benchmark run: `torch.manual_seed(seed)`, `numpy.random.seed(seed)`, Python `random.seed(seed)`, and CUDA seed.
- Use `torch.backends.cudnn.deterministic = True` and `torch.backends.cudnn.benchmark = False` for evaluation runs. (Accept the performance cost — this is evaluation, not training.)
- Fix DataLoader `worker_init_fn` to seed workers: `def worker_init_fn(worker_id): np.random.seed(seed + worker_id)`.
- Always use `shuffle=False` for evaluation DataLoaders.
- Record the seed in every benchmark result artifact. Allow users to re-run with the same seed from the result view.
- Show a reproducibility score in the result metadata: re-run the first 10 batches with the same seed and compare outputs to confirm determinism.

**Detection (warning signs):**
- No `seed` field in the benchmark configuration schema
- Running the same benchmark twice gives different mAP at the 3rd decimal place
- `DataLoader(shuffle=True)` appears in evaluation code

**Phase:** Address in Phase 2 (benchmarking core). Reproducibility must be designed in, not patched in after user complaints.

---

### Pitfall 11: Tauri IPC Payload Size Limits Cause Silent Drops

**What goes wrong:** Tauri's IPC serializes payloads through a JSON bridge between the Rust backend and the React frontend. Large payloads (images as base64, large prediction arrays, full confusion matrices for 1000 classes) can exceed practical size limits, causing the IPC call to silently hang, fail, or be truncated. On Windows, the WebView2 component imposes additional message size constraints.

**Prevention:**
- Never send raw image data through Tauri IPC. Use Tauri's `asset://` protocol or serve images via a local HTTP server (using Tauri's built-in HTTP server capability). Reference images by path or ID, not by content.
- For large result datasets (>1000 predictions), return a reference to a file written to the app's data directory, not the data inline.
- Paginate confusion matrices: send top-N classes by frequency, with pagination for the full matrix.
- Set a hard limit in your IPC design: no single message exceeds 1 MB of JSON. Enforce this in code with a size check and a clear error if exceeded.

**Detection (warning signs):**
- Your IPC returns `{ "predictions": [...10000 items...] }` as a single message
- Image thumbnails are base64-encoded in IPC response bodies
- Any IPC call takes >2 seconds for a "small" dataset

**Phase:** Address in Phase 1 (IPC design). Retrofit is painful — every large data transfer must be redesigned.

---

### Pitfall 12: Open Source DX Neglected Until Post-Launch

**What goes wrong:** The project ships with a build process that requires the maintainer's exact machine configuration to work. Contributors encounter: wrong Python version, missing CUDA toolkit, undocumented Rust toolchain version, Windows-vs-Unix path assumptions baked into scripts, and no clear "how to contribute" path. GitHub Stars do not convert to contributors; contributors do not submit PRs.

**Prevention:**
- `dev.md` or `CONTRIBUTING.md` exists before the first public commit. It covers: required Rust toolchain version (via `rust-toolchain.toml`), Python version (via `.python-version` or `pyproject.toml`), how to run without GPU, and platform-specific gotchas.
- Use `just` (justfile) or `make` for task running — not undocumented npm scripts that only work on Linux.
- CI runs on all three platforms (Windows, macOS, Linux) from day one. If CI is green, a clean checkout should work.
- Provide a `--no-gpu` mode for the Python sidecar that requires only CPU PyTorch (much smaller install, works in CI without CUDA drivers).
- Use `uv` for Python dependency management — it is significantly faster than pip and resolves cross-platform dependency conflicts more reliably than pip or conda.

**Detection (warning signs):**
- The README says "install dependencies" without specifying how
- CI only runs on Ubuntu
- New contributor files their first issue as "I can't get it to build"
- The Python sidecar requires CUDA to import successfully

**Phase:** Address in Phase 1. DX is foundational — it determines whether the open source project attracts any contributors at all.

---

## Minor Pitfalls

Lower severity but worth tracking.

---

### Pitfall 13: Annotation Format Mismatches Silently Corrupt Metrics

**What goes wrong:** COCO bounding boxes are `[x, y, width, height]`; Pascal VOC boxes are `[xmin, ymin, xmax, ymax]`; many model outputs are `[x_center, y_center, width, height]` (YOLO format). Mixing these without explicit conversion produces metrics that are numerically plausible but wrong — IoU values of 0.0 for every prediction, or inflated IoU from accidentally-correct format coincidences.

**Prevention:** Define a canonical internal bounding box format (recommend XYXY absolute pixels). All dataset adapters convert to canonical format at load time. All model output parsers convert to canonical format at inference time. Write unit tests for each format converter with known inputs and outputs.

**Detection (warning signs):** IoU for a model known to work well is unexpectedly 0.0 or 1.0. Confusion matrix shows all predictions as false positives.

**Phase:** Address in Phase 2 (dataset + model loading).

---

### Pitfall 14: HuggingFace Hub Downloads Block the UI Thread

**What goes wrong:** `hf_hub_download()` is called synchronously in the sidecar and blocks the entire IPC channel while downloading multi-GB model files. The frontend shows a spinner with no progress. If the download times out (slow connection, large file), the sidecar produces no output and appears hung.

**Prevention:** Run HuggingFace downloads in a background thread or subprocess. Use `huggingface_hub.hf_hub_download(local_dir_use_symlinks=False)` with a progress callback that emits IPC progress events. Show download speed, ETA, and a cancel button. Cache downloads to a known location and check the cache before initiating a new download.

**Phase:** Address in Phase 2 (model loading).

---

### Pitfall 15: Side-by-Side Comparison Uses Different Preprocessing

**What goes wrong:** Two models are compared, but the first was evaluated with `normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225])` (ImageNet normalization) and the second with the preprocessing defined in its model card. If preprocessing is not model-specific and configurable, one model may appear worse than it actually is.

**Prevention:** Preprocessing (resize, normalization, color space) must be a model-level configuration, not a global setting. When comparing models, display each model's preprocessing parameters prominently. Warn if two models being compared use different preprocessing pipelines.

**Phase:** Address in Phase 3 (comparison workflows).

---

### Pitfall 16: Result Storage Schema Changes Break Old Results

**What goes wrong:** The schema for storing benchmark results (SQLite or JSON files) changes between app versions. Old results cannot be loaded, or worse, load silently with wrong values. Users who have accumulated weeks of benchmark data lose it on an update.

**Prevention:** Version the result schema from day one. Use a `schema_version` field in every result artifact. Implement migration functions for schema changes. Write a migration test that loads a result from the previous schema version and verifies it migrates correctly.

**Phase:** Address in Phase 2 (result storage). Schema migrations are cheap to write at the time of change; catastrophic to retrofit after users have data.

---

### Pitfall 17: Inference Throughput Numbers are Misleading Without Context

**What goes wrong:** "Throughput: 150 images/second" displayed without specifying: batch size used, image resolution, whether the timer includes preprocessing and postprocessing, number of warmup runs excluded, and whether GPU was used. Users compare numbers across sessions that are not apples-to-apples.

**Prevention:** Define a standard profiling protocol: 3 warmup batches (excluded from metrics), 10 measurement batches, report mean ± std. Store and display all context alongside throughput numbers: device, batch size, image resolution, warmup count, measurement count, PyTorch/ONNX version. Provide a "Standardized benchmark" mode with fixed defaults for cross-session comparability.

**Phase:** Address in Phase 3 (operational profiling).

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|---|---|---|
| Phase 1: IPC foundation | Blocking request/response design (Pitfall 1) | Event-streaming protocol from day one |
| Phase 1: Build pipeline | PyTorch frozen executable failure (Pitfall 2) | Decide on embedded venv vs. managed venv before any packaging work |
| Phase 1: Process lifecycle | Orphaned sidecar processes (Pitfall 4) | Implement heartbeat + shutdown handshake in Phase 1 |
| Phase 1: DX / open source | Non-reproducible dev setup (Pitfall 12) | CONTRIBUTING.md, CI on all 3 platforms before first public commit |
| Phase 2: Metric computation | mAP correctness (Pitfall 3) | Use torchmetrics/pycocotools; regression tests before any UI built on metrics |
| Phase 2: Dataset loading | Memory exhaustion on large datasets (Pitfall 7) | Lazy loading + pagination; benchmark with 100K image dataset in CI |
| Phase 2: Cancellation | No cancel path (Pitfall 5) | IPC cancel message + per-batch check designed before first benchmark runs |
| Phase 2: Reproducibility | Non-deterministic results (Pitfall 10) | Seed all RNG sources; use deterministic CUDA mode for eval |
| Phase 2: Bounding box formats | Silent annotation corruption (Pitfall 13) | Canonical XYXY format; unit tests for every converter |
| Phase 2: HuggingFace downloads | Blocking downloads (Pitfall 14) | Progress-reporting background download before model loading UI ships |
| Phase 2: ONNX loading | Static shape failures (Pitfall 9) | Inspect input shapes on load; warn user; resize inputs to match |
| Phase 2: Result storage | Schema migration breakage (Pitfall 16) | Version schema from day one; migration tests |
| Phase 3: Interpretability | GradCAM wrong layer (Pitfall 8) | Architecture-aware layer detection; validate saliency output |
| Phase 3: Comparison | Different preprocessing per model (Pitfall 15) | Model-level preprocessing config; display preprocessing in comparison view |
| Phase 3: Profiling | Misleading throughput numbers (Pitfall 17) | Standard profiling protocol with all context stored |
| All phases: IPC payloads | Payload size limits (Pitfall 11) | 1 MB limit per message; use asset:// for images; paginate result sets |
| All phases: GPU | OOM errors not surfaced cleanly (Pitfall 6) | Catch OOM specifically; surface as user-actionable message |

---

## Sources

**Confidence note:** Tool access restrictions during this research session prevented live web verification. The following are based on training data (through August 2025) and well-documented ecosystem patterns. Confidence ratings reflect this limitation.

| Claim | Confidence | Basis |
|---|---|---|
| Tauri sidecar IPC event streaming pattern | MEDIUM | Tauri v2 docs patterns; multiple open source Tauri+Python projects |
| PyTorch freeze with PyInstaller failure modes | HIGH | Well-documented in PyTorch forums, PyInstaller issue tracker |
| COCO vs VOC mAP differences (11-point vs 101-point) | HIGH | COCO eval paper; torchmetrics documentation |
| pytorch-grad-cam layer targeting behavior | HIGH | pytorch-grad-cam README and known architecture compatibility |
| ONNX dynamic axes requirement | HIGH | ONNX Runtime documentation pattern |
| Tauri IPC payload size limitations | MEDIUM | WebView2 known constraints; Tauri community reports |
| torch.backends.cudnn.deterministic for eval | HIGH | PyTorch reproducibility documentation |
| HuggingFace Hub download blocking behavior | HIGH | huggingface_hub library behavior; well-documented pattern |
| uv for Python dependency management | MEDIUM | uv documentation; community adoption patterns as of mid-2025 |
