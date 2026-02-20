---
status: diagnosed
phase: 03-dataset-registry
source: [03-01-SUMMARY.md, 03-02-SUMMARY.md, 03-03-SUMMARY.md, 03-04-SUMMARY.md, 03-05-SUMMARY.md]
started: 2026-02-20T00:20:00Z
updated: 2026-02-20T06:15:00Z
---

## Current Test
<!-- OVERWRITE each test - shows where we are -->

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
reported: "sample skeletons are shown but images never load"
severity: major
previous: issue — "samples flicker then show 'no samples found'" (fixed in 03-05)

### 8. Annotation Overlays on Thumbnails
expected: Bounding boxes render as colored rectangles with small class labels on the thumbnails. Segmentation masks (if present) render with ~30% opacity colored fill. Keypoints (if present) render as small colored dots. Annotations are ON by default.
result: issue
reported: "just the loading skeleton with nothing else"
severity: major
previous: skipped — blocked by Test 7

### 9. Annotation Toggle Controls
expected: Above or near the thumbnail grid, toggle buttons for "Boxes", "Masks", and "Keypoints" are visible. Each can be toggled independently. Turning off "Boxes" hides bounding box overlays while keeping masks/keypoints. Masks/Keypoints toggles only appear if the dataset has those annotation types.
result: issue
reported: "toggle buttons not visible"
severity: major
previous: skipped — blocked by Test 7

### 10. Class Chip Filtering
expected: A row of class name chips appears above the thumbnail grid. Clicking a chip filters the grid to show only samples containing that class. Active chips are colored, inactive are gray. Multiple chips can be selected.
result: issue
reported: "there is a chip that says 'Boxes' for every dataset, but nothing else"
severity: major
previous: skipped — blocked by Test 7

### 11. Pagination Through Dataset Samples
expected: Below the thumbnail grid, Prev/Next buttons allow navigating through pages of samples (50 per page). Page indicator shows "Page X of Y". Prev is disabled on first page, Next on last page.
result: issue
reported: "buttons appear, page numbers change on click, but placeholders do not change or refresh on click"
severity: major
previous: issue — "pagination buttons change page number but 'no samples found'" (fixed in 03-05)

### 12. Remove Dataset from Registry
expected: A kebab menu (three dots) on a dataset card or a "Remove Dataset" button in the detail panel shows a remove option. Confirming removal deletes the dataset from the list. If it was selected, the detail panel clears.
result: pass

### 13. HuggingFace Datasets Search Modal
expected: An orange "HuggingFace" button in the Datasets panel toolbar opens a search modal. Typing a query (e.g. "coco", "imagenet") returns dataset results showing name, author, download count, and tags. Selecting a result shows available splits with sample counts and a detected format badge.
result: pass

### 14. HuggingFace Dataset Download and Auto-Registration
expected: After selecting a dataset and split in the HF modal, clicking "Download" starts a download with a progress bar. On completion, the dataset is automatically added to the registry with source="huggingface" and the modal closes.
result: issue
reported: "after downloading, 'sidecar inspect failed' error in sidebar, dataset not added"
severity: major
previous: issue — "progress bar locked at 0%, connection lost" (fixed in 03-05)

## Summary

total: 14
passed: 8
issues: 6
pending: 0
skipped: 0

## Gaps

- truth: "Thumbnail grid shows dataset sample images in a responsive grid with lazy loading"
  status: resolved
  reason: "Round 1: samples flicker then show 'no samples found' — fixed by 03-05 ID mismatch fix"
  severity: major
  test: 7
  root_cause: "ID mismatch (resolved in 03-05)"
  debug_session: ".planning/debug/samples-not-loading.md"

- truth: "Pagination navigates through pages of samples showing thumbnails on each page"
  status: resolved
  reason: "Round 1: pagination buttons but 'no samples found' — fixed by 03-05 ID mismatch fix"
  severity: major
  test: 11
  root_cause: "Same ID mismatch as Test 7 (resolved in 03-05)"
  debug_session: ".planning/debug/samples-not-loading.md"

- truth: "HuggingFace dataset download completes with progress bar and auto-registers in registry"
  status: resolved
  reason: "Round 1: progress bar locked at 0% — fixed by 03-05 EventSource error handler fix"
  severity: major
  test: 14
  root_cause: "EventSource error handler collision (resolved in 03-05)"
  debug_session: ".planning/debug/hf-download-stuck.md"

- truth: "Thumbnail grid shows dataset sample images (not just skeletons)"
  status: failed
  reason: "User reported: sample skeletons are shown but images never load"
  severity: major
  test: 7
  root_cause: "list_samples() in datasets.py computes idx but never writes it into public_sample. Frontend Sample interface expects index:number for thumbnail URL construction. sample.index is always undefined, producing /datasets/{id}/samples/undefined/thumbnail which returns 422."
  artifacts:
    - path: "sidecar/routers/datasets.py"
      issue: "Lines 164-167: idx computed for annotation lookup but never added to public_sample response"
    - path: "src/components/DatasetRegistry/DatasetBrowser.tsx"
      issue: "Line 88: thumbnail URL uses sample.index which is always undefined"
  missing:
    - "Add public_sample['index'] = idx to list_samples() after line 165"
  debug_session: ".planning/debug/thumbnails-not-loading.md"

- truth: "Annotation overlays (bounding boxes, masks, keypoints) render on thumbnails"
  status: failed
  reason: "User reported: just the loading skeleton with nothing else"
  severity: major
  test: 8
  root_cause: "Cascading from Test 7 — images never load so canvas overlay never renders. Additionally, _datasets_cache is ephemeral (wiped on sidecar restart), so datasets from previous sessions have no cache entry."
  artifacts:
    - path: "sidecar/routers/datasets.py"
      issue: "Line 20: _datasets_cache is module-level dict, not persisted across restarts"
  missing:
    - "Fix Test 7 index issue first; cache persistence is secondary concern"
  debug_session: ".planning/debug/thumbnails-not-loading.md"

- truth: "Annotation toggle buttons (Boxes, Masks, Keypoints) are visible above thumbnail grid"
  status: failed
  reason: "User reported: toggle buttons not visible"
  severity: major
  test: 9
  root_cause: "DatasetBrowser.tsx lines 146-147 check metadata.has_segmentation and metadata.has_keypoints. Only parse_coco() returns these keys; parse_voc() and parse_imagenet() omit them. Boxes toggle appears only when samples exist (blocked by Test 7). For non-COCO datasets, Masks/Keypoints toggles are correctly hidden."
  artifacts:
    - path: "src/components/DatasetRegistry/DatasetBrowser.tsx"
      issue: "Lines 146-147: toggle visibility depends on metadata keys only COCO provides"
    - path: "sidecar/services/dataset_inspector.py"
      issue: "parse_voc() and parse_imagenet() missing has_segmentation/has_keypoints keys"
  missing:
    - "Fix Test 7 first (Boxes toggle needs samples to render); add has_segmentation:false and has_keypoints:false to VOC/ImageNet parsers"
  debug_session: ".planning/debug/thumbnails-not-loading.md"

- truth: "Class name chips appear above thumbnail grid for filtering by class"
  status: failed
  reason: "User reported: there is a chip that says 'Boxes' for every dataset, but nothing else"
  severity: major
  test: 10
  root_cause: "The 'Boxes' chip is actually the annotation toggle being misidentified as a class chip. Class chips depend on samples being loaded to extract class names. Since samples have undefined index (Test 7), no sample data loads, so no class names are extracted."
  artifacts:
    - path: "src/components/DatasetRegistry/DatasetBrowser.tsx"
      issue: "Class chips derived from loaded samples; no samples = no chips"
  missing:
    - "Fix Test 7 first — class chips will populate once samples load correctly"
  debug_session: ".planning/debug/thumbnails-not-loading.md"

- truth: "Pagination refreshes thumbnails when navigating pages"
  status: failed
  reason: "User reported: buttons appear, page numbers change on click, but placeholders do not change or refresh on click"
  severity: major
  test: 11
  root_cause: "Cascading from Test 7. Pagination useEffect fires correctly on page change, but every page's samples have undefined index, so all thumbnail URLs are identical broken requests. No visible change between pages."
  artifacts:
    - path: "src/components/DatasetRegistry/DatasetBrowser.tsx"
      issue: "Line 195: useEffect dependency array is correct; issue is all pages produce same broken URLs"
  missing:
    - "Fix Test 7 — pagination will work once sample.index is populated"
  debug_session: ".planning/debug/thumbnails-not-loading.md"

- truth: "HuggingFace dataset auto-registers after download completes"
  status: failed
  reason: "User reported: after downloading, 'sidecar inspect failed' error in sidebar, dataset not added"
  severity: major
  test: 14
  root_cause: "Format incompatibility: HF datasets downloaded via datasets.load_dataset() are stored as Arrow binary files (~/.cache/huggingface/datasets/), not as image files. dataset_inspector.py detect_format() only recognizes COCO (JSON), VOC (XML), ImageNet (folder-of-images). HF Arrow cache has dataset_info.json with features/builder_name keys but no COCO annotations/images/categories. detect_format() returns 'unknown', inspect_dataset() raises ValueError, Tauri gets 422."
  artifacts:
    - path: "sidecar/services/dataset_inspector.py"
      issue: "Lines 21-76: detect_format() has no HuggingFace cache detection path"
    - path: "sidecar/services/dataset_inspector.py"
      issue: "Lines 414-445: inspect_dataset() has no 'huggingface' parse branch"
  missing:
    - "Add HF cache detection to detect_format(): look for dataset_info.json with features+builder_name keys"
    - "Add parse_huggingface() function: read dataset_info.json for splits/sample counts, extract ClassLabel from features"
    - "Add elif fmt == 'huggingface' branch to inspect_dataset()"
  debug_session: ".planning/debug/hf-inspect-failed.md"
