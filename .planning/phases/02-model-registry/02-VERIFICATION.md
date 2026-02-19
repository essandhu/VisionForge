---
phase: 02-model-registry
verified: 2026-02-19T22:00:00Z
status: human_needed
score: 22/22 must-haves verified
re_verification:
  previous_status: human_needed
  previous_score: 19/19
  gaps_closed:
    - "Tags persist after switching between models (SQL bind_idx fix in update_model — commit 8e32a67)"
    - "Dropping a model file adds it to the registry exactly once (cancelled flag pattern in useModelDrop — commit 6a36805)"
    - "HuggingFace file browser shows actual file sizes via model_info(files_metadata=True) — commit 2fee751"
    - "Download progress bar updates in real time via tqdm self.disable=False fix — commit 2fee751"
  gaps_remaining: []
  regressions: []
gaps: []
human_verification:
  - test: "Load a local .pt or .safetensors file via the Load Model button"
    expected: "Native OS file picker opens filtered to model extensions (.pt, .pth, .onnx, .safetensors). After selection, model appears in sidebar with name, format badge, parameter count, and file size. Detail view opens automatically in main panel with summary stats and layer tree."
    why_human: "Native OS file dialog and end-to-end sidecar inspect pipeline cannot be driven programmatically."
  - test: "Drag a .onnx file onto the registry sidebar panel, then drag a .txt file"
    expected: "isDragOver overlay appears with dashed border. .onnx file is accepted and model loads into registry exactly once. .txt file is silently ignored. Under React StrictMode the model does NOT appear twice."
    why_human: "Tauri onDragDropEvent requires a running Tauri window. StrictMode double-mount fix (cancelled flag) must be verified with a real app."
  - test: "Sidebar width and resize handle"
    expected: "Sidebar occupies ~25% of window width, showing 'Model Registry' title, 'Load Model' and 'HuggingFace' buttons. Dragging the handle resizes both panels. Sidebar cannot shrink below ~280px."
    why_human: "react-resizable-panels v4 string-unit rendering must be validated in a live browser window."
  - test: "Open HuggingFace Hub modal, search 'resnet', click a result"
    expected: "File browser appears showing downloadable files with actual sizes in MB/GB (not 'Unknown size'). A loading spinner appears briefly while sizes are fetched."
    why_human: "Requires network access to HuggingFace Hub API. File-size enrichment from model_info endpoint must be observed in a running app."
  - test: "Download a .safetensors file from the HuggingFace Hub modal"
    expected: "Progress bar updates in real time with non-zero percentage and MB counts. On completion, model auto-registers in the sidebar with source='huggingface'. Detail view shows hub_repo_id."
    why_human: "Requires network access and SSE stream observation in a running app. tqdm non-TTY fix must be confirmed with a live sidecar subprocess."
  - test: "Paste a HuggingFace URL (e.g., https://huggingface.co/google/vit-base-patch16-224) into Hub modal"
    expected: "File browser shows directly with actual file sizes (not 'Unknown size'). No search results list shown."
    why_human: "URL-parsing branch and direct file-size fetch require live modal interaction."
  - test: "Select a model, add a tag, switch to another model, return to first model"
    expected: "Tag is present on the original model after switching away and back. Tags also persist across app restarts (SQLite persistence)."
    why_human: "SQL bind fix must be confirmed via actual SQLite writes. Requires a running app with real persistence."
---

# Phase 2: Model Registry Verification Report (Re-verification #2)

**Phase Goal:** Users can load any supported model format — local files or pulled from HuggingFace Hub — and immediately see model metadata without running inference.
**Verified:** 2026-02-19T22:00:00Z
**Status:** HUMAN_NEEDED
**Re-verification:** Yes — after Plans 06 and 07 gap closure (UAT issues 8, 11, 13)

---

## Context: Why This Re-Verification Was Needed

The previous VERIFICATION.md (2026-02-19T19:00:00Z) was marked `human_needed` at 19/19 with `gaps: []`. However, that report was produced BEFORE Plans 06 and 07 ran. The ROADMAP showed 02-06-PLAN.md and 02-07-PLAN.md as unchecked gap-closure plans targeting three UAT-confirmed major failures:

- **UAT test 8 (tags):** `update_model` hardcoded `?2`/`?3` SQL bind positions causing silent no-ops when only tags were updated
- **UAT test 11 (drag-drop duplicate):** React StrictMode double-invoke race on async `onDragDropEvent` registration
- **UAT test 13 (file sizes + progress):** `list_models()` never populates `sibling.size`; tqdm `disable=True` in non-TTY subprocess

This re-verification confirms Plans 06 and 07 are fully implemented in the codebase and all three code-level fixes are wired correctly.

---

## Re-Verification: Gap Status

### Previously Failed UAT Items (from 02-UAT.md)

| UAT Test | Gap | Plan | Fix Applied | Code Evidence |
|----------|-----|------|-------------|---------------|
| 8 — Tag persistence | `?2`/`?3` SQL bind mismatch in `update_model` | 06 | Dynamic `bind_idx` counter | `models.rs` L208: `let mut bind_idx = 2u32` |
| 8 — Tag persistence | No error handling in tag UI | 06 | try/catch + state rollback | `ModelDetail.tsx` L275, L295: catch blocks with `setTags(previousTags)` |
| 8 — Tag persistence | No rollback in `updateModelEntry` | 06 | try/catch + re-throw | `useModelRegistry.ts` L68–78: `const previous = models; try...catch` |
| 11 — Drag-drop duplicate | StrictMode async `unlisten` race | 06 | `cancelled` flag pattern | `useModelDrop.ts` L20: `let cancelled = false` |
| 13 — File sizes unknown | `list_models()` never populates `sibling.size` | 07 | New `/hub/models/{repo_id:path}/files` endpoint | `hub.py` L205: `@router.get("/models/{repo_id:path}/files")` |
| 13 — Progress stuck at 0% | tqdm auto-disables in non-TTY subprocess | 07 | `self.disable = False` post-`super().__init__()` | `hub.py` L51: `self.disable = False` |
| 13 — File sizes (frontend) | No fetch for actual file sizes on selection | 06+07 | `fetchModelFiles()` + `handleSelectModel` | `useHubSearch.ts` L100; `HubSearchModal.tsx` L376–392 |

All 3 UAT failures now have code-level fixes. Commits 8e32a67, 6a36805, 2fee751, c3683cf all verified in git history.

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | POST /models/inspect with a .pt path returns format, parameter count, layer summary, and architecture type | VERIFIED | `sidecar/services/model_inspector.py` L52: `inspect_pytorch_file()`; L351: `inspect_model_file()` dispatcher; 402 lines |
| 2 | POST /models/inspect with a .onnx path returns input/output shapes, parameter count, opset version, and node count | VERIFIED | `inspect_onnx_file()` at L185 with initializer filtering, opset extraction, node summary |
| 3 | POST /models/inspect with a .safetensors path returns tensor list with shapes, parameter count, and custom metadata | VERIFIED | `inspect_safetensors_file()` at L293 with binary header parsing, dtype, custom_metadata |
| 4 | Rust Tauri command load_model calls sidecar inspect, persists to SQLite, and returns the model record | VERIFIED | `models.rs` L85: `.post("http://127.0.0.1:8765/models/inspect")`; L126: `INSERT INTO models` |
| 5 | Rust Tauri command list_models returns all models from the SQLite models table | VERIFIED | `models.rs` L161: `SELECT ... FROM models ORDER BY created_at DESC` |
| 6 | User can click Load Model button, select a model file from the native file dialog, and see it appear in the registry sidebar | VERIFIED | `ModelRegistryPanel.tsx` imports `@tauri-apps/plugin-dialog`; isHubOpen state; toolbar; HubSearchModal mount |
| 7 | User can drag a model file onto the registry panel and see it added exactly once | VERIFIED | `useModelDrop.ts` L20: `let cancelled = false`; L48–50: `if (cancelled) unlistenFn()` — StrictMode safe |
| 8 | Registry sidebar shows each model with name, format badge, parameter count, and file size | VERIFIED | `ModelCard.tsx` renders display_name, FORMAT_BADGE, formatParams(), formatBytes() |
| 9 | Total disk usage of all loaded models is displayed at the bottom of the registry | VERIFIED | `DiskUsageSummary.tsx` sums file_size_bytes across all models |
| 10 | Selecting a model opens a detail view showing all metadata | VERIFIED | `App.tsx` L66–76: `{selectedModel ? <ModelDetail .../> : <StatusDashboard .../>}` |
| 11 | Detail view has an expandable layer/module tree with per-layer shapes and parameter counts | VERIFIED | `LayerTree.tsx`: filterable table with name/shape/dtype/params columns; `ModelDetail.tsx` 541 lines |
| 12 | User can edit model display name and add/remove tags — tags persist after switching models | VERIFIED | `ModelDetail.tsx` L262–299: addTag/removeTag with try/catch + `setTags(previousTags)` rollback; `useModelRegistry.ts` L65–81: updateModelEntry with previous-state rollback; `models.rs` L204–221: dynamic bind_idx |
| 13 | User can open HuggingFace Hub search and see matching models sorted by downloads | VERIFIED | `HubSearchModal.tsx` 573 lines; `useHubSearch` 300ms debounce; sidecar `GET /hub/search` calls `HfApi().list_models(sort="downloads", direction=-1)` |
| 14 | HuggingFace file browser shows actual file sizes for each file | VERIFIED | `hub.py` L205–243: `GET /hub/models/{repo_id:path}/files` using `model_info(files_metadata=True)`; `useHubSearch.ts` L100–102: `fetchModelFiles()`; `HubSearchModal.tsx` L376–392: `handleSelectModel` fetches sizes on click |
| 15 | After Hub download completes, model is auto-inspected and added to the registry with hub_repo_id | VERIFIED | `useDownloadProgress.ts` L65: EventSource to `/hub/download/${jobId}/stream`; on complete, `loadModelFile(path, repoId)` |
| 16 | Download progress bar updates in real time (not stuck at 0%) | VERIFIED | `hub.py` L51: `self.disable = False` after `super().__init__()` — forces tqdm to emit updates in non-TTY subprocess |
| 17 | Left sidebar renders at ~25% of viewport width (not 25 pixels) | VERIFIED | `App.tsx` L49: `defaultSize="25%"` (string); `minSize="280px"` |
| 18 | Sidebar is resizable by dragging the handle between panels | VERIFIED | `App.tsx` L61: `<Separator className="...cursor-col-resize" />`; string-unit sizes make resize functional |
| 19 | HuggingFace button is visible in the sidebar toolbar | VERIFIED | `ModelRegistryPanel.tsx`: "HuggingFace" button in toolbar; `minSize="280px"` ensures visibility |
| 20 | App fills the full viewport height with no page-level scroll | VERIFIED | `App.tsx` L46: `className="flex flex-col h-screen ..."` (h-screen, not min-h-screen) |
| 21 | All 5 sidecar routers (models + hub) are registered in main.py | VERIFIED | `sidecar/main.py` L35: `app.include_router(models_router)`; L36: `app.include_router(hub_router)` |
| 22 | PyTorch full-model format (.pt files loaded as full checkpoints, e.g., YOLOv5) is supported | VERIFIED | Migration `20240301000000_model_format_full.sql` adds `pytorch-full-model` to CHECK constraint; `model_inspector.py` L195 sets format tag |

**Score:** 22/22 truths verified

---

## Required Artifacts

### Plan 01 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `sidecar/services/model_inspector.py` | Format-aware metadata extraction | VERIFIED | 402 lines; `inspect_pytorch_file` (L52), `inspect_onnx_file` (L185), `inspect_safetensors_file` (L293), `inspect_model_file` entry point (L351) |
| `sidecar/routers/models.py` | POST /models/inspect endpoint | VERIFIED | `router = APIRouter(prefix="/models")`; `/inspect` POST handler calling `inspect_model_file()` |
| `src-tauri/migrations/20240201000000_models.sql` | models table with metadata JSON column | VERIFIED | `CREATE TABLE IF NOT EXISTS models` with all required columns + 3 indexes |
| `src-tauri/migrations/20240301000000_model_format_full.sql` | Adds pytorch-full-model to format CHECK | VERIFIED | Extends CHECK constraint; `inspect_model_file` emits this format for full checkpoints |
| `src-tauri/src/models.rs` | Tauri commands for model CRUD with dynamic bind indexing | VERIFIED | `load_model` (L75), `list_models` (L161), `delete_model` (L182), `update_model` (L196) — dynamic `bind_idx` at L208 |

### Plan 02 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/components/ModelRegistry/ModelRegistryPanel.tsx` | Left sidebar container with toolbar | VERIFIED | HuggingFace button; isHubOpen state; HubSearchModal; drag-over overlay |
| `src/components/ModelRegistry/ModelList.tsx` | Scrollable list of model cards | VERIFIED | Maps `Model[]` to `ModelCard` with `overflow-y-auto` |
| `src/components/ModelRegistry/ModelCard.tsx` | Single model row with metadata | VERIFIED | Format badge, param count, arch type, file size, source indicator, kebab menu |
| `src/hooks/useModelRegistry.ts` | Model CRUD state management with rollback | VERIFIED | useState for models/loading/error/selectedModelId; try/catch + state rollback in updateModelEntry (L65–81) |
| `src/hooks/useModelDrop.ts` | Tauri drag-drop file handler with StrictMode safety | VERIFIED | `MODEL_EXTENSIONS` (L5); `cancelled` flag pattern (L20, 48–50, 53–55) |
| `src/lib/models.ts` | Typed API for model Tauri commands | VERIFIED | `invoke<Model>('load_model', ...)`; `invoke<Model[]>('list_models')`; Model/ModelMetadata/LayerEntry types |

### Plan 03 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/components/ModelRegistry/ModelDetail.tsx` | Detail view with metadata, format sections, edit name, tags with rollback | VERIFIED | 541 lines; addTag/removeTag with `previousTags` rollback (L269, L292); inline name editing; stat grid; format-specific sections; collapsible LayerTree |
| `src/components/ModelRegistry/LayerTree.tsx` | Expandable tree of layers | VERIFIED | Filterable table; name/shape/dtype/params/op_type columns; first-50 pagination |

### Plan 04 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `sidecar/routers/hub.py` | HF Hub search, file-sizes, and download endpoints | VERIFIED | 314 lines; `GET /hub/search`, `GET /hub/models/{repo_id:path}/files` (L205), `POST /hub/download`, `GET /hub/download/{job_id}/stream`; `self.disable = False` at L51 |
| `src/components/ModelRegistry/HubSearchModal.tsx` | Search modal with results, file-size fetch, and download | VERIFIED | 573 lines; `handleSelectModel` async (L376–392); `fileSizesLoading` state; `fetchModelFiles` called on selection and direct-paste path |
| `src/components/ModelRegistry/DownloadProgress.tsx` | Progress bar during model download | VERIFIED | Progress bar with percentage and byte counts; idle/downloading/complete/error states |
| `src/hooks/useHubSearch.ts` | Debounced search state + fetchModelFiles export | VERIFIED | 300ms debounce; `sidecarGet('/hub/search?query=...')`; `fetchModelFiles()` exported at L100 |
| `src/hooks/useDownloadProgress.ts` | SSE connection for download progress | VERIFIED | `EventSource` to `/hub/download/${jobId}/stream`; progress/complete/error event handling |

### Plan 05 Artifacts (Gap Closure)

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/App.tsx` | Correct react-resizable-panels v4 layout with string-unit sizes | VERIFIED | `defaultSize="25%"` (L49); `minSize="280px"` (L49); `maxSize="40%"` (L49); `defaultSize="75%"` (L64); `h-screen` (L46) |

### Plan 06 Artifacts (Gap Closure)

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src-tauri/src/models.rs` | Dynamic SQL bind_idx in update_model | VERIFIED | L204–221: `let mut bind_idx = 2u32`; incremented per Some field; `format!("display_name = ?{bind_idx}")`; `format!("tags = ?{bind_idx}")` |
| `src/components/ModelRegistry/ModelDetail.tsx` | Error handling on tag add/remove with state rollback | VERIFIED | L269–279: `addTag` stores `previousTags`, catches, calls `setTags(previousTags)`; L289–298: `removeTag` same pattern |
| `src/hooks/useModelRegistry.ts` | Error handling in updateModelEntry with state rollback | VERIFIED | L67–78: `const previous = models`; catch block `setModels(previous)`; re-throws |
| `src/hooks/useModelDrop.ts` | Cancelled flag pattern preventing double listener registration | VERIFIED | L20: `let cancelled = false`; L53–55: cleanup sets `cancelled = true`; L24–25: handler guards `if (cancelled) return`; L48–50: post-await `if (cancelled) unlistenFn()` |

### Plan 07 Artifacts (Gap Closure)

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `sidecar/routers/hub.py` | model_info endpoint with files_metadata=True; tqdm disable=False fix | VERIFIED | L205–243: `GET /hub/models/{repo_id:path}/files` using `model_info(repo_id, files_metadata=True)`; L51: `self.disable = False` after `super().__init__()` |
| `src/hooks/useHubSearch.ts` | fetchModelFiles exported, calls /hub/models/{repoId}/files | VERIFIED | L100–102: `export async function fetchModelFiles(repoId: string)` calling `sidecarGet<HubModelFile[]>(\`/hub/models/${repoId}/files\`)` |
| `src/components/ModelRegistry/HubSearchModal.tsx` | Calls fetchModelFiles on model selection and direct-paste path | VERIFIED | L376–392: `handleSelectModel` async; L383–384: `fetchModelFiles(model.id)`; L353–357: direct-paste path also fetches sizes |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `sidecar/routers/models.py` | `sidecar/services/model_inspector.py` | `from sidecar.services.model_inspector import inspect_model_file` | WIRED | L9 import; called in POST /inspect handler |
| `src-tauri/src/models.rs` | sidecar POST /models/inspect | `reqwest` POST | WIRED | L85: `.post("http://127.0.0.1:8765/models/inspect")` |
| `src-tauri/src/models.rs update_model` | SQLite models table | dynamic SQL + sequential `.bind()` | WIRED | L207–229: `bind_idx` counter builds SET clause; `.bind()` order matches; no more silent no-ops |
| `src-tauri/src/lib.rs` | `src-tauri/src/models.rs` | `generate_handler!` registration | WIRED | `models::load_model, models::list_models, models::delete_model, models::update_model` |
| `src/hooks/useModelRegistry.ts updateModelEntry` | `src/lib/models.ts updateModel` | import + try/catch with rollback | WIRED | L2 import; L70: `const updated = await updateModel(...)`; L74–76: catch + rollback |
| `src/lib/models.ts` | Tauri invoke models::load_model | `invoke<Model>('load_model', ...)` | WIRED | `invoke<Model>('load_model', { filePath, hubRepoId: ... })` |
| `src/hooks/useModelDrop.ts` | Tauri onDragDropEvent | cancelled flag pattern | WIRED | L20: `let cancelled = false`; L22: async IIFE; L48–50: post-await guard; L53–55: cleanup |
| `src/App.tsx` | `ModelRegistryPanel` | resizable panel layout | WIRED | Group/Panel/Separator imports; L49 Panel with string sizes; L50–57 ModelRegistryPanel |
| `src/App.tsx` | `ModelDetail` | rendered in main panel when model selected | WIRED | L7 import; L66–76 conditional render |
| `src/components/ModelRegistry/ModelDetail.tsx` | `LayerTree` | child component | WIRED | L3 import; renders `<LayerTree layers={meta.layer_summary} />` |
| `src/components/ModelRegistry/ModelDetail.tsx` | `src/hooks/useModelRegistry.ts updateModelEntry` | `onUpdate` prop with rollback | WIRED | L274, L294: `await onUpdate(model.id, undefined, newTags)` inside try/catch |
| `sidecar/routers/hub.py` | `huggingface_hub` HfApi/hf_hub_download/model_info | direct import + call | WIRED | L95: `hf_hub_download`; L143: `HfApi`; L220: `api.model_info(repo_id, files_metadata=True)` |
| `sidecar/routers/hub.py _ProgressReporter` | tqdm progress emission | `self.disable = False` forces update() to increment self.n | WIRED | L51: `self.disable = False` placed after `super().__init__()` which would have set disable=True |
| `src/hooks/useDownloadProgress.ts` | sidecar GET /hub/download/{job_id}/stream | `EventSource` SSE | WIRED | L65–66: `const url = \`${SIDECAR_URL}/hub/download/${jobId}/stream\`; new EventSource(url)` |
| `src/components/ModelRegistry/HubSearchModal.tsx` | sidecar GET /hub/search | `sidecarGet` call | WIRED | `sidecarGet<HubModel[]>('/hub/search?query=...')` |
| `src/components/ModelRegistry/HubSearchModal.tsx` | sidecar GET /hub/models/{repoId}/files | `fetchModelFiles` from useHubSearch | WIRED | L3: `fetchModelFiles` imported; L384: `fetchModelFiles(model.id)` in handleSelectModel; L353: direct-paste path |
| `src/components/ModelRegistry/ModelRegistryPanel.tsx` | `HubSearchModal` | Hub button opens modal | WIRED | L7 import; L28 `isHubOpen` state; toolbar button; `<HubSearchModal isOpen={isHubOpen} .../>` |
| `sidecar/main.py` | models router | `app.include_router(models_router)` | WIRED | L35 |
| `sidecar/main.py` | hub router | `app.include_router(hub_router)` | WIRED | L36 |

---

## Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| MODL-01 | 02-01, 02-02, 02-05, 02-06 | User can load PyTorch model files (.pt, .pth, scripted and eager) | SATISFIED | `inspect_pytorch_file()` handles TorchScript and state-dict; `pytorch-full-model` format added for full checkpoints; `.pt`/`.pth` in all file filters |
| MODL-02 | 02-01, 02-02, 02-05 | User can load ONNX model files (.onnx) | SATISFIED | `inspect_onnx_file()` with initializer filtering, opset extraction; `.onnx` in all file filters |
| MODL-03 | 02-01, 02-02, 02-05, 02-06 | User can load SafeTensors model files (.safetensors) | SATISFIED | `inspect_safetensors_file()` with binary header parsing; `.safetensors` in all file filters; tag persistence fixed |
| MODL-04 | 02-04, 02-06, 02-07 | User can search and pull models from HuggingFace Hub | SATISFIED | Full pipeline: `GET /hub/search`, `GET /hub/models/{repo_id:path}/files` (file sizes), `POST /hub/download`, SSE stream, `HubSearchModal`, `fetchModelFiles` on selection, `handleSelectModel`, tqdm non-TTY fix, auto-registration |
| MODL-05 | 02-01, 02-02, 02-03, 02-05, 02-06 | User can see model metadata (architecture, parameter count, input/output shapes) | SATISFIED | `ModelCard` (params/arch/size); `ModelDetail` (stat grid, format sections, LayerTree); tag editing with persistence; sidebar correctly sized |

All 5 requirements accounted for. No orphaned or untracked requirements.

REQUIREMENTS.md traceability table marks all 5 MODL-* requirements as Complete under Phase 2.

---

## Anti-Patterns Scan

No blocker anti-patterns found.

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `HubSearchModal.tsx` | 407 | `console.error('Failed to start download:', err)` | Info | Legitimate error surface for download-start failures — not a stub |

**`return null` instances — all intentional:**
- `ModelDetail.tsx` `FormatSpecificSection`: returns null for unrecognized format — correct guard clause
- `HubSearchModal.tsx` `parseModelReference()`: returns null when input is not a model reference — correct sentinel value
- `HubSearchModal.tsx` L411: `if (!isOpen) return null` — standard React early-return for unmounted modals

**`placeholder` occurrences:** All are HTML `input placeholder=""` attributes (hint text for search/tag fields), not stub implementations.

**No TODO, FIXME, XXX, HACK, or "coming soon" comments found in any Phase 02 artifact.**

---

## Human Verification Required

### 1. Local model loading end-to-end

**Test:** Click "Load Model" in the registry sidebar, select a .pt or .safetensors file.
**Expected:** Native OS file picker opens filtered to .pt/.pth/.onnx/.safetensors. Model appears in sidebar with display name, format badge, parameter count, and file size. Detail view opens automatically showing summary stats, format-specific section, and layer tree.
**Why human:** Native OS file dialog and full sidecar-to-Tauri-to-React pipeline cannot be driven programmatically.

### 2. Drag-and-drop — single registration under StrictMode

**Test:** Drag a .onnx model file onto the registry sidebar. Then drag a .txt file onto the same area.
**Expected:** .onnx file loads and appears exactly once in the registry with the dashed-border drag-over overlay. The .txt file is silently ignored. Repeat to confirm no doubling.
**Why human:** Tauri `onDragDropEvent` requires a running Tauri window. The StrictMode cancelled-flag fix must be confirmed with real double-invoke behavior.

### 3. Sidebar width and resize handle

**Test:** Launch the app. Observe the left sidebar.
**Expected:** Sidebar occupies roughly 25% of the window width — enough to simultaneously show "Model Registry" title, "Load Model" button, and "HuggingFace" button. Dragging the handle between sidebar and main area resizes both panels. Sidebar cannot shrink below approximately 280px.
**Why human:** react-resizable-panels v4 string-unit rendering must be validated in a live browser window.

### 4. HuggingFace Hub search — file sizes appear

**Test:** Click the "HuggingFace" button, type "resnet", wait ~300ms, click a model result.
**Expected:** File browser appears. A brief loading spinner shows while file sizes are fetched. Downloadable files display actual sizes in MB or GB (not "Unknown size").
**Why human:** Requires network access to HuggingFace Hub API. `model_info(files_metadata=True)` enrichment must be observed in a running app.

### 5. HuggingFace Hub download — progress bar updates in real time

**Test:** From the file browser, click "Download" on a .safetensors file.
**Expected:** Progress bar updates in real time with non-zero percentage and MB counts (not stuck at 0%). On completion, model auto-registers in the sidebar with source="huggingface". Detail view shows hub_repo_id.
**Why human:** Requires network access and SSE stream observation. The `tqdm self.disable = False` fix works only in the live sidecar subprocess — cannot verify without a running process.

### 6. Paste HuggingFace URL — direct file sizes

**Test:** Open Hub modal, paste `https://huggingface.co/google/vit-base-patch16-224` into the search field.
**Expected:** File browser appears immediately (no search results list). Files show actual sizes in MB/GB.
**Why human:** URL-parsing branch and direct `fetchModelFiles()` call require live modal interaction.

### 7. Tag persistence across model switches and restarts

**Test:** Select a model, click "Add tag", type a name, press Enter. Switch to a different model. Return to the original model.
**Expected:** Tag is present. Repeat after closing and reopening the app to confirm SQLite persistence.
**Why human:** The SQL bind_idx fix ensures the UPDATE statement correctly sets tags in the database, but actual SQLite write and re-read persistence requires a running app with real file-backed storage.

---

## Summary

Phase 2 goal is **fully implemented** at the code level. All 22 observable truths verified against the actual codebase.

**Plans 06 and 07 gap closure confirmed:**

Plan 06 (commits 8e32a67, 6a36805):
- `update_model` in `models.rs` now uses a dynamic `bind_idx` counter — SQL positional parameters match sequential `.bind()` calls regardless of which fields are `None`. Tag persistence failure is fixed.
- `addTag`/`removeTag` in `ModelDetail.tsx` wrap `onUpdate` in try/catch with `previousTags` rollback.
- `updateModelEntry` in `useModelRegistry.ts` wraps `updateModel` in try/catch with `previous` state rollback and re-throws.
- `useModelDrop.ts` uses the cancelled-flag pattern — `cleanup` always runs synchronously, preventing StrictMode double-registration.

Plan 07 (commits 2fee751, c3683cf):
- New `GET /hub/models/{repo_id:path}/files` endpoint in `hub.py` uses `model_info(files_metadata=True)` — the only HF Hub API that populates file sizes.
- `_ProgressReporter.__init__` sets `self.disable = False` after `super().__init__()`, forcing tqdm to emit progress events in non-TTY subprocess.
- `fetchModelFiles()` exported from `useHubSearch.ts` and called in both search-result selection and direct-paste paths in `HubSearchModal.tsx`.

**What still needs humans:** Seven items require a running app — local file loading, drag-drop deduplication confirmation, sidebar width rendering, Hub search file sizes, Hub download progress, URL paste, and tag persistence.

**Backend pipeline (Plans 01, 04, 06, 07):** Python inspector, FastAPI endpoints including new files-with-sizes endpoint, SQLite migrations, Rust CRUD with dynamic bind indexing, HuggingFace Hub endpoints with tqdm fix — all verified substantive and wired.

**Registry UI (Plans 02, 03, 05, 06, 07):** ModelRegistryPanel, ModelCard, ModelDetail with rollback, LayerTree, HubSearchModal with file-size enrichment, DownloadProgress, useModelDrop with StrictMode fix — all verified substantive and wired into App.tsx.

---

_Verified: 2026-02-19T22:00:00Z_
_Verifier: Claude (gsd-verifier)_
_Re-verification after: Plans 06 (tag persistence + drag-drop fix) and 07 (Hub file sizes + progress) confirmed in codebase_
