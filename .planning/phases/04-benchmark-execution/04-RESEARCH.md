# Phase 4: Benchmark Execution - Research

**Researched:** 2026-02-25
**Domain:** Vision model inference evaluation, metrics computation, SSE progress streaming, interactive data visualization
**Confidence:** HIGH (core stack verified via Context7 + npm + official PyTorch docs)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Run setup & configuration:**
- Dedicated "Run" page where user selects model + dataset from dropdowns, configures settings, and clicks Start
- Run naming is optional — auto-generated default (e.g., "ResNet50 x COCO — Feb 25") but user can type a custom name before starting

**Progress & cancellation UX:**
- Progress view shows all three tiers: core stats (progress bar, batches completed/total, ETA, samples/sec), live metrics preview (running accuracy/loss updating as batches complete), and GPU/memory utilization
- Progress lives on the Run page as a full dashboard, but a minimal floating indicator persists if user navigates away to browse models/datasets
- Completion behavior: auto-navigate to results if user is on the progress page; toast notification with "View Results" if they navigated away

**Metrics dashboard layout:**
- Run metadata (model name, dataset, duration, timestamp) displayed as a header section above metrics
- Per-class performance: sortable table on one side with a separate bar chart visualization on the other — side by side layout
- Partial results (from cancelled runs) clearly marked with a badge/banner showing "Partial — X% of samples evaluated"

### Claude's Discretion

- Which run parameters to expose (batch size, device, confidence threshold, etc.) and sensible defaults
- Validation behavior when model and dataset may be incompatible
- Cancellation UX (confirmation dialog vs instant cancel)
- Top-level metrics presentation (stat cards, summary table, or mixed)
- Confusion matrix: cell drill-down interaction (slide-out panel, modal, or navigation), matrix scale handling for many classes, placement within the results view (tabs vs scrollable section), and visual treatment (color scheme for diagonal vs off-diagonal)

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| BENCH-01 | User can run inference on a dataset with progress bar, ETA, and cancellation | SSE pattern (established Phase 3), threading.Event cancel token, ETA computed from elapsed/batch ratio |
| BENCH-02 | User can view standard metrics (mAP, IoU, accuracy, precision, recall, F1) | torchmetrics 1.8.2: MulticlassAccuracy/Precision/Recall/F1Score + MeanAveragePrecision for detection |
| BENCH-03 | User can view per-class performance breakdown (table + bar chart, sortable) | recharts 3.x BarChart (React 18 compatible) + React state sort; TorchMetrics per-class=True |
| BENCH-04 | User can view interactive confusion matrix with click-to-drill-down | react-konva 18.2.14 (React 18 compatible) for canvas-rendered matrix; click event maps to (pred_class, true_class) pair; drill-down shows filtered sample IDs |
</phase_requirements>

---

## Summary

Phase 4 assembles four interconnected subsystems: (1) a Python inference engine that runs model forward passes batch-by-batch over a dataset, (2) an SSE progress stream that carries live metrics and hardware stats back to the frontend, (3) a metrics computation layer using torchmetrics that accumulates per-batch outputs into final accuracy/mAP/confusion matrix results, and (4) a results dashboard with interactive Recharts bar charts and a react-konva confusion matrix.

The existing SSE + threading queue pattern from Phase 3 (hub_datasets.py download stream) is the exact template for the inference progress stream — the same `asyncio.Queue` + `threading.Event` cancel-token pattern applies directly. The key new complexity is the **inference engine** itself: it must handle multiple model formats (PyTorch state dict, TorchScript, ONNX) and multiple dataset formats (COCO, VOC, ImageNet, HuggingFace), route to the right metric type (classification vs detection), and emit per-batch progress events with running metric previews.

The SQLite `runs` table needs a new migration. Results (full metrics JSON + per-sample predictions) should be stored in SQLite so cancelled runs are recoverable and results are browsable without re-running.

**Primary recommendation:** Follow the Phase 3 SSE threading pattern for the inference loop; use torchmetrics 1.8.2 for all metric computation; use recharts 3.7.0 for bar charts; use react-konva 18.2.14 (pinned to 18.x for React 18 compatibility) for the confusion matrix canvas.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| torchmetrics | 1.8.2 | All metric computation: Accuracy, Precision, Recall, F1, mAP, ConfusionMatrix | PyTorch-native, handles distributed accumulation, stateful update/compute API, covers both classification and detection tasks |
| recharts | 3.7.0 | Per-class bar chart visualization | React+D3 composable, React 18/19 compatible, lightweight SVG, widely used — already the logical pick for this project |
| react-konva | 18.2.14 | Interactive confusion matrix canvas | Canvas-based for performance with large class counts; declarative React API; per-cell onClick supported natively |
| konva | 9.x | Peer dependency for react-konva | Auto-installed alongside react-konva 18.x |
| sse-starlette | 2.x | SSE inference progress stream | Already in requirements.txt; EventSourceResponse pattern proven in Phase 3 |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| psutil | 6.x | CPU percent + RAM usage during inference | Already in requirements.txt; GPU utilization requires torch.cuda — psutil covers CPU/RAM |
| torch.cuda | Built-in | GPU VRAM monitoring during inference | `torch.cuda.memory_allocated()` / `torch.cuda.max_memory_allocated()` — no extra dep |
| torchvision.transforms | Built-in | Image preprocessing for classification models | Needed to normalize images to model's expected input shape |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| react-konva for confusion matrix | D3 SVG direct | D3 gives more control over scale/zoom but requires manual React integration; react-konva is already more React-idiomatic and Phase 3 used canvas for annotation overlays |
| recharts for bar chart | Chart.js / victory | Recharts is already proven React 18 compatible and has the simplest API for horizontal bar charts; victory is heavier |
| torchmetrics | sklearn.metrics | sklearn works CPU-only on numpy arrays; torchmetrics stays on tensors, handles GPU, and has the exact mAP detection interface needed |

### Installation

```bash
# Python (add to sidecar/requirements.txt)
pip install torchmetrics>=1.8.2

# Frontend (npm)
npm install recharts@^3.7.0 react-konva@18.2.14 konva@^9.0.0
```

**Note on react-konva version pinning:** react-konva@19.x requires React ^19.2.0 but this project is on React 18.3.1. Pin to react-konva@18.2.14 which has peer dep `react: ">=18.0.0"`. Confirmed via `npm view react-konva@18.2.5 peerDependencies`.

---

## Architecture Patterns

### Recommended Project Structure

New files for Phase 4 follow existing conventions:

```
sidecar/
├── services/
│   └── inference_engine.py        # NEW: format-agnostic inference + metrics
├── routers/
│   └── runs.py                    # NEW: POST /runs/start, GET /runs/{id}/stream, DELETE /runs/{id}/cancel

src-tauri/
├── src/
│   └── runs.rs                    # NEW: start_run, list_runs, get_run, delete_run Tauri commands
├── migrations/
│   └── 20260225000001_runs.sql   # NEW: runs table

src/
├── lib/
│   └── runs.ts                    # NEW: Run interface + invoke wrappers
├── hooks/
│   ├── useRunRegistry.ts          # NEW: list/start/cancel run state
│   └── useRunProgress.ts          # NEW: SSE stream hook (extends useDownloadProgress pattern)
├── BenchmarkRun/                  # NEW: top-level section (like ModelRegistry/, DatasetRegistry/)
│   ├── RunSetupPanel.tsx          # NEW: model+dataset dropdowns, run name, params, Start button
│   ├── RunProgressDashboard.tsx   # NEW: progress bar, live metrics, GPU/memory stats
│   ├── RunResultsView.tsx         # NEW: metrics header + per-class table + confusion matrix
│   ├── PerClassTable.tsx          # NEW: sortable table component
│   ├── PerClassBarChart.tsx       # NEW: recharts horizontal bar chart
│   └── ConfusionMatrix.tsx        # NEW: react-konva interactive canvas
```

### Pattern 1: Inference Engine with Cancel Token

The inference engine mirrors the dataset download pattern from Phase 3 exactly: a threading.Thread receives a cancel_event (threading.Event), checks it between batches, and posts events to an asyncio.Queue.

```python
# Source: adapted from sidecar/routers/hub_datasets.py Phase 3 pattern

import asyncio
import threading
import time
import torch

def _run_inference(
    run_id: str,
    model_path: str,
    dataset_id: str,
    batch_size: int,
    device: str,
    cancel_event: threading.Event,
    loop: asyncio.AbstractEventLoop,
    queue: asyncio.Queue,
) -> None:
    """Inference worker — runs in daemon thread, posts SSE events to queue.

    Cancel check between every batch via cancel_event.is_set().
    Partial results posted on cancellation — BENCH-01 requirement.
    """
    import torchmetrics

    try:
        # Load model and dataset (dispatched by format)
        model = _load_model_for_inference(model_path, device)
        dataset_iter = _build_dataset_loader(dataset_id, batch_size)
        total_batches = len(dataset_iter)

        # Initialize metrics (classification or detection based on dataset)
        task_type = _infer_task_type(dataset_id)  # "classification" | "detection"
        metrics = _build_metrics(task_type, num_classes=..., device=device)

        start_time = time.time()
        batches_done = 0
        all_predictions = []  # store per-sample for drill-down

        with torch.no_grad():
            for batch_idx, (images, targets) in enumerate(dataset_iter):
                if cancel_event.is_set():
                    # Emit partial results up to here
                    _post_partial_results(queue, loop, run_id, metrics, all_predictions, cancelled=True)
                    return

                # Forward pass
                outputs = model(images.to(device))
                metrics.update(outputs, targets)
                all_predictions.extend(_extract_predictions(outputs, targets))

                batches_done += 1
                elapsed = time.time() - start_time
                eta = (elapsed / batches_done) * (total_batches - batches_done)

                # Heartbeat + live metrics every batch
                running_metrics = _compute_running_metrics(metrics)
                asyncio.run_coroutine_threadsafe(
                    queue.put({
                        "type": "progress",
                        "run_id": run_id,
                        "batches_done": batches_done,
                        "total_batches": total_batches,
                        "progress": batches_done / total_batches * 100,
                        "eta_seconds": eta,
                        "samples_per_sec": (batches_done * batch_size) / elapsed,
                        "gpu_memory_mb": _get_gpu_memory_mb(),
                        "cpu_percent": _get_cpu_percent(),
                        "live_metrics": running_metrics,
                    }),
                    loop,
                )

        # Final compute
        final_metrics = metrics.compute()
        _post_complete(queue, loop, run_id, final_metrics, all_predictions)

    except Exception as exc:
        asyncio.run_coroutine_threadsafe(
            queue.put({"type": "error", "run_id": run_id, "error": str(exc)}),
            loop,
        )
```

### Pattern 2: Task Type Dispatch (Classification vs Detection)

Vision models and datasets have incompatible metric requirements. The engine must detect task type and route to the correct torchmetrics set.

```python
# Classification: ImageNet-style (single label per image)
# Detection: COCO-style (bounding boxes per image)

def _infer_task_type(dataset_id: str) -> str:
    """Classification for imagenet/huggingface-label; detection for coco/voc."""
    # Query cached dataset inspector result for format
    # imagenet -> "classification", coco/voc -> "detection", huggingface -> inspect features
    ...

def _build_metrics(task_type: str, num_classes: int, device: str):
    """Build torchmetrics MetricCollection for the task."""
    if task_type == "classification":
        from torchmetrics.classification import (
            MulticlassAccuracy, MulticlassPrecision, MulticlassRecall,
            MulticlassF1Score, MulticlassConfusionMatrix
        )
        from torchmetrics import MetricCollection
        return MetricCollection({
            "accuracy": MulticlassAccuracy(num_classes=num_classes, average="macro"),
            "precision": MulticlassPrecision(num_classes=num_classes, average="macro"),
            "recall": MulticlassRecall(num_classes=num_classes, average="macro"),
            "f1": MulticlassF1Score(num_classes=num_classes, average="macro"),
            "confusion_matrix": MulticlassConfusionMatrix(num_classes=num_classes),
        }).to(device)

    elif task_type == "detection":
        from torchmetrics.detection import MeanAveragePrecision
        return MeanAveragePrecision(
            box_format="xyxy",
            iou_type="bbox",
        ).to(device)
```

### Pattern 3: MeanAveragePrecision Input Format

Detection metrics require a specific input format — this is the most common pitfall. The update() call needs list[dict], not tensors directly.

```python
# Source: Context7 /lightning-ai/torchmetrics (HIGH confidence)
from torchmetrics.detection.mean_ap import MeanAveragePrecision
import torch

metric = MeanAveragePrecision(box_format="xyxy", iou_type="bbox")

# preds: list[dict] with keys: boxes (Tensor[N,4]), scores (Tensor[N]), labels (Tensor[N])
# target: list[dict] with keys: boxes (Tensor[N,4]), labels (Tensor[N])
preds = [{"boxes": torch.tensor([[258.0, 41.0, 606.0, 285.0]]),
          "scores": torch.tensor([0.536]),
          "labels": torch.tensor([2])}]
target = [{"boxes": torch.tensor([[214.0, 41.0, 570.0, 285.0]]),
           "labels": torch.tensor([2])}]

metric.update(preds, target)
result = metric.compute()
# result keys: map, map_50, map_75, map_small, map_medium, map_large, mar_1, mar_10, mar_100
```

### Pattern 4: SSE Inference Progress (Frontend Hook)

Extends `useDownloadProgress` pattern established in Phase 3. The progress event payload is richer but the EventSource wiring is identical.

```typescript
// src/hooks/useRunProgress.ts — mirrors useDownloadProgress.ts pattern

export function useRunProgress(runId: string | null): RunProgressState {
  // Same EventSource + asyncio.Queue + retryCount + heartbeat pattern
  // New event types: "progress" | "complete" | "error" | "heartbeat"
  // Progress data: { batches_done, total_batches, progress, eta_seconds,
  //                  samples_per_sec, gpu_memory_mb, cpu_percent, live_metrics }
}
```

### Pattern 5: React-Konva Confusion Matrix

The confusion matrix is a 2D grid rendered on canvas. Each cell is a `<Rect>` with an `onClick` handler. Color intensity encodes cell count. Diagonal cells (correct predictions) use a different hue.

```typescript
// Source: konvajs.org/docs/react + react-konva@18.2.14 (HIGH confidence)
import { Stage, Layer, Rect, Text } from "react-konva";

interface ConfusionMatrixProps {
  matrix: number[][];           // [true_class][pred_class] counts
  classNames: string[];
  onCellClick: (trueClass: number, predClass: number) => void;
}

function ConfusionMatrix({ matrix, classNames, onCellClick }: ConfusionMatrixProps) {
  const cellSize = Math.min(40, Math.floor(600 / matrix.length));  // scale for class count
  const maxVal = Math.max(...matrix.flat());

  return (
    <Stage width={cellSize * matrix.length} height={cellSize * matrix.length}>
      <Layer>
        {matrix.map((row, trueIdx) =>
          row.map((count, predIdx) => {
            const isDiagonal = trueIdx === predIdx;
            const intensity = maxVal > 0 ? count / maxVal : 0;
            const fill = isDiagonal
              ? `rgba(59, 130, 246, ${0.1 + intensity * 0.9})`   // blue for correct
              : `rgba(239, 68, 68, ${intensity * 0.8})`;           // red for errors
            return (
              <Rect
                key={`${trueIdx}-${predIdx}`}
                x={predIdx * cellSize}
                y={trueIdx * cellSize}
                width={cellSize - 1}
                height={cellSize - 1}
                fill={fill}
                onClick={() => onCellClick(trueIdx, predIdx)}
              />
            );
          })
        )}
      </Layer>
    </Stage>
  );
}
```

### Pattern 6: Recharts Per-Class Bar Chart

Horizontal bar chart — layout="vertical" with YAxis as categories. Supports tooltip and responsive container.

```typescript
// Source: recharts.github.io (MEDIUM confidence — verified via official site link)
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";

interface PerClassChartProps {
  data: { class_name: string; value: number }[];
  metric: string;  // e.g. "F1"
}

function PerClassBarChart({ data, metric }: PerClassChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart layout="vertical" data={data} margin={{ left: 80 }}>
        <XAxis type="number" domain={[0, 1]} tickFormatter={(v) => `${(v * 100).toFixed(0)}%`} />
        <YAxis type="category" dataKey="class_name" width={75} tick={{ fontSize: 11 }} />
        <Tooltip formatter={(v: number) => `${(v * 100).toFixed(1)}%`} />
        <Bar dataKey="value" fill="#3b82f6" radius={[0, 3, 3, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
```

### Pattern 7: GPU/Memory Utilization Reporting

psutil handles CPU+RAM; torch.cuda handles GPU VRAM. Both are already available.

```python
import psutil
import torch

def _get_gpu_memory_mb() -> dict:
    """Report allocated and peak VRAM (CUDA only)."""
    if torch.cuda.is_available():
        return {
            "allocated_mb": torch.cuda.memory_allocated() / 1024**2,
            "peak_mb": torch.cuda.max_memory_allocated() / 1024**2,
        }
    return {"allocated_mb": 0, "peak_mb": 0}

def _get_cpu_percent() -> float:
    """Non-blocking CPU percent (psutil interval=None = last cached value)."""
    return psutil.cpu_percent(interval=None)

def _get_ram_mb() -> float:
    """System RAM used in MB."""
    return psutil.virtual_memory().used / 1024**2
```

### SQLite Schema: runs table

```sql
-- New migration: 20260225000001_runs.sql
CREATE TABLE IF NOT EXISTS runs (
    id              TEXT PRIMARY KEY NOT NULL,
    display_name    TEXT NOT NULL,
    model_id        TEXT NOT NULL REFERENCES models(id),
    dataset_id      TEXT NOT NULL REFERENCES datasets(id),
    status          TEXT NOT NULL CHECK (status IN ('running', 'complete', 'cancelled', 'error'))
                    DEFAULT 'running',
    task_type       TEXT NOT NULL CHECK (task_type IN ('classification', 'detection')),
    batch_size      INTEGER NOT NULL DEFAULT 16,
    device          TEXT NOT NULL DEFAULT 'cpu',
    progress        REAL NOT NULL DEFAULT 0.0,
    batches_done    INTEGER NOT NULL DEFAULT 0,
    total_batches   INTEGER NOT NULL DEFAULT 0,
    metrics         TEXT NOT NULL DEFAULT '{}',      -- final metrics JSON
    per_class       TEXT NOT NULL DEFAULT '[]',      -- per-class metrics JSON array
    confusion_matrix TEXT NOT NULL DEFAULT '[]',     -- 2D array JSON
    predictions     TEXT NOT NULL DEFAULT '[]',      -- per-sample predictions (capped)
    started_at      TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at    TEXT,
    duration_secs   REAL
);

CREATE INDEX IF NOT EXISTS idx_runs_model_id ON runs(model_id);
CREATE INDEX IF NOT EXISTS idx_runs_dataset_id ON runs(dataset_id);
CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);
```

### Pattern 8: Compatibility Guard (Model ↔ Dataset)

The engine must detect mismatches before starting (e.g., detection model on classification dataset). Best effort — inference is the ground truth, but a fast pre-check avoids silent failures.

```python
def _check_compatibility(model_metadata: dict, dataset_metadata: dict) -> list[str]:
    """Return list of warning strings. Empty = compatible."""
    warnings = []
    task_type = _infer_task_type_from_metadata(model_metadata, dataset_metadata)
    if task_type == "unknown":
        warnings.append("Cannot determine task type — will attempt inference and infer from outputs")
    return warnings
```

### Anti-Patterns to Avoid

- **Running inference in an async def endpoint:** Blocks the uvicorn event loop. Run in a daemon thread (same as Phase 3 load_dataset). Use plain `def` for any CPU/GPU-intensive FastAPI endpoints.
- **Calling metrics.compute() every batch:** Expensive for large datasets and some metrics (mAP requires sorting). Compute a lightweight live preview (accuracy only) per batch; full metrics.compute() only at the end.
- **Storing raw image tensors in `predictions`:** Storage explodes. Store only sample IDs, predicted class/boxes, confidence scores, and ground truth labels. Images are retrieved from the dataset by ID on demand.
- **Using react-konva@19.x with React 18:** Version mismatch — peer dep requires React ^19.2.0. Pin to react-konva@18.2.14.
- **Using sklearn ConfusionMatrix in the inference thread:** sklearn outputs numpy arrays that require .tolist() conversion; torchmetrics stays on tensors and converts cleanly via .numpy() at the end.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| mAP with IoU thresholds | Custom AP calculation with trapezoid integration | `torchmetrics.detection.MeanAveragePrecision` | COCO-standard mAP@50:95 has subtle edge cases in interpolation and area bucketing; torchmetrics matches pycocotools results |
| Multiclass confusion matrix | NumPy manual index accumulation | `torchmetrics.classification.MulticlassConfusionMatrix` | Stateful, works on GPU tensors, .reset() between runs, .compute() returns clean Tensor[C,C] |
| Per-class P/R/F1 | Manual per-class loops | `MulticlassPrecision(average=None)` | Returns per-class tensor directly; setting `average=None` is all you need |
| Bar chart | Custom SVG/canvas bars | Recharts `BarChart` with `layout="vertical"` | Tooltips, responsive container, animation — not worth reinventing |
| SSE progress streaming | Raw streaming HTTP response | sse-starlette `EventSourceResponse` | Already used in Phase 3; handles reconnection, content-type, encoding |

**Key insight:** The metrics computation is the most dangerous area to hand-roll. mAP in particular has standard-specific implementation details (COCO vs VOC interpolation, area thresholds, max detections) that torchmetrics already handles correctly.

---

## Common Pitfalls

### Pitfall 1: MeanAveragePrecision Input Format

**What goes wrong:** Passing raw model output tensors directly to `metric.update()` for detection tasks fails with cryptic shape errors.

**Why it happens:** `MeanAveragePrecision.update()` requires `list[dict]` — one dict per image, with keys `boxes` (Tensor[N,4]), `scores` (Tensor[N]), `labels` (Tensor[N]` for preds and `boxes`, `labels` for targets. Raw detection head outputs (e.g., [batch_size, num_anchors, 5+C]) must be post-processed first (NMS, box decoding).

**How to avoid:** Build a format-specific `_postprocess_detection_output(outputs, dataset_format)` function that decodes model outputs to the expected dict format. COCO and VOC models have different box coordinate conventions.

**Warning signs:** `RuntimeError: Expected targets to be a list of dicts` or `AssertionError: targets must be a list`.

### Pitfall 2: Blocking Event Loop in Inference Thread

**What goes wrong:** GPU inference runs fine but SSE events stop being sent during the inference loop — clients see the progress bar freeze.

**Why it happens:** If inference is run in an `async def` endpoint (even with `asyncio.run_in_executor`), heavy CUDA operations can starve the event loop between awaits. Phase 3 already solved this: use daemon `threading.Thread` and `asyncio.run_coroutine_threadsafe()` to post events.

**How to avoid:** Keep the inference worker in a plain thread (same as `_run_dataset_download`). Never call `asyncio.sleep()` from the thread — it blocks. Use `run_coroutine_threadsafe()` for all queue posts.

**Warning signs:** SSE events arrive in bursts (many at once) rather than one-per-batch.

### Pitfall 3: metrics.compute() Cost During Live Preview

**What goes wrong:** Calling `metrics_collection.compute()` every batch for live metrics makes the inference loop 10-100x slower for large datasets because mAP requires sorting all predictions globally.

**Why it happens:** torchmetrics stateful metrics accumulate state on `.update()` but only fully compute on `.compute()`. MeanAveragePrecision requires all predictions at once for correct AP calculation.

**How to avoid:** Maintain a separate lightweight live-preview tracker (running accuracy only — just argmax correctness ratio). Only call full `metrics.compute()` at the end (or on cancel). Report live accuracy in the progress event; final mAP/IoU only on completion.

**Warning signs:** Inference takes 100x longer than expected; GPU utilization drops between batches.

### Pitfall 4: react-konva Version Mismatch

**What goes wrong:** Installing `react-konva` without a version pin installs 19.x, which requires React ^19.2.0 — the project is on React 18.3.1, causing peer dep conflicts or runtime failures.

**Why it happens:** react-konva follows React's major versioning. Version 19.x was published alongside React 19.

**How to avoid:** Always install `react-konva@18.2.14` explicitly. Add to package.json as a pinned version, not a caret range.

**Warning signs:** `npm WARN could not resolve peer dependency react@^19.2.0`; or runtime error `Cannot read properties of null (reading 'useContext')`.

### Pitfall 5: Confusion Matrix Memory with Many Classes

**What goes wrong:** For a COCO dataset with 80 classes, the confusion matrix is 80x80 = 6,400 cells. The full per-sample prediction data can be large; the matrix itself is manageable.

**Why it happens:** Storing predictions per sample for all 80x80 cells naively means storing references to thousands of samples. Drill-down on a single cell should be lazy — fetch sample IDs for a cell on demand, not upfront.

**How to avoid:** Store the confusion matrix as a 2D JSON array of counts. Store all predictions as `[{sample_id, true_class, pred_class, confidence}]` in SQLite. The drill-down query filters predictions by `(true_class, pred_class)` — no need to precompute it.

**Warning signs:** run record JSON payload exceeds a few MB; SQLite write fails.

### Pitfall 6: Model Input Shape Mismatch at Runtime

**What goes wrong:** A model expects (3, 224, 224) inputs but the dataset yields 300x400 images. The inference crashes on the first batch.

**Why it happens:** The dataset loader doesn't know the model's expected input shape. torchvision transforms (Resize + CenterCrop + Normalize) need to be applied based on model metadata.

**How to avoid:** Read `model.metadata.input_shapes` from the SQLite models table. If it's a known shape (e.g., `[null, 3, 224, 224]`), apply `transforms.Resize(256)` + `transforms.CenterCrop(224)`. If input_shapes is null (state dict without architecture), fall back to a sensible default (224x224) and warn the user.

**Warning signs:** `RuntimeError: Expected 3D (unbatched) or 4D (batched) input to conv2d` with wrong spatial dimensions.

---

## Code Examples

Verified patterns from official sources:

### torchmetrics MulticlassConfusionMatrix

```python
# Source: Context7 /lightning-ai/torchmetrics (HIGH confidence)
from torchmetrics.classification import MulticlassConfusionMatrix
import torch

num_classes = 10
cm = MulticlassConfusionMatrix(num_classes=num_classes)

# Per batch:
preds = torch.softmax(model(images), dim=-1)      # [B, C] probabilities
target = labels                                     # [B] int64 class indices
cm.update(preds, target)

# At the end:
matrix = cm.compute()   # Tensor[num_classes, num_classes]
matrix_list = matrix.tolist()  # Convert to JSON-serializable list[list[int]]
```

### torchmetrics MetricCollection — Classification

```python
# Source: Context7 /lightning-ai/torchmetrics (HIGH confidence)
from torchmetrics import MetricCollection
from torchmetrics.classification import (
    MulticlassAccuracy, MulticlassPrecision,
    MulticlassRecall, MulticlassF1Score,
    MulticlassConfusionMatrix
)

def build_classification_metrics(num_classes: int, device: str):
    metrics = MetricCollection({
        "accuracy": MulticlassAccuracy(num_classes=num_classes, average="macro"),
        "precision": MulticlassPrecision(num_classes=num_classes, average="macro"),
        "recall": MulticlassRecall(num_classes=num_classes, average="macro"),
        "f1": MulticlassF1Score(num_classes=num_classes, average="macro"),
        # Per-class variants for the per-class breakdown table:
        "per_class_precision": MulticlassPrecision(num_classes=num_classes, average=None),
        "per_class_recall": MulticlassRecall(num_classes=num_classes, average=None),
        "per_class_f1": MulticlassF1Score(num_classes=num_classes, average=None),
        "confusion_matrix": MulticlassConfusionMatrix(num_classes=num_classes),
    }).to(device)
    return metrics
```

### Run Registration in Rust (Tauri Command Pattern)

```rust
// Follows the pattern in src-tauri/src/datasets.rs
#[tauri::command]
pub async fn start_run(
    model_id: String,
    dataset_id: String,
    display_name: Option<String>,
    batch_size: Option<i64>,
    state: State<'_, DbPool>,
) -> Result<Value, String> {
    let pool = &state.0;
    let run_id = generate_id();
    let name = display_name.unwrap_or_else(|| auto_run_name(&model_id, &dataset_id));
    let bs = batch_size.unwrap_or(16);

    // 1. Insert stub run record (status='running', progress=0)
    // 2. POST to sidecar /runs/start with run_id, model_id, dataset_id, batch_size
    // 3. Return run record immediately (frontend then connects SSE stream)
    ...
}
```

### Run Page Navigation (Extending App.tsx)

The current App.tsx has Models/Datasets tabs in the sidebar and a main content panel. Phase 4 adds a third tab "Runs" or a dedicated navigation route. Since the current UI is a simple tabbed panel (not a router), adding a `'benchmark'` option to `SidebarTab` type is the minimal extension.

```typescript
// Extension to App.tsx — minimal: add 'benchmark' to SidebarTab
type SidebarTab = 'models' | 'datasets' | 'benchmark';

// Alternatively: the Run page spans full width (no left panel) since it's
// a dedicated workflow — user navigates via a top-level button or sidebar action.
// Claude's discretion recommends: add "Run" button to the sidebar tab bar (matches
// existing pattern), show RunSetupPanel in the sidebar, RunProgressDashboard/
// RunResultsView in the main panel.
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| pycocotools for mAP | torchmetrics MeanAveragePrecision | ~2021 | No COCO binary dep required; COCO-compatible results; stays on GPU tensors |
| torchmetrics `task="multiclass"` string arg | `MulticlassAccuracy(num_classes=N)` typed class | torchmetrics 0.11+ | Type-safe, IDE-navigable; old string API still works but new code should use typed classes |
| react-konva 17.x | react-konva 18.x/19.x with explicit versioning | React 18+ era | Must pin to 18.x until project upgrades to React 19 |

**Deprecated/outdated:**
- `torchmetrics.Accuracy(task="multiclass")` (old string API): Works but generates deprecation warnings. Use `MulticlassAccuracy(num_classes=N)` directly.
- `pycocotools`: No longer needed — torchmetrics covers COCO-standard mAP natively.

---

## Open Questions

1. **Model output format detection**
   - What we know: PyTorch models return different shapes based on architecture. Detection models may return raw anchors, decoded boxes, or torchvision-style `[{"boxes", "labels", "scores"}]` dicts.
   - What's unclear: Without running the model, we cannot know which format the output is in. A `model.metadata.architecture_type` field exists (cnn/transformer/mlp/unknown) but doesn't tell us if it's a detector.
   - Recommendation: Try to detect via output shape heuristics (if output is list[dict] with "boxes" key → detection format; if output is [B, N_classes] tensor → classification). Add a "task type" selector in the Run Setup UI as an override for when auto-detection fails.

2. **ONNX model inference integration**
   - What we know: onnxruntime is installed. The sidecar can run ONNX inference with `ort.InferenceSession`.
   - What's unclear: ONNX models have named inputs — we must pass the correct input name (found in model metadata `input_shapes[].name`). Preprocessing needs to match training.
   - Recommendation: Build a separate `_run_onnx_inference(session, images)` function in inference_engine.py that feeds images to the named input and returns output numpy arrays.

3. **SafeTensors inference**
   - What we know: SafeTensors stores weights but not architecture. You cannot run inference from a `.safetensors` file alone — you need the architecture class.
   - What's unclear: The current model registry loads SafeTensors for metadata only. Running inference requires the architecture code to be importable.
   - Recommendation: For Phase 4, gracefully show "SafeTensors inference not supported — architecture class required" in the Run Setup validation. Document this as a known limitation. Full support deferred.

4. **HuggingFace dataset inference adapter**
   - What we know: HuggingFace Arrow datasets return PIL Images and labels via `ds[i]["image"]`, `ds[i]["label"]`. The class names come from `ds.features["label"].names`.
   - What's unclear: Batching is different from a standard torch DataLoader. Need to build a custom collate function.
   - Recommendation: Build `_hf_dataset_to_dataloader()` that wraps a HuggingFace Dataset in a `torch.utils.data.Dataset` shim, then uses a standard `DataLoader`.

---

## Sources

### Primary (HIGH confidence)
- `/lightning-ai/torchmetrics` (Context7) — MetricCollection, MulticlassAccuracy/Precision/Recall/F1/ConfusionMatrix, MeanAveragePrecision update/compute interface, input format requirements
- `https://lightning.ai/docs/torchmetrics/stable/detection/mean_average_precision.html` — MeanAveragePrecision API, preds/target dict format
- `npm view react-konva@18.2.5 peerDependencies` (npm CLI) — confirmed `react: ">=18.0.0"` for 18.x series
- `npm view recharts peerDependencies` (npm CLI) — confirmed React 16/17/18/19 compatibility for recharts 3.x
- `npm view react-konva peerDependencies` (npm CLI) — confirmed latest 19.x requires `react: "^19.2.0"`
- Existing codebase: `sidecar/routers/hub_datasets.py`, `src/hooks/useDownloadProgress.ts` — Phase 3 SSE pattern (HIGH confidence, directly applicable)

### Secondary (MEDIUM confidence)
- `https://docs.pytorch.org/docs/stable/torch_cuda_memory.html` — `torch.cuda.memory_allocated()`, `torch.cuda.max_memory_allocated()` API
- `https://recharts.github.io/en-US/api/BarChart/` — BarChart layout="vertical" API
- `https://konvajs.org/docs/react/index.html` — react-konva Stage/Layer/Rect/onClick pattern

### Tertiary (LOW confidence)
- WebSearch findings on nvidia-smi GPU utilization (psutil cannot read GPU util % — torch.cuda is the right approach for VRAM, not overall GPU %)
- WebSearch findings on model output format detection heuristics

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions verified via npm CLI and Context7
- Architecture: HIGH — directly mirrors established Phase 3 patterns with documented changes
- Pitfalls: HIGH for items derived from existing codebase decisions (threading/asyncio, react-konva versioning); MEDIUM for inference-specific pitfalls (output format detection)
- Metrics API: HIGH — verified via Context7 against torchmetrics 1.8.2

**Research date:** 2026-02-25
**Valid until:** 2026-03-25 (stable libraries; react-konva versioning concern resolved by pinning)
