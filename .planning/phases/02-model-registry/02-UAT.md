---
status: diagnosed
phase: 02-model-registry
source: [02-01-SUMMARY.md, 02-02-SUMMARY.md, 02-03-SUMMARY.md, 02-04-SUMMARY.md]
started: 2026-02-19T07:30:00Z
updated: 2026-02-19T07:45:00Z
---

## Current Test

[testing complete]

## Tests

### 1. App Launch with Registry Sidebar
expected: App opens showing a resizable left sidebar (model registry panel) and a main content area on the right. The sidebar has a "Model Registry" title, a "Load Model" button, and a "HuggingFace" button in the toolbar. Main area shows the status dashboard. A drag handle between panels allows resizing.
result: issue
reported: "left sidebar is not resizeable and the current approach does not allow for enough space for all the information to be displayed, needs to be reworked based on frontend best practices"
severity: major

### 2. Empty State
expected: With no models loaded, the registry sidebar shows an empty state placeholder with an icon and text like "Load a model to get started" along with a button to open the file dialog.
result: pass

### 3. Load Local Model via File Dialog
expected: Clicking "Load Model" opens the native OS file picker filtered to model file extensions (.pt, .pth, .onnx, .safetensors). After selecting a model file, it appears in the sidebar list and is auto-selected.
result: issue
reported: "Uploading via os file picker worked. Can't see what is displayed after that due to limited sidebar size"
severity: major

### 4. Model Card Display
expected: Each loaded model in the sidebar shows: display name, a colored format badge (PyTorch=orange, ONNX=blue, SafeTensors=green), parameter count (e.g. "25.6M"), architecture type (transformer/cnn/etc.), and file size (e.g. "98 MB").
result: issue
reported: "Can't tell due to limited sidebar size"
severity: major

### 5. Model Detail View
expected: Clicking a model in the sidebar shows a detail view in the main content area (replacing the status dashboard). The detail view shows: model name with edit icon, format badge, source badge, summary stats grid (parameters, file size, architecture, format, input/output shapes), and a format-specific section (e.g. ONNX shows opset version, SafeTensors shows tensor count).
result: issue
reported: "sidebar content not visible due to limited size"
severity: major

### 6. Layer Tree
expected: In the model detail view, there is a collapsible "Layers / Tensors" section. Expanding it shows a table with columns for Name (monospace), Shape, Dtype, and Params. A filter input above the table lets you search by layer name. If the model has many layers, only the first 50 show with a "Show all" button.
result: skipped
reason: Blocked by sidebar sizing issue — cannot select model to open detail view

### 7. Edit Model Name
expected: In the detail view, clicking the pencil icon next to the model name activates inline editing. Typing a new name and pressing Enter saves it. The updated name reflects in both the detail view header and the sidebar card.
result: skipped
reason: Blocked by sidebar sizing issue — cannot select model to open detail view

### 8. Tag Management
expected: In the detail view, clicking "Add tag" (or +) shows an inline text input. Typing a tag name and pressing Enter adds it as a pill. Each tag pill has an X button to remove it. Tags persist after switching between models.
result: skipped
reason: Blocked by sidebar sizing issue — cannot select model to open detail view

### 9. Remove Model from Registry
expected: On a model card in the sidebar, clicking the kebab menu (three dots) shows a "Remove" option. Clicking it shows an inline confirmation. Confirming removes the model from the list. If it was the selected model, the main area returns to the status dashboard.
result: skipped
reason: Blocked by sidebar sizing issue — cannot interact with model cards

### 10. Disk Usage Summary
expected: At the bottom of the registry sidebar, a footer shows the total number of loaded models and their aggregate disk usage (e.g. "3 models - 245.8 MB").
result: skipped
reason: Blocked by sidebar sizing issue — footer not visible

### 11. Drag-Drop Model Loading
expected: Dragging a model file (.pt, .pth, .onnx, or .safetensors) onto the registry sidebar shows a visual drag-over indicator (dashed border overlay with "Drop model file here" text). Dropping the file loads and adds it to the registry.
result: skipped
reason: Blocked by sidebar sizing issue — drop target area too small to use

### 12. HuggingFace Hub Search
expected: Clicking the "HuggingFace" button in the toolbar opens a search modal. Typing a query (e.g. "resnet") shows matching models after a brief debounce, with model ID, author, download count, and pipeline tag for each result.
result: issue
reported: "huggingface button not visible"
severity: major

### 13. HuggingFace Download with Progress
expected: In the Hub search modal, clicking a model result shows its downloadable files (filtered to .pt, .pth, .onnx, .safetensors). Clicking "Download" on a file shows a progress bar with percentage and byte counts. After completion, the model is automatically added to the local registry and the modal closes.
result: skipped
reason: Blocked — HuggingFace button not visible, cannot open modal

### 14. Paste HuggingFace Model URL
expected: In the Hub search modal, pasting a HuggingFace model URL (e.g. "https://huggingface.co/google/vit-base-patch16-224") or a model ID (e.g. "google/vit-base-patch16-224") directly shows the file browser for that model without needing to search.
result: skipped
reason: Blocked — HuggingFace button not visible, cannot open modal

## Summary

total: 14
passed: 1
issues: 5
pending: 0
skipped: 8

## Gaps

- truth: "App opens with a resizable left sidebar and main content area with a drag handle between panels"
  status: failed
  reason: "User reported: left sidebar is not resizeable and the current approach does not allow for enough space for all the information to be displayed, needs to be reworked based on frontend best practices"
  severity: major
  test: 1
  root_cause: "react-resizable-panels v4 interprets plain numbers as pixels, not percentages. defaultSize={25} renders 25px wide instead of 25%. Additionally outer container uses min-h-screen instead of h-screen, and v4 import aliases mask v3 API usage."
  artifacts:
    - path: "src/App.tsx"
      issue: "Panel sizes passed as numbers (pixels) instead of strings (percentages); outer container min-h-screen instead of h-screen; import aliases misleading"
  missing:
    - "Change Panel defaultSize/minSize/maxSize to strings: '25%', '280px', '40%'"
    - "Change outer container from min-h-screen to h-screen"
    - "Use canonical v4 import names (Group, Panel, Separator)"
  debug_session: ".planning/debug/sidebar-sizing.md"
- truth: "After selecting a model file via file dialog, it appears in the sidebar list and is auto-selected with visible content"
  status: failed
  reason: "User reported: Uploading via os file picker worked. Can't see what is displayed after that due to limited sidebar size"
  severity: major
  test: 3
  root_cause: "Same root cause as test 1 — sidebar renders at 25px due to number-as-pixels in react-resizable-panels v4"
  artifacts:
    - path: "src/App.tsx"
      issue: "Panel sizes passed as numbers (pixels) instead of strings (percentages)"
  missing: []
  debug_session: ".planning/debug/sidebar-sizing.md"
- truth: "Model card shows display name, format badge, parameter count, architecture type, and file size"
  status: failed
  reason: "User reported: Can't tell due to limited sidebar size"
  severity: major
  test: 4
  root_cause: "Same root cause as test 1 — sidebar renders at 25px due to number-as-pixels in react-resizable-panels v4"
  artifacts:
    - path: "src/App.tsx"
      issue: "Panel sizes passed as numbers (pixels) instead of strings (percentages)"
  missing: []
  debug_session: ".planning/debug/sidebar-sizing.md"
- truth: "Clicking a model in the sidebar shows a detail view in the main content area with full metadata"
  status: failed
  reason: "User reported: sidebar content not visible due to limited size"
  severity: major
  test: 5
  root_cause: "Same root cause as test 1 — sidebar renders at 25px due to number-as-pixels in react-resizable-panels v4"
  artifacts:
    - path: "src/App.tsx"
      issue: "Panel sizes passed as numbers (pixels) instead of strings (percentages)"
  missing: []
  debug_session: ".planning/debug/sidebar-sizing.md"
- truth: "HuggingFace button in toolbar opens a search modal"
  status: failed
  reason: "User reported: huggingface button not visible"
  severity: major
  test: 12
  root_cause: "Same root cause as test 1 — sidebar toolbar clipped at 25px width, HuggingFace button overflows invisible"
  artifacts:
    - path: "src/App.tsx"
      issue: "Panel sizes passed as numbers (pixels) instead of strings (percentages)"
  missing: []
  debug_session: ".planning/debug/sidebar-sizing.md"
