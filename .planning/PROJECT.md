# VisionForge

## What This Is

VisionForge is an open-source, locally-runnable desktop application for vision model benchmarking, debugging, and profiling. Built with Tauri (Rust + React), it gives AI engineers a unified studio to evaluate classification, object detection, and segmentation models — with a polished UI that rivals commercial tools. No cloud accounts, no telemetry, just your models and data on your machine.

## Core Value

Engineers can load any vision model, run it against any dataset, and immediately see where it succeeds, where it fails, why it fails, and how it performs operationally — all in one beautiful, local tool.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Load and evaluate classification, object detection, and segmentation models
- [ ] Support PyTorch (.pt, .safetensors) and ONNX (.onnx) model formats
- [ ] Pull models from HuggingFace Hub (runs locally)
- [ ] Custom model loading hooks for non-standard formats
- [ ] Load datasets in standard formats (COCO, VOC, ImageNet folder structure)
- [ ] Load datasets from HuggingFace Datasets
- [ ] Custom dataset adapters for arbitrary formats
- [ ] Benchmark models with standard metrics (mAP, IoU, accuracy, precision, recall, F1)
- [ ] Compare models side-by-side on same dataset
- [ ] Compare training runs of same model (different hyperparams/checkpoints)
- [ ] Compare model performance across dataset variations (augmentation, distribution shifts)
- [ ] Error analysis: worst predictions, confusion matrices, failure clustering
- [ ] Interpretability: saliency maps, GradCAM, attention visualization
- [ ] Operational profiling: inference latency, throughput, memory usage
- [ ] Quantization comparison: accuracy/performance tradeoffs across precisions
- [ ] Batch size sensitivity analysis
- [ ] Edge deployment suitability metrics
- [ ] Dashboard with project overview, recent comparisons, and benchmark results
- [ ] Empty state with quick-start wizard for first-time project setup
- [ ] Project-based organization for returning users
- [ ] GPU optional — works on CPU, accelerates with CUDA or MPS (Apple Silicon)
- [ ] Cross-platform: Windows, macOS, Linux
- [ ] Showpiece-quality UI — conference-demo ready

### Out of Scope

- Image generation model evaluation — not a v1 vision task
- Cloud/hosted deployment — local-first is the differentiator
- User accounts or authentication — single-user local tool
- Real-time training monitoring — this is evaluation/post-training, not training
- Mobile app — desktop only

## Context

**Competitive landscape:** Existing tools each cover part of this space but none unify it locally with a polished experience:
- **FiftyOne (Voxel51):** Strong dataset exploration but limited benchmarking/profiling. Open source.
- **Weights & Biases:** Great experiment tracking but cloud-first with telemetry. Not local-first.
- **MLflow:** Experiment tracking and model registry but minimal vision-specific tooling and dated UI.
- **TensorBoard:** Basic visualization but limited interactivity and no comparison workflows.

VisionForge's edge: fully local, unified (benchmark + debug + profile), and a UI that doesn't feel like a research prototype.

**Technical architecture:** Tauri desktop app with Rust core and React frontend. Python sidecar process handles ML inference (PyTorch for dev/debug, ONNX Runtime for profiling/deployment analysis). Communication between Rust/React frontend and Python backend via IPC.

**Target users:**
- Individual ML engineers evaluating models during development
- AI teams needing standardized evaluation workflows
- Researchers comparing approaches across experiments
- Engineers preparing models for edge/production deployment

## Constraints

- **Cross-platform**: Must run on Windows, macOS, and Linux — Tauri supports this natively
- **Local-first**: No cloud dependency for core functionality
- **Open source**: License TBD but must be permissive and open-source friendly
- **GPU optional**: Core functionality works on CPU; GPU accelerates inference where available (CUDA, MPS)

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Tauri (Rust + React) over Electron | Smaller binary, better performance, native feel, Rust backend for speed | — Pending |
| PyTorch + ONNX Runtime dual backend | PyTorch for flexibility/ecosystem, ONNX for profiling/deployment analysis | — Pending |
| Python sidecar over embedded Python | Isolates ML runtime, easier dependency management, avoids bundling Python | — Pending |
| Project-based organization | Groups models + datasets + results into coherent units of work | — Pending |

---
*Last updated: 2026-02-18 after initialization*
