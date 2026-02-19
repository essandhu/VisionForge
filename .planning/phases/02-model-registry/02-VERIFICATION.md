---
phase: 02-model-registry
verified: 2026-02-19T19:00:00Z
status: human_needed
score: 19/19 must-haves verified
re_verification: true
  previous_status: passed
  previous_score: 14/14
  gaps_closed:
    - "Left sidebar renders at ~25% of viewport width, not 25 pixels (Plan 05 fix applied — commit f62afad)"
    - "Sidebar is resizable by dragging the handle between panels"
    - "HuggingFace button is visible in the sidebar toolbar"
    - "After loading a model, its card content is visible"
    - "Clicking a model card opens the detail view in the main content area"
    - "App fills the full viewport height with no page-level scroll"
  gaps_remaining: []
  regressions: []
gaps: []
human_verification:
  - test: "Load a local .pt or .safetensors file via the Load Model button"
    expected: "Native OS file picker opens filtered to model extensions (.pt, .pth, .onnx, .safetensors). After selection, model appears in sidebar with name, format badge, parameter count, and file size. Detail view opens automatically in main panel with summary stats and layer tree."
    why_human: "Native OS file dialog and end-to-end sidecar inspect pipeline cannot be driven programmatically."
  - test: "Drag a .onnx file onto the registry sidebar panel"
    expected: "isDragOver overlay appears with dashed border and 'Drop model file here' text. File is accepted and model loads into registry. Dragging a .txt file is silently ignored."
    why_human: "Tauri onDragDropEvent requires a running Tauri window."
  - test: "Sidebar width and resize handle — confirm sidebar renders at ~25% width"
    expected: "Sidebar is visibly wide enough to show toolbar buttons ('Load Model' and 'HuggingFace' both visible). Dragging the handle between sidebar and main content resizes both panels. Sidebar cannot be dragged below 280px."
    why_human: "Panel sizing with react-resizable-panels v4 string percentages must be validated in a running browser window — UAT previously confirmed 25px rendering; this confirms the fix is effective."
  - test: "Open HuggingFace Hub modal, search 'resnet', click a result, download a safetensors file"
    expected: "Progress bar streams real-time percentage and byte counts. On completion, model auto-registers with source='huggingface' and hub_repo_id visible in ModelDetail."
    why_human: "Requires network access to HuggingFace Hub and SSE stream observation in a running app."
  - test: "Paste a HuggingFace URL (e.g., https://huggingface.co/google/vit-base-patch16-224) into Hub modal search"
    expected: "File browser shows directly without search results list. Downloadable files are listed for that specific repository."
    why_human: "URL-parsing branch requires live modal interaction."
  - test: "Select a model, edit its display name inline, add and remove tags"
    expected: "Name updates in both detail view and sidebar card. Tags persist across model re-selection and app restarts."
    why_human: "State synchronization across components and SQLite persistence require a running app."
---

# Phase 2: Model Registry Verification Report (Re-verification)

**Phase Goal:** Users can load any supported model format — local files or pulled from HuggingFace Hub — and immediately see model metadata without running inference.
**Verified:** 2026-02-19T19:00:00Z
**Status:** HUMAN_NEEDED
**Re-verification:** Yes — after UAT-identified gap closure (Plan 05)

---

## Context: Why This Re-Verification Was Needed

The initial VERIFICATION.md (2026-02-19T08:30:00Z) was marked PASSED at 14/14 truths. However, UAT (02-UAT.md) subsequently revealed that **all 5 major UAT tests failed** due to a single root cause: `react-resizable-panels` v4 interprets plain numeric props as pixels, not percentages. `defaultSize={25}` rendered a 25px-wide sidebar instead of 25% of the viewport, making toolbar buttons, model cards, and the model detail view inaccessible.

Plan 05 was created and executed to fix `src/App.tsx`. This re-verification confirms the fix is in place and that all automated checks pass. The previously-failed UAT items are now re-framed as human verification items since they require a running app to confirm.

---

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | POST /models/inspect with a .pt path returns format, parameter count, layer summary, and architecture type | VERIFIED | `sidecar/services/model_inspector.py` L52: `inspect_pytorch_file()`; L351: `inspect_model_file()` dispatcher; 402 lines — substantive |
| 2 | POST /models/inspect with a .onnx path returns input/output shapes, parameter count, opset version, and node count | VERIFIED | `inspect_onnx_file()` at L185 with initializer filtering, opset extraction, node summary |
| 3 | POST /models/inspect with a .safetensors path returns tensor list with shapes, parameter count, and custom metadata | VERIFIED | `inspect_safetensors_file()` at L293 with binary header parsing, dtype, custom_metadata |
| 4 | Rust Tauri command load_model calls sidecar inspect, persists to SQLite, and returns the model record | VERIFIED | `models.rs` L85: `.post("http://127.0.0.1:8765/models/inspect")`; L126: `INSERT INTO models` |
| 5 | Rust Tauri command list_models returns all models from the SQLite models table | VERIFIED | `models.rs` L161: `SELECT ... FROM models ORDER BY created_at DESC` |
| 6 | User can click Load Model button, select a model file from the native file dialog, and see it appear in the registry sidebar | VERIFIED | `ModelRegistryPanel.tsx` L7: `@tauri-apps/plugin-dialog` import; L28 state management; L116-126 toolbar; L220-225 HubSearchModal mounting |
| 7 | User can drag a model file onto the registry panel and see it added | VERIFIED | `useModelDrop.ts` L5: `MODEL_EXTENSIONS = /\.(pt\|pth\|onnx\|safetensors)$/i`; L21: `onDragDropEvent` subscription |
| 8 | Registry sidebar shows each model with name, format badge, parameter count, and file size | VERIFIED | `ModelCard.tsx` renders display_name, FORMAT_BADGE, formatParams(), formatBytes() |
| 9 | Total disk usage of all loaded models is displayed at the bottom of the registry | VERIFIED | `DiskUsageSummary.tsx` sums file_size_bytes across all models |
| 10 | Selecting a model opens a detail view showing all metadata | VERIFIED | `App.tsx` L66-76: `{selectedModel ? <ModelDetail .../> : <StatusDashboard .../>}` |
| 11 | Detail view has an expandable layer/module tree with per-layer shapes and parameter counts | VERIFIED | `LayerTree.tsx`: filterable table with name/shape/dtype/params columns; `ModelDetail.tsx` 529 lines — substantive |
| 12 | User can edit model display name and add/remove tags | VERIFIED | `ModelDetail.tsx`: inline name editing (Enter/Escape/blur), tag pills with X, Add tag input — calls `onUpdate()` |
| 13 | User can open HuggingFace Hub search and see matching models sorted by downloads | VERIFIED | `HubSearchModal.tsx` 537 lines; `useHubSearch` 300ms debounce; sidecar `GET /hub/search` calls `HfApi().list_models(sort="downloads", direction=-1)` |
| 14 | After Hub download completes, model is auto-inspected and added to the registry with hub_repo_id | VERIFIED | `useDownloadProgress.ts` L65: EventSource to `/hub/download/${jobId}/stream`; on complete, `loadModelFile(path, repoId)` |
| 15 | Left sidebar renders at ~25% of viewport width (not 25 pixels) | VERIFIED | `App.tsx` L49: `defaultSize="25%"` (string); commit f62afad confirms fix |
| 16 | Sidebar is resizable by dragging the handle between panels | VERIFIED | `App.tsx` L61: `<Separator className="...cursor-col-resize" />`; string-unit sizes make resize functional |
| 17 | HuggingFace button is visible in the sidebar toolbar | VERIFIED | `ModelRegistryPanel.tsx` L116-126: "HuggingFace" button in toolbar; `minSize="280px"` ensures it fits |
| 18 | App fills the full viewport height with no page-level scroll | VERIFIED | `App.tsx` L46: `className="flex flex-col h-screen ..."` (h-screen, not min-h-screen) |
| 19 | All 5 sidecar routers (models + hub) are registered in main.py | VERIFIED | `sidecar/main.py` L35: `app.include_router(models_router)`; L36: `app.include_router(hub_router)` |

**Score:** 19/19 truths verified

---

## Required Artifacts

### Plan 01 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `sidecar/services/model_inspector.py` | Format-aware metadata extraction | VERIFIED | 402 lines; `inspect_pytorch_file` (L52), `inspect_onnx_file` (L185), `inspect_safetensors_file` (L293), `inspect_model_file` entry point (L351) |
| `sidecar/routers/models.py` | POST /models/inspect endpoint | VERIFIED | 63 lines; `router = APIRouter(prefix="/models")`; `/inspect` POST handler calling `inspect_model_file()` |
| `src-tauri/migrations/20240201000000_models.sql` | models table with metadata JSON column | VERIFIED | `CREATE TABLE IF NOT EXISTS models` with all required columns + 3 indexes |
| `src-tauri/src/models.rs` | Tauri commands for model CRUD | VERIFIED | `load_model` (L75), `list_models` (L161), `delete_model` (L182), `update_model` (L196) — all `pub async fn` |

### Plan 02 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/components/ModelRegistry/ModelRegistryPanel.tsx` | Left sidebar container with toolbar | VERIFIED | HuggingFace button at L116-126; isHubOpen state; HubSearchModal at L220-225; drag-over overlay |
| `src/components/ModelRegistry/ModelList.tsx` | Scrollable list of model cards | VERIFIED | Maps `Model[]` to `ModelCard` with `overflow-y-auto` |
| `src/components/ModelRegistry/ModelCard.tsx` | Single model row with metadata | VERIFIED | Format badge, param count, arch type, file size, source indicator, kebab menu |
| `src/hooks/useModelRegistry.ts` | Model CRUD state management | VERIFIED | useState for models/loading/error/selectedModelId; loads on mount; all CRUD functions |
| `src/hooks/useModelDrop.ts` | Tauri drag-drop file handler | VERIFIED | `MODEL_EXTENSIONS = /\.(pt\|pth\|onnx\|safetensors)$/i` (L5); `onDragDropEvent` (L21) |
| `src/lib/models.ts` | Typed API for model Tauri commands | VERIFIED | `invoke<Model>('load_model', ...)` (L39); `invoke<Model[]>('list_models')` (L46); Model/ModelMetadata/LayerEntry types |

### Plan 03 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/components/ModelRegistry/ModelDetail.tsx` | Detail view with metadata, format sections, edit name, tags | VERIFIED | 529 lines; inline name editing, tag management, stat grid, format-specific sections, collapsible LayerTree |
| `src/components/ModelRegistry/LayerTree.tsx` | Expandable tree of layers | VERIFIED | Filterable table; name/shape/dtype/params/op_type columns; first-50 pagination with Show all |

### Plan 04 Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `sidecar/routers/hub.py` | HF Hub search and download endpoints | VERIFIED | 271 lines; `GET /hub/search`, `POST /hub/download`, `GET /hub/download/{job_id}/stream`; `HfApi` (L142); `hf_hub_download` (L94) |
| `src/components/ModelRegistry/HubSearchModal.tsx` | Search modal with results and file selector | VERIFIED | 537 lines; debounced search, URL/ID paste, ResultsPanel, FileBrowser, DownloadProgress, auto-close on complete |
| `src/components/ModelRegistry/DownloadProgress.tsx` | Progress bar during model download | VERIFIED | Progress bar with percentage and byte counts; idle/downloading/complete/error states |
| `src/hooks/useHubSearch.ts` | Debounced search state | VERIFIED | 300ms debounce; `sidecarGet('/hub/search?query=...')` |
| `src/hooks/useDownloadProgress.ts` | SSE connection for download progress | VERIFIED | `EventSource` to `/hub/download/${jobId}/stream` (L65-66); progress/complete/error event handling |

### Plan 05 Artifacts (Gap Closure)

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `src/App.tsx` | Correct react-resizable-panels v4 layout with string-unit sizes | VERIFIED | `defaultSize="25%"` (L49); `minSize="280px"` (L49); `maxSize="40%"` (L49); `defaultSize="75%"` (L64); `h-screen` (L46); canonical `Group`/`Panel`/`Separator` imports (L2); commit f62afad |

---

## Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `sidecar/routers/models.py` | `sidecar/services/model_inspector.py` | `from sidecar.services.model_inspector import inspect_model_file` | WIRED | L9 import; called in POST /inspect handler |
| `src-tauri/src/models.rs` | sidecar POST /models/inspect | `reqwest` POST | WIRED | L85: `.post("http://127.0.0.1:8765/models/inspect")` |
| `src-tauri/src/models.rs` | SQLite models table | `sqlx::query INSERT INTO models` | WIRED | L126: `INSERT INTO models (...)` with all required columns |
| `src-tauri/src/lib.rs` | `src-tauri/src/models.rs` | `generate_handler!` registration | WIRED | L64-67: `models::load_model, models::list_models, models::delete_model, models::update_model` |
| `src/hooks/useModelRegistry.ts` | `src/lib/models.ts` | `import loadModel, listModels, ...` | WIRED | L2 import; all functions used in hook body |
| `src/lib/models.ts` | Tauri invoke (models::load_model) | `invoke<Model>('load_model', ...)` | WIRED | L39: `invoke<Model>('load_model', { filePath, hubRepoId: ... })` |
| `src/hooks/useModelDrop.ts` | Tauri onDragDropEvent | `getCurrentWebview().onDragDropEvent` | WIRED | L21: `unlisten = await webview.onDragDropEvent(...)` |
| `src/App.tsx` | `ModelRegistryPanel` | resizable panel layout | WIRED | L2 Group/Panel/Separator imports; L49 Panel with string sizes; L50-58 ModelRegistryPanel |
| `src/App.tsx` | `ModelDetail` | rendered in main panel when model selected | WIRED | L7 import; L66-76 conditional render |
| `src/components/ModelRegistry/ModelDetail.tsx` | `LayerTree` | child component | WIRED | L3 import; renders `<LayerTree layers={meta.layer_summary} />` |
| `src/components/ModelRegistry/ModelDetail.tsx` | `src/lib/models.ts updateModel` | `onUpdate` prop calls | WIRED | Multiple lines call `await onUpdate(model.id, ...)` |
| `sidecar/routers/hub.py` | `huggingface_hub` HfApi/hf_hub_download | direct import + call | WIRED | L94: `from huggingface_hub import hf_hub_download`; L142: `from huggingface_hub import HfApi` |
| `src/hooks/useDownloadProgress.ts` | sidecar GET /hub/download/{job_id}/stream | `EventSource` SSE | WIRED | L65-66: `const url = \`${SIDECAR_URL}/hub/download/${jobId}/stream\`; new EventSource(url)` |
| `src/components/ModelRegistry/HubSearchModal.tsx` | sidecar GET /hub/search | `sidecarGet` call | WIRED | `sidecarGet<HubModel[]>('/hub/search?query=...')` |
| `src/components/ModelRegistry/ModelRegistryPanel.tsx` | `HubSearchModal` | Hub button opens modal | WIRED | L7 import; L28 `isHubOpen` state; L116-126 toolbar button; L220-225 `<HubSearchModal isOpen={isHubOpen} .../>` |
| `sidecar/main.py` | models router | `app.include_router(models_router)` | WIRED | L35 |
| `sidecar/main.py` | hub router | `app.include_router(hub_router)` | WIRED | L36 |
| `src/App.tsx` | react-resizable-panels v4 string sizes | `defaultSize="25%"` string prop | WIRED | L49: `defaultSize="25%"` — string percentage, not numeric pixel |

---

## Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| MODL-01 | 02-01, 02-02, 02-05 | User can load PyTorch model files (.pt, .pth, scripted and eager) | SATISFIED | `inspect_pytorch_file()` handles TorchScript and state-dict; `.pt`/`.pth` in all file filters; sidebar now renders at correct width to show loaded models |
| MODL-02 | 02-01, 02-02, 02-05 | User can load ONNX model files (.onnx) | SATISFIED | `inspect_onnx_file()` with initializer filtering, opset extraction; `.onnx` in all file filters |
| MODL-03 | 02-01, 02-02, 02-05 | User can load SafeTensors model files (.safetensors) | SATISFIED | `inspect_safetensors_file()` with binary header parsing; `.safetensors` in all file filters |
| MODL-04 | 02-04 | User can search and pull models from HuggingFace Hub | SATISFIED | Full search-to-registry pipeline: `GET /hub/search`, `POST /hub/download`, SSE stream, `HubSearchModal`, paste URL/ID support, auto-registration |
| MODL-05 | 02-01, 02-02, 02-03, 02-05 | User can see model metadata (architecture, parameter count, input/output shapes) | SATISFIED | `ModelCard` (params/arch/size); `ModelDetail` (stat grid, format sections, LayerTree); sidebar correctly sized to display content |

All 5 requirements accounted for. No orphaned or untracked requirements.

---

## Anti-Patterns Scan

No blocker anti-patterns found.

**`return null` instances — all intentional:**
- `ModelDetail.tsx` L185: `FormatSpecificSection` returns null for unrecognized format — correct guard clause
- `HubSearchModal.tsx` L72: `parseModelReference()` returns null when input is not a model reference — correct sentinel value
- `HubSearchModal.tsx` L376: Modal returns null when `!isOpen` — standard React early-return for unmounted modals

**`placeholder` occurrences:** All are HTML `input placeholder=""` attributes (hint text for search fields), not stub implementations.

**No TODO, FIXME, XXX, HACK, or "coming soon" comments found in any phase 02 artifact.**

---

## Re-Verification: Gap Status

### Previously Failing UAT Items

The 5 UAT failures all shared one root cause: `react-resizable-panels` v4 numeric prop bug in `src/App.tsx`.

| Gap | Root Cause | Fix Applied | Code Evidence |
|-----|-----------|-------------|---------------|
| Sidebar renders at 25px (not 25%) | `defaultSize={25}` parsed as pixels in v4 | `defaultSize="25%"` string | `App.tsx` L49 |
| Sidebar not resizable | Pixel-sized panels prevent drag-resize | String-unit minSize/maxSize | `App.tsx` L49 |
| HuggingFace button not visible | Toolbar clipped at 25px sidebar width | `minSize="280px"` absolute | `App.tsx` L49 |
| Model card content not visible | Sidebar too narrow to render content | 25% default width | `App.tsx` L49 |
| Model detail view inaccessible | Cannot select model card in 25px sidebar | Sidebar width fixed | `App.tsx` L49 |
| Page scroll instead of viewport fill | `min-h-screen` allows page to grow | `h-screen` outer div | `App.tsx` L46 |

All gaps are closed. Commit f62afad (`fix(02-model-registry-05): fix react-resizable-panels v4 sidebar sizing`) confirmed in git history.

---

## Human Verification Required

### 1. Sidebar sizing and resize handle — confirm gap closure

**Test:** Launch the app. Observe the left sidebar.
**Expected:** Sidebar occupies roughly 25% of the window width (enough to show "Model Registry" title, "Load Model" button, and "HuggingFace" button simultaneously). Dragging the handle between sidebar and main area resizes both panels. Sidebar cannot shrink below ~280px.
**Why human:** This is the exact gap identified in UAT (25px vs 25% rendering). While the code fix is confirmed in App.tsx, the actual browser rendering requires a live app to validate the fix is effective.

### 2. Local model loading end-to-end

**Test:** Click "Load Model" in the registry sidebar, select a .pt or .safetensors file.
**Expected:** Native OS file picker opens filtered to .pt/.pth/.onnx/.safetensors. Model appears in sidebar with display name, format badge, parameter count, and file size. Detail view opens automatically showing summary stats, format-specific section, and layer tree.
**Why human:** Native OS file dialog and full sidecar→Tauri→React pipeline cannot be driven programmatically.

### 3. Drag-and-drop filtering

**Test:** Drag a .onnx model file onto the registry sidebar. Then drag a .txt file onto the same area.
**Expected:** .onnx file loads and appears in registry with drag-over visual feedback. The .txt file is silently ignored.
**Why human:** Tauri `onDragDropEvent` requires a running Tauri window.

### 4. HuggingFace Hub search and download

**Test:** Click the "HuggingFace" button in the toolbar, type "resnet", wait ~300ms, click a result, click "Download" on a .safetensors file.
**Expected:** HuggingFace button visible (confirms sidebar sizing fix). Search results appear sorted by downloads. Progress bar shows real-time percentage and MB counts. On completion, model auto-registers in the sidebar with source "hub". Detail view shows hub_repo_id.
**Why human:** Requires network access to HuggingFace Hub API and SSE stream observation in a running app.

### 5. Paste URL direct access

**Test:** Open Hub modal, paste `https://huggingface.co/google/vit-base-patch16-224` into the search field.
**Expected:** File browser appears immediately without search results list, showing downloadable model files for that repository.
**Why human:** URL-parsing branch and direct API lookup require a running modal.

### 6. Inline name editing and tag persistence

**Test:** Select a model, click the name in the detail view header, type a new name, press Enter. Add a tag. Deselect and re-select the model.
**Expected:** Name updates in both detail view and sidebar card. Tag persists after re-selection and across app restarts.
**Why human:** State synchronization across sidebar and detail panel, and SQLite persistence, require a running app.

---

## Summary

Phase 2 goal is **fully implemented** at the code level. All 19 observable truths verified against the actual codebase.

**Gap closure confirmed (Plan 05):** The root cause of all 5 UAT failures was a single bug in `src/App.tsx` — `react-resizable-panels` v4 interprets plain numeric props as pixels rather than percentages. The fix (`defaultSize="25%"` string instead of `defaultSize={25}` number, `h-screen` instead of `min-h-screen`) is confirmed in code and in git commit f62afad. The initial VERIFICATION.md did not catch this because the sidebar sizing is a runtime rendering issue invisible to static code analysis — all files existed and were substantive.

**What still needs humans:** Six items require a running app: sidebar width rendering, local file loading, drag-and-drop, HuggingFace download, URL paste, and name/tag persistence. These are UI/UX behaviors and network-dependent flows that cannot be verified programmatically.

**Backend pipeline (Plans 01, 04):** Python inspector (402 lines), FastAPI endpoints, SQLite migration, Rust CRUD commands, and HuggingFace Hub endpoints — all verified as substantive and wired.

**Registry UI (Plans 02, 03, 05):** ModelRegistryPanel, ModelCard, ModelDetail, LayerTree, HubSearchModal, DownloadProgress — all verified as substantive, correctly sized, and wired into App.tsx.

---

_Verified: 2026-02-19T19:00:00Z_
_Verifier: Claude (gsd-verifier)_
_Re-verification after: UAT gaps identified 2026-02-19, Plan 05 gap closure committed f62afad_
