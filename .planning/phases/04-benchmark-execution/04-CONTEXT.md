# Phase 4: Benchmark Execution - Context

**Gathered:** 2026-02-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Users can run a complete inference evaluation on a loaded model and dataset, monitor progress in real time, cancel if needed, and view standard accuracy metrics and an interactive confusion matrix when done. This phase delivers the core evaluation loop — model + dataset in, metrics + confusion matrix out.

Requirements: BENCH-01, BENCH-02, BENCH-03, BENCH-04.
Depends on: Phase 2 (Model Registry), Phase 3 (Dataset Registry).

</domain>

<decisions>
## Implementation Decisions

### Run setup & configuration
- Dedicated "Run" page where user selects model + dataset from dropdowns, configures settings, and clicks Start
- Run naming is optional — auto-generated default (e.g., "ResNet50 x COCO — Feb 25") but user can type a custom name before starting

### Claude's Discretion: Run parameters
- Claude decides which parameters to expose (batch size, device, confidence threshold, etc.) and sensible defaults
- Claude decides validation behavior when model and dataset may be incompatible

### Progress & cancellation UX
- Progress view shows all three tiers: core stats (progress bar, batches completed/total, ETA, samples/sec), live metrics preview (running accuracy/loss updating as batches complete), and GPU/memory utilization
- Progress lives on the Run page as a full dashboard, but a minimal floating indicator persists if user navigates away to browse models/datasets
- Completion behavior: auto-navigate to results if user is on the progress page; toast notification with "View Results" if they navigated away

### Claude's Discretion: Cancellation
- Claude decides cancellation UX (confirmation dialog vs instant cancel)
- Partial results must be preserved up to the cancellation point

### Metrics dashboard layout
- Run metadata (model name, dataset, duration, timestamp) displayed as a header section above metrics
- Per-class performance: sortable table on one side with a separate bar chart visualization on the other — side by side layout
- Partial results (from cancelled runs) clearly marked with a badge/banner showing "Partial — X% of samples evaluated"

### Claude's Discretion: Metrics summary
- Claude decides top-level metrics presentation (stat cards, summary table, or mixed)

### Confusion matrix interaction
- Claude has full discretion on: cell drill-down interaction (slide-out panel, modal, or navigation), matrix scale handling for many classes, placement within the results view (tabs vs scrollable section), and visual treatment (color scheme for diagonal vs off-diagonal)
- The matrix must be interactive — clicking a cell shows the responsible samples

</decisions>

<specifics>
## Specific Ideas

- Progress should feel comprehensive — the user wants to see what their hardware is doing (GPU/memory) alongside inference progress and live metric updates
- When navigating away during a run, a floating indicator should keep the user informed without being intrusive
- Completion notification should be context-aware (auto-navigate vs toast depending on where the user is)
- Per-class breakdown should use side-by-side layout (table + chart) rather than inline bars — gives more room for both data and visualization

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 04-benchmark-execution*
*Context gathered: 2026-02-25*
