---
status: diagnosed
trigger: "HuggingFace dataset download completes but sidecar inspect failed error appears and dataset is not added to registry"
created: 2026-02-20T00:00:00Z
updated: 2026-02-20T12:00:00Z
symptoms_prefilled: true
goal: find_root_cause_only
---

## Current Focus

hypothesis: CONFIRMED - format incompatibility between HF Arrow/Parquet cache and the local COCO/VOC/ImageNet inspector
test: ran detect_format() against actual HF cache dir; ran inspect_dataset() directly
expecting: ValueError - confirmed
next_action: write diagnosis report

## Symptoms

expected: After HF download completes, dataset is auto-inspected and added to registry
actual: "sidecar inspect failed" error in sidebar, dataset not added to registry
errors: "sidecar inspect failed" (from UAT Test 14)
reproduction: Download a HuggingFace dataset via Hub search modal; watch for error after download completes
started: UAT Test 14 - this is a known gap from the 03-05 fix (EventSource error handler was fixed, but post-download inspect still fails)

## Eliminated

- hypothesis: path is not a directory (path doesn't exist)
  evidence: confirmed os.path.isdir() returns True for the resolved root_path
  timestamp: 2026-02-20

- hypothesis: Windows path format issue (forward vs back slashes)
  evidence: pathlib resolves both; the path is valid and exists as a directory
  timestamp: 2026-02-20

- hypothesis: _resolve_dataset_root returns the wrong path
  evidence: the logic correctly returns C:\Users\erick\.cache\huggingface\datasets\rishitdagli___cppe-5 (the "dataset name level" directory)
  timestamp: 2026-02-20

## Evidence

- timestamp: 2026-02-20
  checked: actual HF cache directory at ~/.cache/huggingface/datasets/rishitdagli___cppe-5
  found: directory structure is: default/0.0.0/<hash>/{cppe-5-train.arrow, cppe-5-test.arrow, dataset_info.json}
  implication: no image files, no COCO JSON, no VOC XML anywhere in the tree

- timestamp: 2026-02-20
  checked: dataset_info.json contents
  found: HF-format metadata (builder_name=parquet, features, splits) — does NOT have top-level "annotations", "images", "categories" keys
  implication: COCO detection (which looks for those three keys) will not match this file

- timestamp: 2026-02-20
  checked: detect_format() called on the resolved root_path
  found: returns "unknown"
  implication: inspect_dataset() raises ValueError("Could not detect a supported dataset format...")

- timestamp: 2026-02-20
  checked: inspect_dataset() called on the resolved root_path
  found: raises ValueError — confirmed live
  implication: sidecar /datasets/inspect returns HTTP 422 with {"error": "...unsupported format..."}

- timestamp: 2026-02-20
  checked: datasets.rs load_dataset()
  found: line 92-98 checks sidecar_resp.status().is_success(); on non-2xx returns Err("Sidecar inspect failed ({status}): {body}")
  implication: Tauri command propagates the error string back to the frontend

- timestamp: 2026-02-20
  checked: DatasetRegistryPanel.tsx handleHubDownloadComplete()
  found: catches the thrown error and sets it into loadError state (line 77), displayed in the inline error block
  implication: the user sees the error text from the Rust layer, which begins "Sidecar inspect failed (422 Unprocessable Entity): ..."

## Resolution

root_cause: |
  ROOT CAUSE: The `inspect_dataset` function in `sidecar/services/dataset_inspector.py` only
  supports COCO (JSON annotations), VOC (XML annotations), and ImageNet (class-per-folder)
  directory layouts. HuggingFace datasets downloaded via `datasets.load_dataset()` are stored
  in a binary Arrow/Parquet cache (e.g., ~/.cache/huggingface/datasets/<repo>/default/<version>/<hash>/*.arrow)
  with no image files on disk. The `detect_format()` function finds no COCO JSON
  (dataset_info.json doesn't have "annotations"/"images"/"categories" keys), no VOC XML,
  and no image-containing subdirectories, so it returns "unknown" and the inspector raises a
  ValueError. This 422 response causes the Tauri `load_dataset` command to return an error,
  which the DatasetRegistryPanel surfaces as the "sidecar inspect failed" error message.

  The fundamental mismatch is:
  - The inspector assumes dataset files are traditional image + annotation files on disk.
  - HuggingFace Arrow-cached datasets store images as binary blobs inside .arrow files,
    not as individual image files on the filesystem.
  - There is no code path that handles the "huggingface" format returned by _detect_format()
    in hub_datasets.py; that format detection only exists in the download side, not in
    the inspect/registration side.

fix: N/A (diagnose only)
verification: N/A

files_changed: []

---

## Full Diagnosis

### Call Chain (top to bottom)

```
1. HubDatasetSearchModal.tsx (line 427-447)
   └─ useEffect on downloadProgress.status === 'complete'
   └─ calls onDownloadComplete(downloadProgress.downloadedPath, activeRepoId)
      where downloadedPath = root_path from SSE "complete" event

2. DatasetRegistryPanel.tsx (line 72-81)
   └─ handleHubDownloadComplete(rootPath, repoId)
   └─ calls onLoadDatasetFolder(rootPath, repoId)

3. useDatasetRegistry.ts (line 47-52)
   └─ loadDatasetFolder(rootPath, hubRepoId)
   └─ calls loadDataset(rootPath, hubRepoId) from lib/datasets.ts

4. lib/datasets.ts (line 18-19)
   └─ invoke<Dataset>('load_dataset', { rootPath, hubRepoId })
   └─ calls Tauri command

5. src-tauri/src/datasets.rs (line 85-98)
   └─ load_dataset() POSTs to http://127.0.0.1:8765/datasets/inspect
   └─ with body: {"root_path": "<path from step 1>"}
   └─ if status != 2xx: return Err("Sidecar inspect failed (422): {body}")

6. sidecar/routers/datasets.py (line 39-55)
   └─ POST /datasets/inspect calls inspect_dataset(root_path)

7. sidecar/services/dataset_inspector.py (line 414-445)
   └─ detect_format() returns "unknown" for HF Arrow cache
   └─ raises ValueError("Could not detect a supported dataset format in '...'")
   └─ router catches it, returns HTTP 422 {"error": "..."}
```

### What root_path Is Passed

`_resolve_dataset_root()` in hub_datasets.py (lines 174-207) resolves:
- `cache_file = <hf_cache>/datasets/rishitdagli___cppe-5/default/0.0.0/<hash>/cppe-5-train.arrow`
- Finds "datasets" component at index i, returns `Path(*parts[:i+2])`
- Result: `C:\Users\erick\.cache\huggingface\datasets\rishitdagli___cppe-5`

This is a valid, existing directory. The path resolution itself is correct.

### Why detect_format() Returns "unknown"

The directory `rishitdagli___cppe-5/` contains:
```
default/
  0.0.0/
    <hash>/
      cppe-5-train.arrow   (binary Arrow file, images embedded as bytes)
      cppe-5-test.arrow    (binary Arrow file)
      dataset_info.json    (HF-specific metadata, NOT COCO format)
```

COCO detection: `dataset_info.json` has keys `description, citation, features, splits, ...`
but does NOT have `"annotations"`, `"images"`, `"categories"` — so COCO detection fails.

VOC detection: No `*.xml` files anywhere — VOC detection fails.

ImageNet detection: The only immediate subdir is `default/` which contains no image files
(images are embedded in Arrow binary blobs, not on disk as .jpg/.png) — ImageNet detection fails.

Result: `"unknown"` → `ValueError` → HTTP 422 → Tauri error → "sidecar inspect failed"

### The Format Gap

`hub_datasets.py::_detect_format()` (line 42-67) correctly identifies HuggingFace format
from HF features metadata and returns `"huggingface"`. This value is transmitted in the
SSE complete event as `detected_format`.

However, `dataset_inspector.py::detect_format()` (line 21-76) has no "huggingface" case —
it only handles COCO, VOC, and ImageNet. When `inspect_dataset()` is called post-download,
there is no "huggingface" handler:
```python
# dataset_inspector.py line 428-438
if fmt == "coco":    return parse_coco(root_path)
elif fmt == "voc":   return parse_voc(root_path)
elif fmt == "imagenet": return parse_imagenet(root_path)
else:
    raise ValueError("Could not detect a supported dataset format...")
```

The "huggingface" format concept exists only in the Hub download side, not in the
inspection/registration side. There is no bridge between them.

### What Needs to Change

1. **sidecar/services/dataset_inspector.py** — needs a `parse_huggingface()` function that:
   - Reads `dataset_info.json` from the HF cache to get features, splits, sample counts
   - Returns unified metadata with format="huggingface", sample_count, class_names from features
   - Does NOT require image files to exist on disk (images are in Arrow blobs)

2. **sidecar/services/dataset_inspector.py::detect_format()** — needs to detect HF cache
   layout before the existing checks. Detection signal: presence of `dataset_info.json` with
   `"features"` and `"builder_name"` keys (builder_name is always present in HF cache).

3. **sidecar/routers/hub_datasets.py::_run_dataset_download()** — already sets
   `detected_format` in the complete event. The sidecar could optionally bypass the generic
   inspect call entirely by having its own registration path for HF datasets, but modifying
   the inspector is the simpler fix.

4. **sidecar/routers/datasets.py::inspect_dataset_endpoint()** — no change needed IF the
   inspector handles "huggingface" format natively.

### Artifacts

| File | Location | Issue |
|------|----------|-------|
| `sidecar/services/dataset_inspector.py` | line 21-76 (`detect_format`) | No HF cache detection |
| `sidecar/services/dataset_inspector.py` | line 414-445 (`inspect_dataset`) | No "huggingface" parse branch |
| `sidecar/routers/hub_datasets.py` | line 174-207 (`_resolve_dataset_root`) | Returns correct path, no issue |
| `sidecar/routers/datasets.py` | line 39-55 (`inspect_dataset_endpoint`) | Returns 422 correctly, no change needed |
| `src-tauri/src/datasets.rs` | line 92-98 (`load_dataset`) | Error propagation correct, no change needed |
| `src/components/DatasetRegistry/DatasetRegistryPanel.tsx` | line 72-81 | Error display correct, no change needed |
