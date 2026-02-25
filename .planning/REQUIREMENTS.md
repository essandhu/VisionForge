# Requirements: VisionForge

**Defined:** 2026-02-18
**Core Value:** Engineers can load any vision model, run it against any dataset, and immediately see where it succeeds, where it fails, why it fails, and how it performs operationally — all in one beautiful, local tool.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Foundation

- [x] **FOUND-01**: Tauri desktop app launches on Windows, macOS, and Linux
- [x] **FOUND-02**: Python sidecar process starts and communicates with Rust core via streaming IPC
- [x] **FOUND-03**: SQLite database stores all project data, run results, and metadata
- [x] **FOUND-04**: GPU detection and graceful fallback to CPU when no GPU available (CUDA, MPS)

### Model Management

- [x] **MODL-01**: User can load PyTorch model files (.pt, .pth, scripted and eager)
- [x] **MODL-02**: User can load ONNX model files (.onnx)
- [x] **MODL-03**: User can load SafeTensors model files (.safetensors)
- [x] **MODL-04**: User can search and pull models from HuggingFace Hub (downloaded and run locally)
- [x] **MODL-05**: User can see model metadata (architecture, parameter count, input/output shapes)

### Dataset Management

- [x] **DATA-01**: User can load COCO-format datasets (JSON annotations + images)
- [x] **DATA-02**: User can load VOC-format datasets (XML annotations + images)
- [x] **DATA-03**: User can load ImageNet-style folder structure datasets
- [x] **DATA-04**: User can load datasets from HuggingFace Datasets library
- [x] **DATA-05**: User can browse dataset samples with thumbnails before running evaluation

### Benchmarking

- [x] **BENCH-01**: User can run inference on a dataset with progress bar, ETA, and cancellation
- [x] **BENCH-02**: User can view standard metrics (mAP, IoU, accuracy, precision, recall, F1)
- [x] **BENCH-03**: User can view per-class performance breakdown (table + bar chart, sortable)
- [x] **BENCH-04**: User can view interactive confusion matrix with click-to-drill-down
- [ ] **BENCH-05**: User can view worst predictions sorted by confidence/loss/IoU error
- [ ] **BENCH-06**: User can inspect individual samples with ground truth vs prediction overlays
- [ ] **BENCH-07**: User can export benchmark results as CSV and JSON

### Comparison

- [ ] **COMP-01**: User can compare two models side-by-side on the same dataset (metrics + per-sample)
- [ ] **COMP-02**: User can compare two runs of the same model (different checkpoints/hyperparams)
- [ ] **COMP-03**: User can compare model performance across dataset variations (augmentation, distribution shifts)

### Interpretability

- [ ] **INTP-01**: User can generate GradCAM heatmaps for classification predictions
- [ ] **INTP-02**: User can generate saliency maps for detection/segmentation predictions
- [ ] **INTP-03**: User can overlay interpretability heatmaps on original images

### Profiling

- [ ] **PROF-01**: User can measure inference latency (mean, median, p95, p99) with configurable warmup
- [ ] **PROF-02**: User can measure peak GPU and CPU memory usage during inference
- [ ] **PROF-03**: User can compare accuracy/latency/memory across quantization levels (FP32, FP16, INT8)
- [ ] **PROF-04**: User can run batch size sensitivity sweep and view throughput/memory charts
- [ ] **PROF-05**: User can view edge deployment suitability report (param count, FLOPs, memory, latency summary)

### UX & Organization

- [ ] **UX-01**: User sees dashboard with recent projects, comparisons, and benchmark results
- [ ] **UX-02**: First-time user sees empty state with quick-start wizard (load model → load dataset → run eval)
- [ ] **UX-03**: User can create, name, and organize projects containing models, datasets, and runs
- [ ] **UX-04**: App has showpiece dark-mode UI with image-first layout
- [ ] **UX-05**: App works on CPU only (GPU accelerates but is not required)

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Interpretability

- **INTP-04**: User can view attention rollout visualization for ViT/transformer models
- **INTP-05**: User can view failure clustering via embedding-based error grouping (UMAP + HDBSCAN)

### Extensibility

- **EXT-01**: User can register custom model loading hooks for non-standard formats
- **EXT-02**: User can register custom dataset adapters for arbitrary annotation formats

### Metrics

- **METR-01**: User can view segmentation-specific metrics (Dice coefficient, boundary IoU)

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Image generation evaluation (FID, CLIP scores) | Different modality and metrics; dilutes focus on discriminative vision |
| Cloud sync / model registry | Contradicts local-first thesis; W&B already does this |
| Real-time training monitoring | VisionForge is post-training evaluation; TensorBoard covers training |
| User accounts / authentication | Single-user local tool; auth adds no value |
| Mobile app | Desktop-first; cross-platform desktop is sufficient |
| Annotation / labeling tool | Label Studio and CVAT solve this; dilutes benchmarking thesis |
| Model training / fine-tuning | Different problem domain; stay in the evaluation lane |
| Plugin marketplace | Too early; custom hooks are the extensibility story |
| Collaborative multi-user editing | CRDT complexity for a use case that doesn't exist in target persona |
| Video model support | Temporal dimension adds significant scope; v1 is image-only |
| Dataset versioning (DVC-style) | DVC and LakeFS already solve this |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| FOUND-01 | Phase 1 | Complete |
| FOUND-02 | Phase 1 | Complete |
| FOUND-03 | Phase 1 | Complete |
| FOUND-04 | Phase 1 | Complete |
| MODL-01 | Phase 2 | Complete |
| MODL-02 | Phase 2 | Complete |
| MODL-03 | Phase 2 | Complete |
| MODL-04 | Phase 2 | Complete |
| MODL-05 | Phase 2 | Complete |
| DATA-01 | Phase 3 | Complete |
| DATA-02 | Phase 3 | Complete |
| DATA-03 | Phase 3 | Complete |
| DATA-04 | Phase 3 | Complete |
| DATA-05 | Phase 3 | Complete |
| BENCH-01 | Phase 4 | Complete |
| BENCH-02 | Phase 4 | Complete |
| BENCH-03 | Phase 4 | Complete |
| BENCH-04 | Phase 4 | Complete |
| BENCH-05 | Phase 5 | Pending |
| BENCH-06 | Phase 5 | Pending |
| BENCH-07 | Phase 5 | Pending |
| COMP-01 | Phase 6 | Pending |
| COMP-02 | Phase 6 | Pending |
| COMP-03 | Phase 6 | Pending |
| INTP-01 | Phase 7 | Pending |
| INTP-02 | Phase 7 | Pending |
| INTP-03 | Phase 7 | Pending |
| PROF-01 | Phase 8 | Pending |
| PROF-02 | Phase 8 | Pending |
| PROF-03 | Phase 8 | Pending |
| PROF-04 | Phase 8 | Pending |
| PROF-05 | Phase 8 | Pending |
| UX-01 | Phase 9 | Pending |
| UX-02 | Phase 9 | Pending |
| UX-03 | Phase 9 | Pending |
| UX-04 | Phase 9 | Pending |
| UX-05 | Phase 9 | Pending |

**Coverage:**
- v1 requirements: 37 total
- Mapped to phases: 37
- Unmapped: 0 ✓

---
*Requirements defined: 2026-02-18*
*Last updated: 2026-02-19 after 03-01 execution (DATA-01, DATA-02, DATA-03 complete)*
