---
status: resolved
trigger: "Investigate why a failed/errored benchmark run still shows 'running' status in the sidebar run history list instead of updating to 'error' or 'failed'."
created: 2026-02-25T00:00:00Z
updated: 2026-02-25T23:00:00Z
---

## Current Focus

hypothesis: CONFIRMED — App.tsx has no useEffect that handles the 'error' status from useRunProgress.
test: Read all four files in full and trace the error path end-to-end.
expecting: Missing useEffect for error status means updateRunStatus is never called and activeRunId is never cleared.
next_action: DONE — diagnosis complete.

## Symptoms

expected: When inference fails, the run entry in the sidebar shows "error" status.
actual: The run entry keeps showing "running" status indefinitely.
errors: Inference fails immediately with an inference error (e.g. model load failure, dataset load failure).
reproduction: Start a benchmark run that fails early in the inference worker.
started: Presumably from the beginning — the error handling path was never implemented.

## Eliminated

- hypothesis: The sidecar does not emit an SSE error event on inference failure.
  evidence: inference_engine.py lines 886-892 — the top-level `except Exception` block
            posts `{"type": "error", "run_id": ..., "error": str(exc)}` to the queue.
            runs.py lines 215-219 — the SSE stream generator yields event_type="error"
            and then closes the stream. The sidecar path is fully correct.
  timestamp: 2026-02-25

- hypothesis: useRunProgress does not handle the SSE error event.
  evidence: useRunProgress.ts lines 180-202 — the `es.addEventListener('error', ...)` block
            correctly guards on `typeof me.data === 'string'`, parses the JSON payload,
            and sets state to `{ status: 'error', error: '...' }`. The hook path is correct.
  timestamp: 2026-02-25

## Evidence

- timestamp: 2026-02-25
  checked: sidecar/services/inference_engine.py lines 886-892
  found: Top-level try/except in run_inference() catches all exceptions and posts
         {"type": "error", "run_id": run_id, "error": str(exc)} to the queue.
  implication: The sidecar DOES emit an SSE error event when inference fails.

- timestamp: 2026-02-25
  checked: sidecar/routers/runs.py lines 215-219 (event_generator)
  found: `yield {"event": event_type, "data": json.dumps(event)}` fires for event_type="error",
         followed immediately by `_active_runs.pop(run_id, None)` and `return`.
  implication: The SSE stream correctly delivers the error event to the frontend and then closes.

- timestamp: 2026-02-25
  checked: src/hooks/useRunProgress.ts lines 180-202
  found: `es.addEventListener('error', ...)` fires on named "error" events.
         The guard `typeof me.data === 'string'` differentiates server-sent errors
         (which have data) from connection-level errors (which don't). When data
         is present, state transitions to `{ status: 'error', error: '...' }`.
         Then `es.close()` is called.
  implication: useRunProgress CORRECTLY transitions to error status when the SSE error
               event is received. runProgress.status WILL become 'error' in the UI.

- timestamp: 2026-02-25
  checked: src/App.tsx lines 63-139 (the two useEffects for run lifecycle)
  found: useEffect at line 63 handles `runProgress.status === 'complete'`.
         useEffect at line 108 handles `runProgress.status === 'cancelled'`.
         There is NO useEffect that handles `runProgress.status === 'error'`.
  implication: When runProgress.status becomes 'error', nothing happens at the App level:
               1. updateRunStatus() is NEVER called — SQLite row stays "running"
               2. refreshRuns() is NEVER called — runs[] array is never reloaded
               3. setActiveRunId(null) is NEVER called — activeRunId stays set
               4. The run entry in useRunRegistry.runs[] was optimistically set to
                  "running" by startBenchmarkRun() and is never updated to "error"

- timestamp: 2026-02-25
  checked: src/hooks/useRunRegistry.ts lines 77-88 (startBenchmarkRun)
  found: `setRuns((prev) => [run, ...prev])` adds the stub run with status="running".
         There is no mechanism in useRunRegistry to independently watch runProgress
         and update the run's status — that coupling only happens in App.tsx's useEffects.
  implication: The only path that updates a run's status in the local `runs[]` array
               is (a) refreshRuns() re-fetching from SQLite, or (b) cancelRun()'s
               optimistic update (line 101-103). Neither fires on error.

- timestamp: 2026-02-25
  checked: src/App.tsx line 338-342 (sidebar run list rendering)
  found: `r.status` is read directly from the `runs[]` array in useRunRegistry state.
         Since runs[] is never refreshed after an error, the row shows "running" forever.
  implication: The sidebar displays stale "running" state because the underlying data
               source (runs[]) was never updated.

## Resolution

root_cause: |
  App.tsx is missing a useEffect that handles `runProgress.status === 'error'`.

  The complete and cancelled paths each have a dedicated useEffect that:
    1. Calls updateRunStatus() to persist the terminal state to SQLite
    2. Calls refreshRuns() to reload the runs[] array from SQLite
    3. Calls setActiveRunId(null) to clear the active run

  The error path has none of this. When the inference engine fails:
    - The sidecar emits an SSE "error" event (CORRECT)
    - useRunProgress transitions to status='error' (CORRECT)
    - App.tsx detects the status change: MISSING
    - updateRunStatus() is never called: SQLite row stays "running"
    - refreshRuns() is never called: runs[] stays stale with "running"
    - setActiveRunId(null) is never called: activeRunId stays set, keeping the
      RunProgressDashboard rendered instead of falling through to setup/results

  The sidebar reads status directly from runs[] which still has the optimistic
  "running" value from startBenchmarkRun(). Since refreshRuns() is never called,
  this value is never corrected.

  Secondary effect: activeRunId is never cleared, so the benchmark tab continues
  showing the RunProgressDashboard instead of the run list or results view.

fix: |
  Add a third useEffect in App.tsx mirroring the 'complete' and 'cancelled' handlers,
  watching for runProgress.status === 'error'. It should:
    1. Call updateRunStatus(activeRunId, 'error', {}, [], [], [], null) to persist
       the error state to SQLite. (The Rust update_run_status command already accepts
       any status string including 'error' — no Rust changes needed.)
    2. Call refreshRuns() to reload runs[] so the sidebar shows "error".
    3. Call setActiveRunId(null) to clear the active run.
    4. Optionally call selectRun(runId) to auto-navigate to the failed run.

  Note: The 'error' status string is already in the Run type union in src/lib/runs.ts
  (line 11: `status: 'running' | 'complete' | 'cancelled' | 'error'`), so no type
  changes are needed anywhere.

verification: not yet applied
files_changed: []
