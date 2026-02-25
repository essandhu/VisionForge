---
status: diagnosed
phase: 04-benchmark-execution
source: 04-01-SUMMARY.md, 04-02-SUMMARY.md, 04-03-SUMMARY.md, 04-04-SUMMARY.md, 04-05-SUMMARY.md, 04-06-SUMMARY.md, 04-07-SUMMARY.md, 04-08-SUMMARY.md
started: 2026-02-25T23:10:00Z
updated: 2026-02-25T23:20:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Start a Benchmark Run
expected: Navigate to the "Runs" tab. You see a Run Setup form with model dropdown (format badges, param count), dataset dropdown (format badges, sample count), optional run name, batch size (default 16), and device selector (CPU/CUDA/MPS). Select a model and dataset, then click Start. The view switches to a live progress dashboard.
result: issue
reported: "can't start run - once a previous run in the list is active, there is no way for the user to go back to the screen to start another run"
severity: major

### 2. Live Progress Dashboard
expected: During a running benchmark you see: an animated progress bar with batch X/Y counter, ETA countdown, and samples/sec stat. A live accuracy preview appears after the first batch completes. Elapsed time ticks up.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

### 3. Hardware Monitoring
expected: During a running benchmark, below the progress stats you see hardware cards: GPU memory bar (allocated vs peak MB), CPU circular indicator with percentage, and RAM usage in GB. These update in real time.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

### 4. Cancel a Running Benchmark
expected: While a run is in progress, click the red Cancel button (top-right of the progress dashboard). The run stops and shows an amber "Partial" banner indicating how much was evaluated. Partial results are preserved.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

### 5. Floating Run Indicator
expected: Start a benchmark run, then switch to the Models or Datasets tab. A small pill appears at the bottom-right with a pulsing blue dot, the run name, and a mini progress bar. When the run completes, it turns green and says "Run Complete -- View Results". Clicking it switches back to the Runs tab.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

### 6. Run History
expected: After completing or cancelling one or more runs, the Runs tab sidebar shows a list of past runs with color-coded status indicators. Clicking a completed run opens its results view.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

### 7. Top-Level Metrics (Classification)
expected: View a completed classification run. You see stat cards showing accuracy, precision, recall, and F1 as percentages. If it was a detection run, you'd see mAP, mAP@50, mAP@75, and mean IoU instead.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

### 8. Per-Class Table
expected: Below the stat cards, a sortable table shows each class with columns: Class name, Precision, Recall, F1, and Support (sample count). Clicking a column header sorts the table by that metric.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

### 9. Per-Class Bar Chart
expected: Next to the per-class table, a horizontal bar chart shows class performance. Tabs above the chart let you switch between F1, Precision, and Recall. Bars are sorted descending by the selected metric. Hovering a bar shows a tooltip.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

### 10. Confusion Matrix
expected: Below the per-class section, an interactive confusion matrix grid appears. Diagonal cells (correct predictions) are blue, off-diagonal cells (errors) are red. Color intensity reflects count. Hovering a cell shows a tooltip with true class, predicted class, and count.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

### 11. Confusion Matrix Drill-Down
expected: Click any cell in the confusion matrix. A slide-out panel appears on the right showing the individual sample predictions for that cell, sorted by confidence (highest first). Each row shows sample index and a confidence bar. Clicking another cell updates the panel.
result: skipped
reason: can't start any runs due to Test 1 navigation issue

## Summary

total: 11
passed: 0
issues: 1
pending: 0
skipped: 10

## Gaps

- truth: "User can navigate back to the Run Setup form to start a new benchmark run after a previous run is selected or active"
  status: failed
  reason: "User reported: can't start run - once a previous run in the list is active, there is no way for the user to go back to the screen to start another run"
  severity: major
  test: 1
  root_cause: "selectedRunId in useRunRegistry is set by two paths (run completion and sidebar click) but never cleared by any user-accessible UI action. Once set, renderMainPanel priority chain makes RunSetupPanel permanently unreachable. No 'New Run' button exists in sidebar or RunResultsView. Bonus: RunProgressDashboard 'View Results' button fires onViewResults which is wired as a no-op."
  artifacts:
    - path: "src/App.tsx"
      issue: "Benchmark sidebar has no 'New Run' button; onViewResults handler is a no-op; sidebar click only sets selectedRunId, never clears it"
    - path: "src/components/BenchmarkRun/RunResultsView.tsx"
      issue: "No onNewRun/onBack prop or button — component is a navigation dead end"
  missing:
    - "Add '+ New Run' button to benchmark sidebar that calls selectRun(null)"
    - "Add onNewRun prop to RunResultsView with a back/new-run button in its header"
    - "Fix onViewResults handler on RunProgressDashboard to call setActiveRunId(null); selectRun(runId)"
  debug_session: ".planning/debug/no-new-run-navigation.md"
