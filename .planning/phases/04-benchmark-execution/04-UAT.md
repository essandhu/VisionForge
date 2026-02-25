---
status: resolved
phase: 04-benchmark-execution
source: 04-01-SUMMARY.md, 04-02-SUMMARY.md, 04-03-SUMMARY.md, 04-04-SUMMARY.md, 04-05-SUMMARY.md, 04-06-SUMMARY.md
started: 2026-02-25T21:10:00Z
updated: 2026-02-25T23:00:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Start a Benchmark Run
expected: Navigate to the "Runs" tab. You see a Run Setup form with model dropdown (format badges, param count), dataset dropdown (format badges, sample count), optional run name, batch size (default 16), and device selector (CPU/CUDA/MPS). Select a model and dataset, then click Start. The view switches to a live progress dashboard.
result: issue
reported: "run fails immediately with the following message: Inference failed -- Found no valid file for the classes ann. Supported extensions are: .jpg, .jpeg, .png, .ppm, .bmp, .pgm, .tif, .tiff, .webp. When checking previously loaded datasets, count is accurate but no samples found is shown"
severity: blocker

### 2. Live Progress Dashboard
expected: During a running benchmark you see: an animated progress bar with batch X/Y counter, ETA countdown, and samples/sec stat. A live accuracy preview appears after the first batch completes. Elapsed time ticks up.
result: skipped
reason: can't test until the run actually starts

### 3. Hardware Monitoring
expected: During a running benchmark, below the progress stats you see hardware cards: GPU memory bar (allocated vs peak MB), CPU circular indicator with percentage, and RAM usage in GB. These update in real time.
result: skipped
reason: can't test until the run actually starts

### 4. Cancel a Running Benchmark
expected: While a run is in progress, click the red Cancel button (top-right of the progress dashboard). The run stops and shows an amber "Partial" banner indicating how much was evaluated. Partial results are preserved.
result: skipped
reason: can't test until the run actually starts

### 5. Floating Run Indicator
expected: Start a benchmark run, then switch to the Models or Datasets tab. A small pill appears at the bottom-right with a pulsing blue dot, the run name, and a mini progress bar. When the run completes, it turns green and says "Run Complete -- View Results". Clicking it switches back to the Runs tab.
result: skipped
reason: can't test until the run actually starts

### 6. Run History
expected: After completing or cancelling one or more runs, the Runs tab sidebar shows a list of past runs with color-coded status indicators. Clicking a completed run opens its results view.
result: issue
reported: "failed run is still shown in list with status running"
severity: major

### 7. Top-Level Metrics (Classification)
expected: View a completed classification run. You see stat cards showing accuracy, precision, recall, and F1 as percentages. If it was a detection run, you'd see mAP, mAP@50, mAP@75, and mean IoU instead.
result: skipped
reason: can't test without a completed run

### 8. Per-Class Table
expected: Below the stat cards, a sortable table shows each class with columns: Class name, Precision, Recall, F1, and Support (sample count). Clicking a column header sorts the table by that metric.
result: skipped
reason: can't test without a completed run

### 9. Per-Class Bar Chart
expected: Next to the per-class table, a horizontal bar chart shows class performance. Tabs above the chart let you switch between F1, Precision, and Recall. Bars are sorted descending by the selected metric. Hovering a bar shows a tooltip.
result: skipped
reason: can't test without a completed run

### 10. Confusion Matrix
expected: Below the per-class section, an interactive confusion matrix grid appears. Diagonal cells (correct predictions) are blue, off-diagonal cells (errors) are red. Color intensity reflects count. Hovering a cell shows a tooltip with true class, predicted class, and count.
result: skipped
reason: can't test without a completed run

### 11. Confusion Matrix Drill-Down
expected: Click any cell in the confusion matrix. A slide-out panel appears on the right showing the individual sample predictions for that cell, sorted by confidence (highest first). Each row shows sample index and a confidence bar. Clicking another cell updates the panel.
result: skipped
reason: can't test without a completed run

## Summary

total: 11
passed: 0
issues: 2
pending: 0
skipped: 9

## Gaps

- truth: "User can start a benchmark run by selecting a model and dataset — inference begins successfully"
  status: resolved
  reason: "User reported: run fails immediately with Inference failed -- Found no valid file for the classes ann. Supported extensions are: .jpg, .jpeg, .png, .ppm, .bmp, .pgm, .tif, .tiff, .webp. When checking previously loaded datasets, count is accurate but no samples found is shown"
  severity: blocker
  test: 1
  root_cause: "Three sub-bugs: (1) ImageFolder receives raw dataset root path containing non-class dirs like 'ann' — inference_engine.py line 376 passes dataset_root_path directly to D.ImageFolder(root=...) with no filtering. (2) _get_dataset_cache() in inference_engine.py line 37 imports '_dataset_cache' from dataset_inspector — that symbol doesn't exist; the real cache is '_datasets_cache' in routers/datasets.py, so coco/voc always re-parse from disk. (3) Sidecar's _datasets_cache is ephemeral in-memory dict — after restart, GET /datasets/{id}/samples returns 422, frontend shows 'no samples found' while count from SQLite is correct."
  artifacts:
    - path: "sidecar/services/inference_engine.py"
      issue: "line 376: D.ImageFolder(root=dataset_root_path) with no guard against non-class subdirs like ann/"
    - path: "sidecar/services/inference_engine.py"
      issue: "line 37: imports _dataset_cache from dataset_inspector — wrong module and wrong variable name"
    - path: "sidecar/routers/datasets.py"
      issue: "line 21: _datasets_cache is ephemeral dict, not persisted across restarts"
  missing:
    - "ImageFolder needs to filter or receive a subdirectory that only contains class folders"
    - "Cache import needs to reference correct module and variable name"
    - "Dataset samples endpoint needs to re-inspect on cache miss instead of returning 422"
  debug_session: ".planning/debug/benchmark-ann-imagefolder-error.md"

- truth: "Failed/errored run shows correct error status in the run history list"
  status: resolved
  reason: "User reported: failed run is still shown in list with status running"
  severity: major
  test: 6
  root_cause: "App.tsx has useEffect handlers for runProgress.status === 'complete' and 'cancelled' that call updateRunStatus() to persist to SQLite and refreshRuns() to update the UI — but there is NO equivalent handler for runProgress.status === 'error'. The error status string is already in the type system (runs.ts, useRunProgress.ts, runs.rs) but App.tsx never acts on it."
  artifacts:
    - path: "src/App.tsx"
      issue: "Missing useEffect for runProgress.status === 'error' — no updateRunStatus/refreshRuns/setActiveRunId(null) calls on error"
  missing:
    - "Add useEffect in App.tsx mirroring the 'cancelled' handler but for 'error' status"
  debug_session: ".planning/debug/run-status-stuck-running.md"
