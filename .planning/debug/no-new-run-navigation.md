---
status: resolved
trigger: "can't start run - once a previous run in the list is active, there is no way for the user to go back to the screen to start another run"
created: 2026-02-25T00:00:00Z
updated: 2026-02-25T00:00:00Z
---

## Current Focus

hypothesis: CONFIRMED — selectedRunId is never cleared by any user-accessible UI action, locking the main panel into RunResultsView permanently.
test: Traced all code paths that read/write selectedRunId and all UI surfaces on the benchmark tab.
expecting: No "New Run" button, no deselect affordance, no sidebar clear action exists.
next_action: DONE — diagnosis complete, findings documented below.

## Symptoms

expected: User can navigate back to RunSetupPanel (the "New Benchmark Run" form) after viewing a completed run's results.
actual: Once any run is clicked in the sidebar (or a run completes and auto-selects), selectedRunId is set and there is no UI element to clear it. The main panel is permanently locked to RunResultsView.
errors: No error — it is a missing navigation path (UI dead end).
reproduction: 1. Start a benchmark run. 2. Run completes — app auto-selects it via selectRun(runId) in the useEffect in App.tsx. 3. RunResultsView is now showing. 4. No button exists to return to RunSetupPanel.
started: By design gap — feature was never implemented.

## Eliminated

- hypothesis: selectedRunId might be auto-cleared after a timeout or some other effect.
  evidence: useRunRegistry only clears selectedRunId in deleteRunEntry (when the run is deleted, not just deselected). No timer, no auto-clear.
  timestamp: 2026-02-25

- hypothesis: There might be a "New Run" or "Back" button somewhere in RunResultsView or the sidebar.
  evidence: Read all of RunResultsView.tsx — the component accepts no onBack/onNewRun prop and renders none. The benchmark sidebar in App.tsx (lines 348–384) renders only a run list with no header, no "New Run" button, no deselect affordance.
  timestamp: 2026-02-25

- hypothesis: Clicking an already-selected run in the sidebar might toggle/deselect it.
  evidence: App.tsx line 359: `if (r.id !== activeRunId) selectRun(r.id)` — clicking any non-active run just re-selects it (selectedRunId stays set). There is no toggle or deselect branch.
  timestamp: 2026-02-25

## Evidence

- timestamp: 2026-02-25
  checked: App.tsx renderMainPanel() — lines 230–270
  found: Three-branch priority logic. Branch order: (1) activeRunId → RunProgressDashboard, (2) selectedRunId → RunResultsView, (3) default → RunSetupPanel. The default branch is unreachable as long as selectedRunId is non-null.
  implication: Any code path that sets selectedRunId and never clears it permanently blocks access to RunSetupPanel.

- timestamp: 2026-02-25
  checked: App.tsx useEffect for run completion — lines 63–105
  found: On run completion: calls setActiveRunId(null) then selectRun(runId). This intentionally transitions the panel from RunProgressDashboard to RunResultsView. After this, selectedRunId = runId and there is no subsequent clear.
  implication: Every successful run auto-locks the user into RunResultsView. This is the primary trigger for the reported bug.

- timestamp: 2026-02-25
  checked: useRunRegistry.ts — selectRun function (lines 106–108) and deleteRunEntry (lines 110–117)
  found: selectRun(id) is a one-directional setter. It accepts null (the type is `string | null`) but there is no caller in App.tsx that ever passes null. deleteRunEntry is the only place that calls setSelectedRunId(null), and only when the run is physically deleted.
  implication: The hook IS capable of deselecting (selectRun(null)), but no UI surface in App.tsx ever invokes it with null.

- timestamp: 2026-02-25
  checked: Benchmark sidebar in App.tsx — lines 348–384
  found: The sidebar renders a scrollable list of run buttons. No header, no "New Run" button, no "+" icon. Each button click calls selectRun(r.id) — only sets, never clears.
  implication: There is no affordance in the sidebar to navigate away from a selected run.

- timestamp: 2026-02-25
  checked: RunResultsView.tsx — full component (lines 1–267)
  found: Component accepts only { run, modelName, datasetName }. No onBack, onNewRun, or onDeselect prop. The component renders run metadata, metrics, per-class table, bar chart, and confusion matrix — no navigation controls whatsoever.
  implication: RunResultsView is a dead end. No egress path back to RunSetupPanel exists within the component itself.

- timestamp: 2026-02-25
  checked: RunProgressDashboard.tsx — onViewResults prop usage
  found: onViewResults is passed to the dashboard (lines 238–241 of App.tsx) but the handler body is empty (comment says "Results view is Plan 04 — for now just stay on dashboard"). The button inside RunProgressDashboard does fire onViewResults, but the no-op handler means nothing happens.
  implication: Secondary issue — the "View Results" button on the dashboard does nothing (dead code), but this is separate from the main navigation bug.

## Resolution

root_cause: |
  selectedRunId in useRunRegistry is set whenever a run completes (auto-selected in App.tsx useEffect) or when
  the user clicks a run in the sidebar. Once set, there is no UI element that calls selectRun(null) to clear it.
  The three-branch renderMainPanel() logic in App.tsx means RunSetupPanel (branch 3) is permanently unreachable
  as long as selectedRunId is non-null. The benchmark sidebar has no "New Run" button and no deselect mechanism.

fix: NOT APPLIED — diagnosis only task.

verification: N/A

files_changed: []

---

## Fix Direction (for implementation phase)

Two changes are needed — one in the sidebar, one in RunResultsView:

**Change 1 — Add "New Run" button to benchmark sidebar (App.tsx)**

In the benchmark tab sidebar section (around line 348), add a header row with a "New Run" button that
calls `selectRun(null)`. This gives the user an explicit affordance to leave any selected run and return
to RunSetupPanel.

Approximate location — the empty `<div className="flex flex-col h-full overflow-y-auto p-3">` block should
gain a sticky header:

```tsx
<div className="flex flex-col h-full">
  {/* Sticky header with "New Run" action */}
  <div className="flex items-center justify-between px-3 py-2 border-b border-gray-800 shrink-0">
    <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">Runs</span>
    <button
      onClick={() => selectRun(null)}
      className="text-xs text-blue-400 hover:text-blue-300 transition-colors"
    >
      + New Run
    </button>
  </div>
  {/* existing run list ... */}
</div>
```

**Change 2 — Add "New Run" / "Back" button to RunResultsView (RunResultsView.tsx + App.tsx)**

Add an `onNewRun?: () => void` prop to RunResultsView. In the metadata header section (around line 138),
add a "New Run" button in the top-right area. In App.tsx, pass `onNewRun={() => selectRun(null)}` to
the RunResultsView render call.

**Change 3 (bonus) — Fix the dead onViewResults handler**

App.tsx lines 238–241: the `onViewResults` callback inside RunProgressDashboard is a no-op. It should
be wired to transition from the live dashboard to the results view:
```tsx
onViewResults={() => {
  const runId = activeRunId;
  setActiveRunId(null);
  selectRun(runId);
}}
```
(Currently this transition only happens automatically via the SSE-complete useEffect, not on button click.)
