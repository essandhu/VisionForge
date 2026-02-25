---
phase: 04-benchmark-execution
plan: 03
subsystem: benchmark-run-ui
tags: [react, typescript, sse, hooks, tailwind, benchmark, realtime]
dependency_graph:
  requires: [04-01, 04-02]
  provides: [run-setup-ui, run-progress-ui, floating-indicator, run-registry-hook, run-progress-hook]
  affects: [04-04, 04-05]
tech_stack:
  added: []
  patterns: [SSE-EventSource-hook, optimistic-state, hoisted-hook-at-root, css-animated-progress-bar, svg-circular-indicator]
key_files:
  created:
    - src/hooks/useRunProgress.ts
    - src/hooks/useRunRegistry.ts
    - src/components/BenchmarkRun/RunSetupPanel.tsx
    - src/components/BenchmarkRun/RunProgressDashboard.tsx
    - src/components/BenchmarkRun/FloatingRunIndicator.tsx
  modified:
    - src/App.tsx
decisions:
  - "useRunProgress hoisted to App.tsx root alongside useRunRegistry — avoids duplicate SSE connections when FloatingRunIndicator and RunProgressDashboard both need live progress state"
  - "cancelRun uses DELETE /runs/{id}/cancel via plain fetch (sidecar-only endpoint) rather than Tauri invoke — cancel has no SQLite side-effect at call time; Rust command not needed"
  - "Cancel button uses instant cancel (no confirmation dialog) — run preserves partial results, so cancellation is non-destructive; dialog adds friction per plan decision"
  - "Completion effect calls updateRunStatus BEFORE selectRun — prevents Plan 04's results view from calling getRun() and getting the stub row with empty metrics"
  - "useEffect on runProgress.status for complete/cancel wiring — avoids prop-drilling onComplete callback through useRunProgress while keeping persistence logic co-located in App.tsx"
metrics:
  duration: 4 min
  completed: 2026-02-25
  tasks_completed: 2
  files_created: 5
  files_modified: 1
---

# Phase 04 Plan 03: Benchmark Run UI Summary

Complete Run Setup and Progress UI: SSE progress hook, run registry hook, model/dataset setup form, three-tier live progress dashboard, floating background run indicator, and App.tsx 3-tab benchmark integration with SQLite result persistence on completion/cancel.

## What Was Built

### Task 1: useRunProgress and useRunRegistry Hooks

**`src/hooks/useRunProgress.ts`** — SSE hook mirroring `useDownloadProgress.ts` pattern:
- `RunProgressState` interface with full inference stats: status, progress, batchesDone/totalBatches, etaSeconds, samplesPerSec, gpuMemoryMb (allocated/peak), cpuPercent, ramMb, liveMetrics, finalMetrics, perClass, confusionMatrix, predictions, durationSecs, error
- EventSource connected to `${SIDECAR_URL}/runs/${runId}/stream`
- Named event listeners for `progress`, `complete`, `heartbeat`, `error`
- Error discrimination pattern (`typeof event.data === 'string'`) preventing false stream closure on connection-level errors
- retryCount with 3 retries for connection-level failures
- isMountedRef cleanup on unmount
- Resets to idle state when runId is cleared

**`src/hooks/useRunRegistry.ts`** — Run CRUD state management:
- State: `runs: Run[]`, `loading`, `activeRunId`, `selectedRunId`
- `startBenchmarkRun()`: calls `startRun()` invoke wrapper, optimistically adds run to list, sets activeRunId
- `cancelRun()`: DELETE to `/runs/{id}/cancel` via plain fetch (sidecar-only), optimistically updates local status to 'cancelled'
- `selectRun()`, `deleteRunEntry()`, `refreshRuns()`, `setActiveRunId()` exposed for App.tsx control
- useEffect on mount calls refreshRuns() to load existing run history

### Task 2: Components and App.tsx Integration

**`src/components/BenchmarkRun/RunSetupPanel.tsx`** — Run configuration form:
- Model dropdown with format badges (TorchScript/ONNX/State Dict/SafeTensors) and parameter count display
- Dataset dropdown with format badges (COCO/VOC/ImageNet/HuggingFace), sample count, auto-detected task type
- Optional run name input with auto-generated placeholder ("ModelName x DatasetName -- Feb 25")
- Batch size number input (1-128, default 16)
- Device radio buttons (CPU/CUDA/MPS)
- SafeTensors warning banner (inference requires architecture class)
- Start button disabled when no model/dataset selected or safetensors format
- Loading state during startBenchmarkRun (no false double-submit)

**`src/components/BenchmarkRun/RunProgressDashboard.tsx`** — Three-tier progress view:
- Tier 1 (Core Stats): animated CSS progress bar (blue fill, 500ms transition), batch X/Y counter, ETA countdown via formatDuration, samples/sec
- Tier 2 (Live Metrics): live accuracy stat card ("78.3% accuracy") with "Calculating..." until first batch, elapsed time card
- Tier 3 (Hardware): GPU memory mini-bar (allocated vs peak MB, violet fill), CPU circular SVG indicator (rotated -90deg, blue arc), RAM GB display
- Cancel button (red, top-right, instant cancel — no confirmation dialog)
- Status banners: green success on complete with "View Results" button; amber "Partial — X% evaluated" on cancel; red error banner
- Header shows run name, task type, device, batch size

**`src/components/BenchmarkRun/FloatingRunIndicator.tsx`** — Background run pill:
- Fixed bottom-right position (above StatusBar), pill-shaped with border
- Pulsing blue dot during running, solid green/amber/red on complete/cancelled/error
- Run name (truncated to 24 chars), status label ("Run Complete — View Results" on complete)
- Mini progress bar (visible during running only)
- Color-coded border and background per status
- Clicking calls `handleFloatingIndicatorClick()` which sets activeTab='benchmark'

**`src/App.tsx`** — Benchmark tab integration:
- Extended `SidebarTab` to `'models' | 'datasets' | 'benchmark'`
- "Runs" tab with pulsing dot indicator when active run in background
- `useRunRegistry(models, datasets)` instantiated at App root
- `useRunProgress(activeRunId)` instantiated at App root (hoisted — avoids duplicate SSE connections)
- `renderMainPanel()` benchmark branch: active run → RunProgressDashboard; selected completed run → placeholder (Plan 04-04); default → RunSetupPanel
- Runs tab sidebar: run history list with status color indicators (future full list view in 04-04/05)
- Completion useEffect: `updateRunStatus('complete', ...)` → `refreshRuns()` → `selectRun(runId)` → `setActiveRunId(null)`
- Cancel useEffect: same pattern with `'cancelled'` status
- FloatingRunIndicator rendered when `activeRunId !== null && activeTab !== 'benchmark'`

## Verification Results

- `npx tsc --noEmit` — PASSED (0 errors, 0 warnings)
- All 6 new/modified files compile cleanly
- All BenchmarkRun components export named exports as plan specified
- useRunProgress hook connects to SSE `/runs/{runId}/stream` endpoint
- useRunRegistry hook manages run lifecycle with start/cancel/select/delete

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed wrong ModelMetadata field name**
- **Found during:** Task 2 (TypeScript check)
- **Issue:** Used `selectedModel.metadata?.param_count` but ModelMetadata interface uses `total_parameters`
- **Fix:** Changed both references to `total_parameters` in RunSetupPanel.tsx
- **Files modified:** `src/components/BenchmarkRun/RunSetupPanel.tsx`
- **Commit:** c1b2514

### Implementation Clarifications (not deviations)

**formatBadge() maps format IDs to display strings** — Model format values use hyphens (`pytorch-torchscript`, `pytorch-state-dict`) rather than plain identifiers; added switch statement to map them to human-readable badges ("TorchScript", "State Dict", etc.). Consistent with existing model registry badge patterns.

**Runs tab sidebar shows run history list** — Plan specified "benchmark case" in renderMainPanel but didn't specify the sidebar content. Added a simple run history list (click to select for results view) consistent with Models/Datasets tab sidebar patterns. Full run list with more detail planned for 04-04/05.

## Self-Check: PASSED

| Artifact | Status |
|----------|--------|
| src/hooks/useRunProgress.ts | FOUND |
| src/hooks/useRunRegistry.ts | FOUND |
| src/components/BenchmarkRun/RunSetupPanel.tsx | FOUND |
| src/components/BenchmarkRun/RunProgressDashboard.tsx | FOUND |
| src/components/BenchmarkRun/FloatingRunIndicator.tsx | FOUND |
| src/App.tsx (3 tabs, benchmark wiring) | FOUND |
| Commit ffc815e (Task 1: hooks) | FOUND |
| Commit c1b2514 (Task 2: components + App.tsx) | FOUND |
| npx tsc --noEmit passes | VERIFIED |
