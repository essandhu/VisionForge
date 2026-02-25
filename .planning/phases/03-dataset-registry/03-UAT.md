---
status: complete
phase: 03-dataset-registry
source: [03-01-SUMMARY.md, 03-02-SUMMARY.md, 03-03-SUMMARY.md, 03-04-SUMMARY.md, 03-05-SUMMARY.md, 03-06-SUMMARY.md, 03-07-SUMMARY.md, 03-08-SUMMARY.md, 03-09-SUMMARY.md]
started: 2026-02-20T00:20:00Z
updated: 2026-02-25T13:00:00Z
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
expected: Below the metadata in the detail panel, a thumbnail grid shows dataset sample images in a responsive grid (4 columns on wide screen, fewer on narrow). Thumbnails load lazily (not all at once). A skeleton loading state appears while fetching, then actual images render.
result: pass
previous_rounds: ["issue — samples flicker then show 'no samples found' (fixed in 03-05)", "issue — sample skeletons shown but images never load (fix: 03-06 added index field, Pillow missing from requirements.txt)"]

### 8. Annotation Overlays on Thumbnails
expected: Bounding boxes render as colored rectangles with small class labels on the thumbnails. Segmentation masks (if present) render with ~30% opacity colored fill. Keypoints (if present) render as small colored dots. Annotations are ON by default.
result: skipped
reason: No COCO/VOC dataset available to test annotations; HF search doesn't yield downloadable COCO datasets

### 9. Annotation Toggle Controls
expected: Above or near the thumbnail grid, toggle buttons for "Boxes", "Masks", and "Keypoints" are visible (for COCO datasets with all annotation types). For VOC datasets, only "Boxes" appears. For ImageNet, no toggles appear. Each can be toggled independently. Turning off "Boxes" hides bounding box overlays.
result: skipped
reason: Only ImageNet datasets available (no toggle expected, correct behavior); no VOC/COCO to test toggle visibility

### 10. Class Chip Filtering
expected: A row of class name chips appears above the thumbnail grid showing the dataset's class names (e.g. "person", "car", "dog" for COCO). Clicking a chip filters the grid to show only samples containing that class. Active chips are colored, inactive are gray.
result: pass
previous_rounds: ["skipped — blocked by Test 7", "issue — only 'Boxes' chip shown (was annotation toggle, not class chip; fix: 03-06 index field)"]
note: "Dataset had single class 'img' — chip appeared correctly. Filtering works."

### 11. Pagination Through Dataset Samples
expected: Below the thumbnail grid, Prev/Next buttons allow navigating through pages of samples (50 per page). Page indicator shows "Page X of Y". Prev is disabled on first page, Next on last page. Clicking Next loads a new set of thumbnails.
result: pass
previous_rounds: ["issue — pagination buttons but 'no samples found' (fixed in 03-05)", "issue — page numbers change but thumbnails don't refresh (fix: 03-06 index field)"]

### 12. Remove Dataset from Registry
expected: A kebab menu (three dots) on a dataset card or a "Remove Dataset" button in the detail panel shows a remove option. Confirming removal deletes the dataset from the list. If it was selected, the detail panel clears.
result: pass

### 13. HuggingFace Datasets Search Modal
expected: An orange "HuggingFace" button in the Datasets panel toolbar opens a search modal. Typing a query (e.g. "coco", "imagenet") returns dataset results showing name, author, download count, and tags. Selecting a result shows available splits with sample counts and a detected format badge.
result: pass

### 14. HuggingFace Dataset Download and Auto-Registration
expected: After selecting a dataset and split in the HF modal, clicking "Download" starts a download with a progress bar. On completion, the dataset is automatically added to the registry with source="huggingface", format badge shows "huggingface", and thumbnails load from Arrow files.
result: issue
reported: "dataset is added as described, but it will show up twice in the list. clicking on a dataset in the list does not change the active dataset or update the UI. sidecar appears to disconnect during download."
severity: major
previous_rounds: ["issue — progress bar locked at 0% (fixed in 03-05)", "issue — 'sidecar inspect failed' after download (fix: 03-07 added HF format detection + parse_huggingface)", "issue — some downloads time out, others don't show images (fix: parquet support, cache warm-up)"]

### 15. HF Dataset Appears Exactly Once After Download
expected: Download a HuggingFace dataset via the search modal. After download completes and the modal closes, the dataset appears exactly once in the registry list — no duplicate entries. The dataset card shows source="huggingface" badge.
result: pass
retest_of: [gap "HuggingFace dataset appears once in list after download"]

### 16. Dataset Selection Responds Immediately
expected: Click a dataset card in the registry list. The detail panel updates immediately — the selected card highlights and dataset metadata/thumbnails begin loading with no perceptible delay. Previously this required waiting seconds for a sidecar round-trip before any UI change.
result: pass
retest_of: [gap "Clicking a dataset in the list changes the active dataset and updates the UI"]

### 17. SSE Stream Stays Connected During Long HF Download
expected: Start an HF dataset download (pick a medium-sized dataset). The progress bar continues updating throughout the download — no "connection lost" or stalled progress. The download completes normally with auto-registration.
result: pass
retest_of: [gap "Sidecar stays connected during HuggingFace dataset download"]

## Summary

total: 17
passed: 13
issues: 1
pending: 0
skipped: 3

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
  status: resolved
  reason: "Round 2: skeletons shown, images never load. Root cause: Pillow not in requirements.txt + missing sample index. Fixed by 03-06 (index field) + adding Pillow to requirements.txt"
  severity: major
  test: 7
  root_cause: "Two issues: (1) Pillow missing from requirements.txt — every get_thumbnail call failed with ImportError. (2) list_samples did not include sample index in response."
  debug_session: ".planning/debug/thumbnails-not-loading.md"

- truth: "Annotation overlays (bounding boxes, masks, keypoints) render on thumbnails"
  status: skipped
  reason: "No COCO/VOC dataset available to test — HF search does not yield downloadable annotated datasets"
  severity: major
  test: 8

- truth: "Annotation toggle buttons (Boxes, Masks, Keypoints) are visible above thumbnail grid"
  status: skipped
  reason: "Only ImageNet datasets available. No toggles expected for ImageNet (correct). Cannot test VOC/COCO toggle visibility."
  severity: major
  test: 9

- truth: "Class name chips appear above thumbnail grid for filtering by class"
  status: resolved
  reason: "Round 3: single class 'img' chip shown correctly for ImageNet dataset with one subdirectory. Chip filtering mechanism works."
  severity: major
  test: 10

- truth: "Pagination refreshes thumbnails when navigating pages"
  status: resolved
  reason: "Round 3: pass. New thumbnails load on each page after Pillow + index fixes."
  severity: major
  test: 11

- truth: "HuggingFace dataset auto-registers after download with working thumbnails"
  status: resolved
  reason: "Round 3: some downloads time out, others don't show images. Fixed by parquet support + cache warm-up."
  severity: major
  test: 14
  root_cause: "Three issues: (1) list_samples idx computation had no HuggingFace branch — else:idx=-1 overwrote correct index (fixed inline). (2) Thumbnail image column detection only checked 3 hardcoded names — many HF datasets use different column names (fixed inline with dynamic feature detection). (3) Some downloads time out (network/dataset size issue, separate from thumbnails)."
  artifacts:
    - path: "sidecar/routers/datasets.py"
      issue: "idx computation missing elif for huggingface format; image column detection too narrow"
  missing:
    - "Verify HF thumbnails work after idx + column detection fixes (requires app restart)"
  debug_session: ".planning/debug/hf-inspect-failed.md"

- truth: "HuggingFace dataset appears once in list after download"
  status: resolved
  reason: "Round 4: dataset showed up twice. Fixed by 03-08 (memoized onClose, sync setTimeout, INSERT OR REPLACE, UNIQUE INDEX). Round 5: pass."
  severity: major
  test: 14
  root_cause: "Three interacting bugs: (1) Unstable onClose prop (inline arrow in DatasetRegistryPanel.tsx:212) creates new ref every render. (2) Async setTimeout callback in HubDatasetSearchModal.tsx:435-437 splits React batching — re-render between batches fires a second timer that calls loadDatasetFolder again. (3) No UNIQUE constraint on root_path in datasets table and no dedup in insert logic."
  artifacts:
    - path: "src/components/DatasetRegistry/DatasetRegistryPanel.tsx"
      issue: "Line 212: inline onClose arrow creates unstable reference"
    - path: "src/components/DatasetRegistry/HubDatasetSearchModal.tsx"
      issue: "Lines 435-437: async setTimeout splits batching, second timer fires loadDatasetFolder again"
    - path: "src-tauri/migrations/20260219000000_datasets.sql"
      issue: "root_path has no UNIQUE constraint"
    - path: "src-tauri/src/datasets.rs"
      issue: "Lines 140-143: plain INSERT, no ON CONFLICT / UPSERT"
  missing:
    - "Memoize onClose with useCallback in DatasetRegistryPanel.tsx"
    - "Remove async from setTimeout callback in HubDatasetSearchModal.tsx (match model modal pattern)"
    - "Add UNIQUE(root_path) + INSERT OR REPLACE as defense-in-depth"
  debug_session: ".planning/debug/hf-dataset-appears-twice.md"

- truth: "Clicking a dataset in the list changes the active dataset and updates the UI"
  status: resolved
  reason: "Round 4: clicking had no effect. Fixed by 03-08 (optimistic setSelectedDatasetId before sidecar call). Round 5: pass."
  severity: major
  test: 14
  root_cause: "selectDataset changed from sync to async in useDatasetRegistry.ts:61-78. The await sidecarPost('/datasets/inspect', ...) call blocks before setSelectedDatasetId(id). The inspect call re-parses the full dataset (heavy for HF datasets). No fetch timeout. UI state update gated behind multi-second network round-trip."
  artifacts:
    - path: "src/hooks/useDatasetRegistry.ts"
      issue: "Lines 61-78: await sidecarPost blocks before setSelectedDatasetId"
    - path: "sidecar/services/dataset_inspector.py"
      issue: "Lines 436-595: parse_huggingface loads Arrow files + iterates up to 10K samples"
    - path: "src/lib/sidecar.ts"
      issue: "Lines 47-57: no AbortController timeout on fetch"
  missing:
    - "Move setSelectedDatasetId(id) BEFORE the await, or fire sidecarPost as fire-and-forget"
  debug_session: ".planning/debug/select-dataset-no-update.md"

- truth: "Sidecar stays connected during HuggingFace dataset download"
  status: resolved
  reason: "Round 4: SSE stream dropped during download. Fixed by 03-09 (heartbeat timer, sync def inspect, retryCount reset). Round 5: pass."
  severity: major
  test: 14
  root_cause: "Compound issue: (1) SSE stream starvation — only 3 events sent across entire download, load_dataset() blocks for minutes with zero events, browser/OS closes idle SSE after 45-120s. (2) Blocking sync calls in async def handlers (hub_datasets.py:278-360, datasets.py:85) freeze the entire event loop. (3) Frontend retry counter in useDownloadProgress.ts:144-188 never resets on successful events — 3 transient blips permanently kill the stream."
  artifacts:
    - path: "sidecar/routers/hub_datasets.py"
      issue: "Lines 75-171: no heartbeat events during load_dataset(); Lines 278-360: async def with blocking sync HTTP calls"
    - path: "sidecar/routers/datasets.py"
      issue: "Line 85: async def with blocking sync CPU work (inspect_dataset)"
    - path: "src/hooks/useDownloadProgress.ts"
      issue: "Lines 144-188: retryCount never reset on successful events"
    - path: "sidecar/bootstrap.py"
      issue: "Lines 247-261: single-worker uvicorn, no thread pool config"
  missing:
    - "Add periodic heartbeat SSE events (every 15-30s) during load_dataset"
    - "Change blocking endpoints from async def to def (or use asyncio.to_thread)"
    - "Reset retryCount to 0 on successful event receipt in useDownloadProgress.ts"
  debug_session: ".planning/debug/sidecar-disconnect-hf-download.md"
