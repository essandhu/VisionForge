---
status: diagnosed
trigger: "Investigate why dragging and dropping a model file onto the VisionForge registry sidebar adds the model to the registry TWICE"
created: 2026-02-19T00:00:00Z
updated: 2026-02-19T00:00:00Z
---

## Current Focus

hypothesis: CONFIRMED - React StrictMode double-invokes the useEffect in useModelDrop, and the async cleanup race leaves a stale listener active
test: Traced code path through all three files, confirmed StrictMode in main.tsx
expecting: Two listeners registered, both fire on drop
next_action: Report root cause

## Symptoms

expected: Dragging and dropping a model file adds it once to the registry
actual: Model appears twice in the list after a single drag-drop
errors: None reported (functional duplication, not crash)
reproduction: Drag a model file onto the registry sidebar
started: Unknown

## Eliminated

- hypothesis: Multiple useModelDrop hook instances
  evidence: Grep shows only one call site in ModelRegistryPanel.tsx line 48
  timestamp: 2026-02-19

- hypothesis: Both 'enter' and 'drop' event types trigger loading
  evidence: Only 'drop' case calls onFilesDropped (lines 28-38 of useModelDrop.ts); 'over' and 'leave' only toggle isDragOver
  timestamp: 2026-02-19

- hypothesis: Callback identity instability causes effect re-run during drop
  evidence: loadModelFile is useCallback([], []), handleFilesDropped is useCallback([], [onLoadModelFile]); identities are stable across re-renders
  timestamp: 2026-02-19

- hypothesis: loadModelFile itself double-adds to state
  evidence: Single call to setModels with append (line 51 useModelRegistry.ts); no refresh/fetch that would add a second copy
  timestamp: 2026-02-19

## Evidence

- timestamp: 2026-02-19
  checked: src/main.tsx
  found: React.StrictMode wraps App (line 7)
  implication: In dev mode, React 18+ double-invokes effects to detect cleanup issues

- timestamp: 2026-02-19
  checked: src/hooks/useModelDrop.ts lines 16-45
  found: useEffect registers onDragDropEvent inside an async IIFE; cleanup calls unlisten?.() but unlisten is captured BEFORE the await resolves
  implication: When StrictMode simulates unmount during the pending await, cleanup sees unlisten as undefined and does nothing — first listener is leaked

- timestamp: 2026-02-19
  checked: src/hooks/useModelDrop.ts cleanup sequence
  found: StrictMode sequence: (1) mount -> async IIFE starts, unlisten=undefined, (2) simulated unmount -> cleanup runs, unlisten still undefined -> no-op, (3) re-mount -> second async IIFE starts, second listener registered. Result: TWO active listeners.
  implication: Every drop event fires both listeners, calling onFilesDropped twice

- timestamp: 2026-02-19
  checked: src/hooks/useModelRegistry.ts loadModelFile (lines 48-53)
  found: Each call invokes load_model Tauri command (creates DB record) and appends to state array
  implication: Two calls = two DB records + two state entries = model appears twice

## Resolution

root_cause: React StrictMode (src/main.tsx:7) double-invokes the useEffect in useModelDrop.ts (line 16). The effect registers an onDragDropEvent listener via an async IIFE, but the cleanup function captures `unlisten` before the await resolves. When StrictMode simulates unmount-remount, the cleanup sees `unlisten` as undefined and cannot tear down the first listener. The second mount registers a second listener. Both listeners remain active, so a single drop fires the callback twice, calling loadModelFile twice, adding the model to the registry twice.
fix:
verification:
files_changed: []
