---
phase: 02-model-registry
plan: 02
subsystem: ui
tags: [react, tauri, typescript, dialog, drag-drop, resizable-panels, model-registry]

# Dependency graph
requires:
  - phase: 02-01
    provides: Tauri commands load_model/list_models/delete_model/update_model, SQLite models table, POST /models/inspect FastAPI endpoint

provides:
  - ModelRegistryPanel left sidebar with Load Model button (native file dialog) and drag-drop support
  - ModelList scrollable list of ModelCard rows
  - ModelCard with format badge, parameter count, architecture type, file size, source indicator, and remove menu
  - DiskUsageSummary footer showing total model count and aggregate disk usage
  - useModelRegistry hook: CRUD state management (load, remove, select, refresh) sorted by created_at DESC
  - useModelDrop hook: Tauri onDragDropEvent with .pt/.pth/.onnx/.safetensors extension filtering
  - src/lib/models.ts: typed API client (Model/ModelMetadata/LayerEntry interfaces, invoke wrappers, formatParams/formatBytes utilities)
  - App.tsx: resizable panel layout (Group/Panel/Separator from react-resizable-panels v4, 25/75 split)

affects: [02-03, 02-04, 02-05, 03-inference, 04-annotation]

# Tech tracking
tech-stack:
  added:
    - "@tauri-apps/plugin-dialog@2.6.0 (native OS file picker for model file selection)"
    - "react-resizable-panels@4.6.4 (draggable sidebar resize handle)"
    - "tauri-plugin-dialog v2 (Rust crate — rfd backend for native dialogs)"
  patterns:
    - "Props-down model: useModelRegistry hoisted in App.tsx, state passed as props to ModelRegistryPanel — avoids duplicate Tauri invoke state"
    - "Inline error pattern: load errors shown as dismissable red banner below toolbar, not toast notifications"
    - "Drag-drop via Tauri onDragDropEvent: over/drop/leave events drive isDragOver state; drop filters by extension before calling onFilesDropped"
    - "Format badge pattern: per-format color-coded pill (PyTorch=orange, ONNX=blue, SafeTensors=green) in ModelCard"

key-files:
  created:
    - src/lib/models.ts
    - src/hooks/useModelRegistry.ts
    - src/hooks/useModelDrop.ts
    - src/components/ModelRegistry/ModelRegistryPanel.tsx
    - src/components/ModelRegistry/ModelList.tsx
    - src/components/ModelRegistry/ModelCard.tsx
    - src/components/ModelRegistry/DiskUsageSummary.tsx
  modified:
    - src/App.tsx
    - src-tauri/Cargo.toml
    - src-tauri/src/lib.rs
    - src-tauri/capabilities/default.json
    - package.json

key-decisions:
  - "react-resizable-panels v4 API uses Group/Panel/Separator and orientation= (not PanelGroup/PanelResizeHandle/direction=) — auto-fixed during execution"
  - "useModelRegistry hoisted to App.tsx root (not inside ModelRegistryPanel) — same pattern as useSidecarHealth; prevents duplicate Tauri state"
  - "Tauri onDragDropEvent used for drag-drop (not HTML5 drag events) — required for native file paths; HTML5 drag events only give File objects with sandboxed paths"
  - "Extension filter on drop: regex /\\.(pt|pth|onnx|safetensors)$/i applied to dropped paths before invoking load_model"
  - "DragDropEvent type has enter/over/drop/leave (no 'cancelled') — auto-fixed TS error by removing 'cancelled' from type comparison"

patterns-established:
  - "Model format badge: always show format as colored pill with format-specific colors in model cards"
  - "Empty state: icon + description + primary action button when list is empty"
  - "Resizable layout: use react-resizable-panels Group/Panel/Separator with orientation= for any split-pane UI"

requirements-completed: [MODL-01, MODL-02, MODL-03, MODL-05]

# Metrics
duration: 4min
completed: 2026-02-19
---

# Phase 2 Plan 02: Model Registry Frontend Summary

**Resizable sidebar model registry with native file dialog loading, Tauri drag-drop, and ModelCard list showing format badges, parameter counts, architecture types, and disk usage footer**

## Performance

- **Duration:** ~4 min
- **Started:** 2026-02-19T07:05:41Z
- **Completed:** 2026-02-19T07:13:01Z
- **Tasks:** 2
- **Files modified:** 12

## Accomplishments

- Created complete model API layer (`src/lib/models.ts`) with typed Model/ModelMetadata/LayerEntry interfaces, four Tauri invoke wrappers (loadModel, listModels, deleteModel, updateModel), and formatParams/formatBytes formatting utilities
- Built useModelRegistry hook with CRUD state management (load, remove, select, refresh), sorted by created_at DESC, error forwarding to callers
- Built useModelDrop hook using `getCurrentWebview().onDragDropEvent()` with extension filtering for .pt/.pth/.onnx/.safetensors files
- Created the full ModelRegistry component tree: ModelRegistryPanel (toolbar + drag-drop overlay + inline errors + empty state), ModelList (scrollable mapper), ModelCard (format badges, param count, arch type, file size, kebab menu), DiskUsageSummary (count + aggregate size footer)
- Updated App.tsx to use react-resizable-panels v4 Group/Panel/Separator layout (25/75 split, 15% min, 40% max for sidebar), hoisting useModelRegistry at App root level

## Task Commits

Each task was committed atomically:

1. **Task 1: Install dependencies, configure dialog plugin, and create model API + hooks** - `d94c7be` (feat)
2. **Task 2: Build model registry sidebar UI with list view, format badges, and App.tsx layout** - `a6415ce` (feat)

## Files Created/Modified

- `src/lib/models.ts` - Model/ModelMetadata/LayerEntry TypeScript interfaces; loadModel/listModels/deleteModel/updateModel invoke wrappers; formatParams/formatBytes utilities
- `src/hooks/useModelRegistry.ts` - CRUD hook: loads on mount, loadModelFile adds to list and selects, removeModel deletes and clears selection, sorted by created_at DESC
- `src/hooks/useModelDrop.ts` - Tauri onDragDropEvent hook with over/drop/leave handling and .pt/.pth/.onnx/.safetensors extension filtering
- `src/components/ModelRegistry/ModelRegistryPanel.tsx` - Left sidebar container: toolbar with Load Model button (plugin-dialog open()), drag-over overlay, inline dismissable error banner, empty state with CTA
- `src/components/ModelRegistry/ModelList.tsx` - Scrollable list mapping Model[] to ModelCard components
- `src/components/ModelRegistry/ModelCard.tsx` - Single model row: format badge (PyTorch=orange, ONNX=blue, SafeTensors=green), param count, architecture type, file size, kebab menu with Remove option
- `src/components/ModelRegistry/DiskUsageSummary.tsx` - Footer with model count and sum of file_size_bytes formatted human-readable
- `src/App.tsx` - Replaced flex layout with react-resizable-panels Group/Panel/Separator, hoisted useModelRegistry, passes state as props to ModelRegistryPanel
- `src-tauri/Cargo.toml` - Added tauri-plugin-dialog = "2"
- `src-tauri/src/lib.rs` - Added .plugin(tauri_plugin_dialog::init()) to builder chain
- `src-tauri/capabilities/default.json` - Added "dialog:allow-open" permission
- `package.json` + `package-lock.json` - Added @tauri-apps/plugin-dialog, react-resizable-panels

## Decisions Made

- **useModelRegistry hoisted to App.tsx** — same props-down pattern as useSidecarHealth; avoids duplicate Tauri IPC state and keeps model selection shared between sidebar and (future) detail panel
- **Inline errors (not toasts)** — load errors appear as dismissable red banner below the toolbar per pre-established discretion decision; makes error context obvious in the panel where the action occurred
- **Drag-drop via Tauri events** — HTML5 dragover events give sandboxed File objects (no real path); Tauri `onDragDropEvent` provides the actual filesystem path needed for `load_model` invoke

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed react-resizable-panels v4 API mismatch**
- **Found during:** Task 2 (App.tsx layout update)
- **Issue:** Plan specified `PanelGroup`, `PanelResizeHandle`, and `direction="horizontal"` which are v3 API names. The installed v4.6.4 package exports `Group`, `Panel`, `Separator` and uses `orientation=` instead of `direction=`
- **Fix:** Import `Group as PanelGroup`, `Separator as PanelResizeHandle`; change `direction="horizontal"` to `orientation="horizontal"`
- **Files modified:** `src/App.tsx`
- **Verification:** `npx tsc --noEmit` passes, `npm run build` succeeds
- **Committed in:** a6415ce (Task 2 commit)

**2. [Rule 1 - Bug] Fixed DragDropEvent 'cancelled' type not in Tauri API**
- **Found during:** Task 1 (useModelDrop.ts creation)
- **Issue:** Plan specified handling `type === 'cancelled'` but the Tauri `DragDropEvent` discriminated union only has `'enter' | 'over' | 'drop' | 'leave'` — TypeScript error TS2367 (no overlap)
- **Fix:** Removed `'cancelled'` from the type comparison; `'leave'` covers the drag-exit case
- **Files modified:** `src/hooks/useModelDrop.ts`
- **Verification:** `npx tsc --noEmit` passes
- **Committed in:** d94c7be (Task 1 commit)

---

**Total deviations:** 2 auto-fixed (2 Rule 1 — API version mismatch, incorrect type literal)
**Impact on plan:** Both fixes necessary for TypeScript correctness. No functional scope change.

## Issues Encountered

None beyond the auto-fixed API version mismatches above.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Model registry sidebar is fully functional UI surface — Load Model button and drag-drop are wired to the Tauri `load_model` command from Plan 01
- `selectedModelId` state is managed in App.tsx and ready to be passed to the ModelDetail panel (Plan 03)
- useModelRegistry hook provides `models` array ready for Plan 05 (HuggingFace search) to append hub-sourced models
- No blockers — TypeScript compiles, Vite build passes, cargo check clean

---
*Phase: 02-model-registry*
*Completed: 2026-02-19*
