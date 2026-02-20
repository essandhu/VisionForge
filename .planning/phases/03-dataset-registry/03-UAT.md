---
status: diagnosed
phase: 03-dataset-registry
source: [03-01-SUMMARY.md, 03-02-SUMMARY.md, 03-03-SUMMARY.md, 03-04-SUMMARY.md]
started: 2026-02-20T00:20:00Z
updated: 2026-02-20T00:45:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Tabbed Sidebar with Models/Datasets Tabs
expected: Left sidebar shows "Models" and "Datasets" tabs at top. Active tab has blue bottom border. Models tab active by default showing model registry.
result: pass

### 2. Tab Switching Between Models and Datasets
expected: Clicking "Datasets" tab switches sidebar to show the Dataset Registry panel (with "Load Dataset" button and empty state). Clicking "Models" switches back to model registry. Previously selected items are preserved when switching back.
result: pass

### 3. Load Dataset via Folder Picker
expected: Clicking "Load Dataset" button opens a native folder picker dialog. Selecting a dataset folder (COCO, VOC, or ImageNet format) loads it — a dataset card appears in the list showing the dataset name, format badge, sample count, and class count.
result: pass

### 4. Dataset Card Display
expected: Each loaded dataset shows a card with: display name (derived from folder name), colored format badge (COCO=purple, VOC=teal, ImageNet=amber), sample count (e.g. "5,000 samples"), class count (e.g. "80 classes"). Selected card has highlighted border/background.
result: pass

### 5. Drag-Drop Dataset Folder Loading
expected: Dragging a folder onto the Datasets panel shows a semi-transparent blue overlay. Dropping the folder loads the dataset and adds it to the registry list.
result: pass

### 6. Dataset Detail Panel with Metadata
expected: Selecting a dataset from the list shows a detail panel in the main area with: header (name, format badge, source badge, root path), stat cards (sample count, class count, format, source), and a collapsible class breakdown list sorted by count.
result: pass

### 7. Dataset Thumbnail Grid
expected: Below the metadata in the detail panel, a thumbnail grid shows dataset sample images in a responsive grid (4 columns on wide screen, fewer on narrow). Thumbnails load lazily (not all at once). A skeleton loading state appears while fetching.
result: issue
reported: "samples flicker then show 'no samples found', even though the page count seems accurate based on total sample count"
severity: major

### 8. Annotation Overlays on Thumbnails
expected: Bounding boxes render as colored rectangles with small class labels on the thumbnails. Segmentation masks (if present) render with ~30% opacity colored fill. Keypoints (if present) render as small colored dots. Annotations are ON by default.
result: skipped
reason: Blocked by Test 7 — thumbnails don't load

### 9. Annotation Toggle Controls
expected: Above or near the thumbnail grid, toggle buttons for "Boxes", "Masks", and "Keypoints" are visible. Each can be toggled independently. Turning off "Boxes" hides bounding box overlays while keeping masks/keypoints. Masks/Keypoints toggles only appear if the dataset has those annotation types.
result: skipped
reason: Blocked by Test 7 — thumbnails don't load

### 10. Class Chip Filtering
expected: A row of class name chips appears above the thumbnail grid. Clicking a chip filters the grid to show only samples containing that class. Active chips are colored, inactive are gray. Multiple chips can be selected.
result: skipped
reason: Blocked by Test 7 — thumbnails don't load

### 11. Pagination Through Dataset Samples
expected: Below the thumbnail grid, Prev/Next buttons allow navigating through pages of samples (50 per page). Page indicator shows "Page X of Y". Prev is disabled on first page, Next on last page.
result: issue
reported: "pagination buttons appear and change the active page number on click, but each page still has 'no samples found'"
severity: major

### 12. Remove Dataset from Registry
expected: A kebab menu (three dots) on a dataset card or a "Remove Dataset" button in the detail panel shows a remove option. Confirming removal deletes the dataset from the list. If it was selected, the detail panel clears.
result: pass

### 13. HuggingFace Datasets Search Modal
expected: An orange "HuggingFace" button in the Datasets panel toolbar opens a search modal. Typing a query (e.g. "coco", "imagenet") returns dataset results showing name, author, download count, and tags. Selecting a result shows available splits with sample counts and a detected format badge.
result: pass

### 14. HuggingFace Dataset Download and Auto-Registration
expected: After selecting a dataset and split in the HF modal, clicking "Download" starts a download with a progress bar. On completion, the dataset is automatically added to the registry with source="huggingface" and the modal closes.
result: issue
reported: "after clicking download, progress bar and percentage remain locked at 0% until eventually the download fails with error: connection lost"
severity: major

## Summary

total: 14
passed: 8
issues: 3
pending: 0
skipped: 3

## Gaps

- truth: "Thumbnail grid shows dataset sample images in a responsive grid with lazy loading"
  status: failed
  reason: "User reported: samples flicker then show 'no samples found', even though the page count seems accurate based on total sample count"
  severity: major
  test: 7
  root_cause: "ID mismatch: sidecar POST /datasets/inspect generates UUID and caches under it, but Rust load_dataset generates its own hex ID for SQLite. Frontend sends SQLite hex ID to sidecar GET /datasets/{id}/samples, which fails cache lookup (keyed by UUID), returning 422. Error is swallowed by catch block."
  artifacts:
    - path: "src-tauri/src/datasets.rs"
      issue: "Line 126: generate_id() creates new ID instead of using sidecar's dataset_id from inspect response"
    - path: "sidecar/routers/datasets.py"
      issue: "Line 63: uuid.uuid4() generates cache key that never matches frontend's ID"
    - path: "src/components/DatasetRegistry/DatasetBrowser.tsx"
      issue: "Line 186: catch block swallows 422 error, sets samples to empty array"
  missing:
    - "Rust load_dataset must extract dataset_id from sidecar inspect response and use it as SQLite record ID"
  debug_session: ".planning/debug/samples-not-loading.md"

- truth: "Pagination navigates through pages of samples showing thumbnails on each page"
  status: failed
  reason: "User reported: pagination buttons appear and change the active page number on click, but each page still has 'no samples found'"
  severity: major
  test: 11
  root_cause: "Same root cause as Test 7 — ID mismatch between SQLite record and sidecar cache. Pagination controls work because sampleCount comes from SQLite (correct), but sample fetch fails because dataset_id doesn't match sidecar cache key."
  artifacts:
    - path: "src-tauri/src/datasets.rs"
      issue: "Same as Test 7 — generate_id() vs sidecar UUID"
  missing:
    - "Same fix as Test 7 — use sidecar's dataset_id"
  debug_session: ".planning/debug/samples-not-loading.md"

- truth: "HuggingFace dataset download completes with progress bar and auto-registers in registry"
  status: failed
  reason: "User reported: after clicking download, progress bar and percentage remain locked at 0% until eventually the download fails with error: connection lost"
  severity: major
  test: 14
  root_cause: "EventSource 'error' event handler in useDownloadProgress.ts catches both server-sent error messages AND connection-level errors. Connection-level errors have no .data property, causing JSON.parse(undefined) to throw, which triggers es.close() — permanently killing the connection on any transient error during SSE handshake. Secondary: CORS allow_origins missing http://127.0.0.1:1420."
  artifacts:
    - path: "src/hooks/useDownloadProgress.ts"
      issue: "Line 145: addEventListener('error') doesn't distinguish connection-level vs server-sent errors; es.close() called on first transient error"
    - path: "sidecar/main.py"
      issue: "CORS allow_origins missing http://127.0.0.1:1420 Vite dev server origin"
  missing:
    - "Guard error handler: check typeof event.data before JSON.parse; let connection-level errors use onerror with retry counter"
    - "Add http://127.0.0.1:1420 to CORS allow_origins"
  debug_session: ".planning/debug/hf-download-stuck.md"
