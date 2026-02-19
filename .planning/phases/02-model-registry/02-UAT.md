---
status: diagnosed
phase: 02-model-registry
source: [02-01-SUMMARY.md, 02-02-SUMMARY.md, 02-03-SUMMARY.md, 02-04-SUMMARY.md, 02-05-SUMMARY.md]
started: 2026-02-19T19:00:00Z
updated: 2026-02-19T19:20:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Resizable Sidebar Layout
expected: App opens showing a left sidebar (~25% width) with "Model Registry" title and a main content area on the right. A vertical drag handle between panels allows resizing the sidebar. The sidebar has "Load Model" and "HuggingFace" buttons visible in the toolbar.
result: pass

### 2. Empty State
expected: With no models loaded, the registry sidebar shows an empty state placeholder with an icon and text prompting you to load a model, along with a button to open the file dialog.
result: pass

### 3. Load Local Model via File Dialog
expected: Clicking "Load Model" opens the native OS file picker filtered to model extensions (.pt, .pth, .onnx, .safetensors). After selecting a model file, it appears in the sidebar list and is auto-selected.
result: pass

### 4. Model Card Display
expected: Each loaded model in the sidebar shows: display name, a colored format badge (PyTorch=orange, ONNX=blue, SafeTensors=green), parameter count (e.g. "25.6M"), architecture type, and file size (e.g. "98 MB").
result: pass

### 5. Model Detail View
expected: Clicking a model in the sidebar shows a detail view in the main content area. The detail view shows: model name with edit icon, format badge, source badge, summary stats grid (parameters, file size, architecture, format, input/output shapes), and a format-specific section.
result: pass

### 6. Layer Tree
expected: In the model detail view, there is a collapsible "Layers / Tensors" section. Expanding it shows a table with columns for Name (monospace), Shape, Dtype, and Params. A filter input lets you search by layer name. If many layers, first 50 show with a "Show all" button.
result: pass

### 7. Edit Model Name
expected: In the detail view, clicking the pencil icon next to the model name activates inline editing. Typing a new name and pressing Enter saves it. The updated name reflects in both the detail view header and the sidebar card.
result: pass

### 8. Tag Management
expected: In the detail view, clicking "Add tag" shows an inline text input. Typing a tag name and pressing Enter adds it as a pill. Each tag pill has an X button to remove it. Tags persist after switching between models.
result: issue
reported: "tag does not persist when switching models"
severity: major

### 9. Remove Model
expected: On a model card in the sidebar, a kebab menu (three dots) shows a "Remove" option. Clicking it shows an inline confirmation. Confirming removes the model from the list and the main area returns to the default view.
result: pass

### 10. Disk Usage Summary
expected: At the bottom of the registry sidebar, a footer shows the total number of loaded models and their aggregate disk usage (e.g. "3 models - 245.8 MB").
result: pass

### 11. Drag-Drop Model Loading
expected: Dragging a model file onto the registry sidebar shows a visual drag-over indicator (dashed border overlay with drop text). Dropping the file loads and adds it to the registry.
result: issue
reported: "dragging and dropping a model adds it to the registry twice"
severity: major

### 12. HuggingFace Hub Search
expected: Clicking the "HuggingFace" button opens a search modal. Typing a query (e.g. "resnet") shows matching models with model ID, author, download count, and pipeline tag for each result.
result: pass

### 13. HuggingFace Download with Progress
expected: In the Hub search modal, clicking a model result shows its downloadable files. Clicking "Download" shows a progress bar with percentage and byte counts. After completion, the model is automatically added to the local registry.
result: issue
reported: "clicking a model shows unknown file sizes for files in list. download bar remains at 0% until download completes."
severity: major

### 14. Paste HuggingFace URL
expected: In the Hub search modal, pasting a HuggingFace model URL (e.g. "https://huggingface.co/google/vit-base-patch16-224") or a model ID directly shows the file browser for that model without searching.
result: pass

## Summary

total: 14
passed: 11
issues: 3
pending: 0
skipped: 0

## Gaps

- truth: "Tags persist after switching between models"
  status: failed
  reason: "User reported: tag does not persist when switching models"
  severity: major
  test: 8
  root_cause: "Positional SQL parameter mismatch in Rust update_model command. Dynamic SET clause hardcodes ?2 for display_name and ?3 for tags, but .bind() calls are sequential/conditional. When only tags are provided (display_name=None), the tags value binds to ?2 but SQL expects it at ?3. Query silently fails, optimistic UI masks the error."
  artifacts:
    - path: "src-tauri/src/models.rs"
      issue: "Lines 204-222: hardcoded ?2/?3 positional params don't match sequential .bind() order when one field is None"
    - path: "src/components/ModelRegistry/ModelDetail.tsx"
      issue: "Lines 268-272: no error handling on onUpdate call, optimistic setTags masks backend failure"
    - path: "src/hooks/useModelRegistry.ts"
      issue: "Lines 65-73: updateModelEntry has no error handling, models state never corrected on failure"
  missing:
    - "Assign bind positions dynamically (incrementing counter) in update_model instead of hardcoded ?2/?3"
    - "Add error handling to addTag/removeTag to revert local state on failure"
  debug_session: ".planning/debug/tags-not-persisting.md"

- truth: "Dropping a model file adds it to the registry once"
  status: failed
  reason: "User reported: dragging and dropping a model adds it to the registry twice"
  severity: major
  test: 11
  root_cause: "React StrictMode double-invokes the useEffect in useModelDrop.ts. The async IIFE registering onDragDropEvent creates a race: cleanup runs before await resolves, so unlisten is still undefined — cleanup is a no-op and the first listener leaks. StrictMode re-mounts and registers a second listener. Both fire on drop."
  artifacts:
    - path: "src/hooks/useModelDrop.ts"
      issue: "Lines 16-45: async cleanup race in useEffect — unlisten captured before await resolves, cleanup is no-op"
    - path: "src/main.tsx"
      issue: "Line 7: React.StrictMode triggers the double-invocation"
  missing:
    - "Use cancelled boolean flag pattern: set let cancelled=false in effect, set true in cleanup, check after await — if cancelled, immediately call unlisten and bail"
  debug_session: ".planning/debug/model-drop-duplicate.md"

- truth: "HuggingFace file browser shows file sizes and download progress bar updates in real time"
  status: failed
  reason: "User reported: clicking a model shows unknown file sizes for files in list. download bar remains at 0% until download completes."
  severity: major
  test: 13
  root_cause: "Two distinct bugs in sidecar/routers/hub.py: (1) File sizes: HfApi.list_models() never populates sibling.size even with full=True. Need model_info(repo_id, files_metadata=True) for actual sizes. (2) Progress bar: _ProgressReporter inherits tqdm TTY auto-detection. Sidecar runs as subprocess with no TTY, so tqdm sets disable=True. update() becomes no-op, self.n stays 0, all progress events report 0%."
  artifacts:
    - path: "sidecar/routers/hub.py"
      issue: "Line 170: list_models siblings never have size. Lines 48-70: _ProgressReporter disabled by tqdm TTY detection, self.n never increments"
  missing:
    - "Add GET /hub/models/{repo_id}/files endpoint using HfApi().model_info(repo_id, files_metadata=True) for file sizes"
    - "In _ProgressReporter.__init__(), force self.disable = False after super().__init__() so update() increments self.n"
  debug_session: ".planning/debug/hub-filesizes-and-progress.md"
