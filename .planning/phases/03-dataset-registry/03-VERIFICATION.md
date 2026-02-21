---
phase: 03-dataset-registry
verified: 2026-02-20T09:00:00Z
status: gaps_found
score: 12/13 truths verified
re_verification:
  previous_status: human_needed
  previous_score: 13/13 (code); 0/5 human tests completed
  note: >
    Previous verification (2026-02-20T06:00:00Z) was human_needed — all automated checks
    passed, 5 UAT tests required human re-testing. UAT round 2 then exposed 6 new failures.
    Plans 03-06 and 03-07 were executed (commits 60813e8, a80ac5a, 04b231b, 05466d9).
    This re-verification confirms gap closure in code and identifies one remaining defect:
    list_samples overwrites the HuggingFace sample index with -1, breaking HF thumbnails.
  gaps_closed:
    - "Thumbnail grid shows sample images (index field added to list_samples response)"
    - "Annotation toggles render for all formats (has_segmentation/has_keypoints added to VOC/ImageNet)"
    - "Class chips populate once samples load correctly (cascading fix from index fix)"
    - "Pagination refreshes thumbnails across pages (cascading fix from index fix)"
    - "HuggingFace format detection added to detect_format() — returns 'huggingface'"
    - "parse_huggingface() added — extracts class names, split counts, annotation types from dataset_info.json"
    - "inspect_dataset() dispatches to parse_huggingface() for HF Arrow cache directories"
    - "get_thumbnail() serves JPEG images from Arrow files via datasets.load_from_disk"
    - "HuggingFace class filter added to list_samples()"
  gaps_remaining:
    - "HuggingFace thumbnails: list_samples overwrites HF sample index with -1 (else: idx = -1 branch), causing every HF thumbnail request to return HTTP 422 'sample_idx -1 out of range'"
  regressions: []
gaps:
  - truth: "HuggingFace dataset download completes and auto-registers with working thumbnails"
    status: partial
    reason: >
      HF format detection, parsing, and auto-registration are fixed (inspect returns valid metadata).
      However, list_samples at line 158-159 uses else: idx = -1 for the HuggingFace format branch,
      then line 171 public_sample["index"] = idx overwrites the "index" key (which was correctly
      set to i during parse_huggingface) with -1. The frontend constructs thumbnail URLs as
      /datasets/{id}/samples/-1/thumbnail. The get_thumbnail endpoint at line 210 guards
      sample_idx < 0 and immediately returns HTTP 422 before reaching the HF Arrow branch.
      All HF thumbnails fail; the grid shows skeletons only.
    artifacts:
      - path: "sidecar/routers/datasets.py"
        issue: "Lines 158-159: else: idx = -1 hits for HuggingFace format; line 171 overwrites the correct index already in the sample dict"
    missing:
      - "Add elif fmt == 'huggingface': idx = sample.get('index', -1) branch in the idx computation block (lines 147-159), before the else: idx = -1 fallback"
human_verification:
  - test: "Load a COCO or VOC dataset and verify thumbnail grid now renders images"
    expected: "4-column grid shows real dataset images with annotation overlays; no skeleton-only state after load"
    why_human: "Requires a real dataset on disk and a running sidecar to confirm the index fix resolves thumbnail URL construction at runtime"
  - test: "Pagination through a large dataset shows different thumbnails on each page"
    expected: "Clicking Next shows a new set of thumbnails; page indicator updates; thumbnails differ from previous page"
    why_human: "Pagination under real network conditions with a running sidecar"
  - test: "Annotation toggle controls (Boxes, Masks, Keypoints) appear and hide/show overlays"
    expected: "Boxes toggle always visible; Masks/Keypoints appear for COCO datasets with those annotation types; clicking a toggle hides that layer without page reload"
    why_human: "Canvas redraw behavior requires interactive observation in a running app"
  - test: "Class name chips appear above thumbnail grid and filter thumbnails"
    expected: "Chips show class names from the dataset; clicking a chip filters the grid to matching samples; Clear filter resets"
    why_human: "Chip rendering from loaded class names and filter refetch require live app"
  - test: "HuggingFace download — after index fix is applied — shows thumbnails and auto-registers"
    expected: "Dataset card appears in registry with source=huggingface; thumbnail grid loads images from Arrow files"
    why_human: "Requires live network, running sidecar with Arrow files on disk, and the index fix from this gap report applied first"
---

# Phase 03: Dataset Registry Verification Report (Re-verification 3)

**Phase Goal:** Users can load any supported dataset format and browse sample images with annotations before committing to a full evaluation run.
**Verified:** 2026-02-20T09:00:00Z
**Status:** GAPS_FOUND — one code defect blocks HuggingFace thumbnail serving; all other fixes from Plans 03-06 and 03-07 are correctly implemented
**Re-verification:** Yes — after UAT round 2 gap closure via Plans 03-06 and 03-07

---

## Context

Previous verification (2026-02-20T06:00:00Z) returned `status: human_needed` — automated checks passed but UAT round 2 had not yet been completed. UAT round 2 subsequently ran and reported 6 failures: Tests 7, 8, 9, 10 (cascading from missing sample index), 11 (same cascade), and 14 (HuggingFace Arrow format not recognized). Plans 03-06 and 03-07 were created and executed.

This re-verification confirms 03-06 and 03-07 against the actual codebase and identifies one remaining defect introduced by the interaction of the two plans.

---

## Plan 03-06 Must-Haves Verification

### Truth 1: "Thumbnail grid shows dataset sample images (not grey squares or skeletons)"

#### Artifact: `sidecar/routers/datasets.py`

**Level 1 — Exists:** YES (319 lines)

**Level 2 — Substantive:** YES. Line 171: `public_sample["index"] = idx` is present, placed after `public_sample["annotations"] = ...` (line 170) and before `result_samples.append(public_sample)` (line 172), exactly as specified by the plan.

**Level 3 — Wired:**

- `DatasetBrowser.tsx` line 88: `${SIDECAR_URL}/datasets/${datasetId}/samples/${sample.index}/thumbnail?size=${thumbnailSize}` — uses `sample.index`
- `Sample` interface at line 40: `index: number` — typed correctly
- The `index` field flows: `list_samples` → JSON response → `Sample.index` → thumbnail URL

**Status: VERIFIED** for COCO, VOC, and ImageNet formats. `idx` is correctly computed for all three (ImageNet: `all_samples.index(sample)`, VOC: `all_samples.index(sample)`, COCO: lookup by `image_id`). The `public_sample["index"] = idx` assignment at line 171 sets the correct positional integer for these formats.

**DEFECT for HuggingFace:** The `else: idx = -1` branch (lines 158-159) handles the HuggingFace format. `idx = -1` is then written to `public_sample["index"]` at line 171, overwriting the correct `"index": i` that `parse_huggingface()` embedded in each sample dict and that `public_sample` copied at line 169. HF thumbnail URLs become `.../samples/-1/thumbnail`. The `get_thumbnail` range guard at line 210 (`sample_idx < 0`) returns HTTP 422 before reaching the HF Arrow serving branch.

---

### Truth 2: "Annotation overlays render on thumbnails (bounding boxes, masks, keypoints)"

Cascading from Truth 1. Once the index fix allows thumbnails to load, `ThumbnailCanvas.tsx` renders annotations from `sample.annotations`. The `get_sample_annotations` function is not called for HF format (since `idx = -1` skips the `if idx >= 0` branch), so HF samples get `annotations: []` — correct behavior since HF datasets may not have annotation data in a format the canvas understands.

**Status: VERIFIED** for COCO/VOC/ImageNet. Canvas rendering of bboxes, masks, and keypoints unchanged from previous verification (141 lines, no modifications).

---

### Truth 3: "Annotation toggle buttons (Boxes, Masks, Keypoints) appear correctly per format"

#### Artifact: `sidecar/services/dataset_inspector.py`

**Level 1 — Exists:** YES (802 lines)

**Level 2 — Substantive:** YES.

- `parse_voc()` return dict at line 284-285: `"has_segmentation": False, "has_keypoints": False` — CONFIRMED
- `parse_imagenet()` return dict at line 424-425: `"has_segmentation": False, "has_keypoints": False` — CONFIRMED
- `parse_coco()` return dict at lines 191-192: `"has_segmentation": has_segmentation, "has_keypoints": has_keypoints` (dynamically computed) — unchanged

**Level 3 — Wired:** YES.

- `DatasetBrowser.tsx` lines 146-147: `const hasMasks = !!(metadata.has_segmentation); const hasKeypoints = !!(metadata.has_keypoints);`
- `AnnotationToggles` receives `hasMasks` and `hasKeypoints` at line 230-231
- All three parsers now return consistent metadata schema — `undefined` coercion edge cases eliminated

**Status: VERIFIED**

---

### Truth 4: "Class name chips appear above thumbnail grid for filtering"

Class chips render from `classNames` prop (from `DatasetBrowser.tsx` props, passed through from the dataset card). The chip strip at lines 236-282 renders when `classNames.length > 0`. Once the index fix allows samples to load, the `total` and `samples` state update correctly.

**Status: VERIFIED** — class chips render from metadata `class_names`, not from loaded samples. The previous diagnosis that "class chips depend on samples" was incorrect for COCO/VOC/ImageNet. Class names come from the inspector's parse result and are stored in SQLite, then passed as props. The chip strip was always correct code; it was blocked only because thumbnails weren't loading (visual confusion).

---

### Truth 5: "Pagination refreshes thumbnails when navigating pages"

`useEffect` at lines 167-195 with dependency array `[datasetId, page, selectedClasses]` is correct. Page changes trigger refetch. With `sample.index` now correct for COCO/VOC/ImageNet, each page returns different samples with different indices, producing distinct valid thumbnail URLs.

**Status: VERIFIED** for COCO/VOC/ImageNet. HF pagination affected by same index defect as Truth 1.

---

## Plan 03-07 Must-Haves Verification

### Truth 1: "HuggingFace dataset download completes and auto-registers in the dataset registry"

#### Artifact: `sidecar/services/dataset_inspector.py` — HF detection and parsing

**Level 1 — Exists:** YES (802 lines, extended from 612)

**Level 2 — Substantive:** YES. Three components confirmed:

1. `detect_format()` lines 39-52: HuggingFace detection BEFORE COCO check — `root.rglob("dataset_info.json")` with `"features"` + `"builder_name"` guard → returns `"huggingface"` — CONFIRMED

2. `parse_huggingface()` function at lines 436-593: reads `dataset_info.json`, extracts class names from ClassLabel features (nested + flat), sample counts from splits, annotation types from feature schema, attempts `datasets.load_from_disk` for real samples, falls back to placeholder list — CONFIRMED

3. `inspect_dataset()` dispatch at lines 621-622: `elif fmt == "huggingface": return parse_huggingface(root_path)` — CONFIRMED

**Level 3 — Wired:** YES.

- `detect_format` → `inspect_dataset` → `parse_huggingface` chain is complete
- `inspect_dataset_endpoint` in `datasets.py` (lines 39-68) calls `inspect_dataset()` and returns `{"dataset_id": dataset_id, **public_meta}` — internal `_hf_root` and `_hf_info_dir` fields excluded (underscore prefix filter at line 67)
- Tauri `datasets.rs` lines 130-134 extract `dataset_id` from response and persist to SQLite — unchanged from Plan 03-05

**Status: VERIFIED** — inspect no longer returns 422 for HF Arrow cache directories.

---

### Truth 2: "Sidecar inspect endpoint returns valid metadata for HuggingFace Arrow cache directories"

Confirmed via `parse_huggingface()` return dict at lines 583-593: returns `format`, `sample_count`, `class_names`, `class_counts`, `has_segmentation`, `has_keypoints`, `samples` (with `index` per sample), `_hf_root`, `_hf_info_dir`. All required public fields present.

**Status: VERIFIED**

---

### Truth 3: "HuggingFace thumbnails are served from Arrow files (not broken 422)"

#### Artifact: `sidecar/routers/datasets.py` — HF thumbnail branch

**Level 1 — Exists:** YES

**Level 2 — Substantive:** YES. Lines 224-289: `if not image_path and meta.get("format") == "huggingface"` branch — uses `datasets.load_from_disk(hf_info_dir)`, handles `DatasetDict`, searches `image`/`img`/`pixel_values` columns for PIL.Image, bytes, or dict-wrapped bytes — CONFIRMED

**Level 3 — Wired:** PARTIAL.

- The `get_thumbnail` HF branch is correctly implemented and reachable IF `sample_idx >= 0`
- BUT: the `sample_idx < 0` guard at line 210 fires FIRST because `list_samples` sends `-1` as the index for every HF sample (the `else: idx = -1` branch at line 158-159)
- The HF Arrow thumbnail serving code is dead code in its current form — it can never be reached for any HF dataset sample because all HF sample indices are reported as `-1` to the frontend

**Status: PARTIAL** — the implementation is correct but unreachable due to the index bug in `list_samples`

---

## Full Observable Truths Status (All 13 Original + New HF Truths)

| # | Truth | Status | Evidence |
|---|---|---|---|
| 1 | Sidecar detects COCO, VOC, and ImageNet formats | VERIFIED | `detect_format()` unchanged; HF detection added first without breaking existing detection |
| 2 | Sidecar returns unified metadata with sample_count, class_names, class_counts | VERIFIED | All parsers return consistent schema; VOC/ImageNet now include `has_segmentation`/`has_keypoints` |
| 3 | Sidecar serves JPEG thumbnails for COCO/VOC/ImageNet samples | VERIFIED | PIL-based thumbnail path unchanged; `sample.index` now correctly set in response |
| 4 | Annotations normalized to unified bbox_xywh format | VERIFIED | VOC bbox conversion unchanged; COCO passthrough unchanged |
| 5 | Tauri load_dataset/list_datasets/delete_dataset persist datasets | VERIFIED | All commands in `datasets.rs`; UUID fix from 03-05 intact |
| 6 | User sees Models and Datasets tabs in sidebar | VERIFIED | `App.tsx` tab bar unchanged |
| 7 | User can load a dataset via folder picker and drag-drop | VERIFIED | `DatasetRegistryPanel.tsx` and `useDatasetDrop` unchanged |
| 8 | Loaded datasets appear as cards with format badge, sample count, class count | VERIFIED | `DatasetCard.tsx` unchanged |
| 9 | User can select a dataset and see metadata + thumbnail browser | VERIFIED | `DatasetDetail.tsx` and `App.tsx` wiring unchanged |
| 10 | Thumbnail grid loads with correct sample indices and supports pagination | VERIFIED (COCO/VOC/ImageNet) | `public_sample["index"] = idx` at line 171; index fix confirmed in all three non-HF format branches |
| 11 | Canvas 2D annotation overlay renders bboxes, masks (30% opacity), keypoints | VERIFIED | `ThumbnailCanvas.tsx` unchanged (141 lines) |
| 12 | User can toggle annotation types and filter by class | VERIFIED | `AnnotationToggles.tsx` unchanged; `has_segmentation`/`has_keypoints` now consistent across all formats |
| 13 | HuggingFace detect/parse/inspect works; HF thumbnails served from Arrow | PARTIAL | detect+parse+inspect verified; thumbnail serving blocked by index=-1 in list_samples HF branch |

**Score:** 12/13 truths verified (Truth 13 is PARTIAL — inspect fixed, thumbnails broken)

---

## Required Artifacts

| Artifact | Expected | Status | Details |
|---|---|---|---|
| `sidecar/routers/datasets.py` | Sample index field; HF class filter; HF thumbnail branch | PARTIAL | Index field correct for COCO/VOC/ImageNet; HF thumbnail branch implemented but unreachable (index=-1 bug) |
| `sidecar/services/dataset_inspector.py` | HF detection, parse_huggingface, has_segmentation/has_keypoints for all parsers | VERIFIED | All three changes confirmed in file |
| `src/components/DatasetRegistry/DatasetBrowser.tsx` | Uses sample.index for thumbnail URLs; renders class chips from metadata | VERIFIED | Line 88 thumbnail URL; lines 146-147 metadata keys; chip strip at 236-282 |
| `src/components/DatasetRegistry/ThumbnailCanvas.tsx` | Canvas annotation rendering | VERIFIED | 141 lines, unchanged |

---

## Key Link Verification

| From | To | Via | Status | Details |
|---|---|---|---|---|
| `datasets.py list_samples` | `DatasetBrowser.tsx sample.index` | `public_sample["index"] = idx` at line 171 | WIRED (COCO/VOC/ImageNet) / BROKEN (HF) | HF: idx=-1 overwrites correct index from sample dict |
| `dataset_inspector.py parse_voc/parse_imagenet` | `DatasetBrowser.tsx AnnotationToggles` | `has_segmentation`/`has_keypoints` in metadata | WIRED | Both parsers return explicit False values; frontend reads via `metadata.has_segmentation` |
| `dataset_inspector.py detect_format` | `dataset_inspector.py parse_huggingface` | `elif fmt == "huggingface"` dispatch | WIRED | Line 621-622 confirmed |
| `dataset_inspector.py parse_huggingface` | `datasets.py get_thumbnail HF branch` | `_hf_info_dir` field in cache | WIRED (implementation) / UNREACHABLE (runtime) | `_hf_info_dir` correctly stored; HF thumbnail branch implemented correctly; blocked by index=-1 |
| `hub_datasets.py` download complete | `Tauri load_dataset` | Frontend calls Tauri with root_path after download | WIRED | Unchanged from Plan 03-04; HF inspect now returns valid metadata |

---

## Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
|---|---|---|---|---|
| DATA-01 | 03-01, 03-02, 03-06 | User can load COCO-format datasets | SATISFIED | `detect_format` returns "coco"; `parse_coco` builds unified metadata; index fix applies; thumbnails load |
| DATA-02 | 03-01, 03-02, 03-06 | User can load VOC-format datasets | SATISFIED | `detect_format` returns "voc"; `parse_voc` returns `has_segmentation: False`; index fix applies |
| DATA-03 | 03-01, 03-02, 03-06 | User can load ImageNet-style folder structure datasets | SATISFIED | `detect_format` returns "imagenet"; `parse_imagenet` returns `has_segmentation: False`; index fix applies |
| DATA-04 | 03-04, 03-05, 03-07 | User can load datasets from HuggingFace Datasets library | PARTIAL | HF format detection, parsing, and auto-registration verified; thumbnail serving blocked by index=-1 defect in list_samples |
| DATA-05 | 03-03, 03-05, 03-06 | User can browse dataset samples with thumbnails before evaluation | SATISFIED (COCO/VOC/ImageNet) / PARTIAL (HF) | Index fix restores thumbnail browsing for the three primary formats; HF browsing blocked |

**Summary:** DATA-01, DATA-02, DATA-03, DATA-05 are satisfied for all three primary formats. DATA-04 and the HuggingFace portion of DATA-05 are blocked by a single defect in `list_samples`.

No orphaned requirements. All 5 DATA requirements are mapped to Phase 3 in REQUIREMENTS.md.

---

## Anti-Patterns Scan

| File | Line | Pattern | Severity | Assessment |
|---|---|---|---|---|
| `sidecar/services/dataset_inspector.py` | 502 | "# Build class counts (equal distribution placeholder since we can't scan Arrow without loading)" | INFO | Code comment explaining intentional design — class counts initialized to 0 for HF because Arrow scanning without full dataset load is impractical; not a stub |
| `sidecar/services/dataset_inspector.py` | 557 | "# Fallback: create placeholder samples from split counts" | INFO | Named fallback path for graceful degradation when `datasets` library fails to load Arrow files; the fallback produces valid (but index-only) sample records |
| `sidecar/routers/datasets.py` | 158-159 | `else: idx = -1` with no HF branch | BLOCKER | Not a TODO comment but a structural gap: HF format falls into the else branch, setting idx=-1, which then overwrites the correct sample index. Blocks all HF thumbnail serving. |

**No TODO/FIXME/HACK/PLACEHOLDER string anti-patterns in frontend files.** DatasetBrowser.tsx, ThumbnailCanvas.tsx, and DatasetDetail.tsx are all substantive implementations.

---

## Human Verification Required

### 1. Thumbnail grid renders real images — COCO/VOC/ImageNet (re-test of UAT Test 7)

**Test:** Load a COCO, VOC, or ImageNet format dataset folder. Select the loaded dataset. Observe the thumbnail grid in the detail panel.
**Expected:** A 4-column grid of real dataset images with annotation overlays appears. No "no samples found" message. Skeleton loading briefly visible then replaced by images.
**Why human:** Requires a real dataset on disk and a running sidecar to confirm the `public_sample["index"] = idx` fix produces valid thumbnail URLs at runtime.

### 2. Pagination shows different thumbnails on each page (re-test of UAT Test 11)

**Test:** With a dataset of more than 50 samples loaded, click "Next" on the thumbnail pagination controls.
**Expected:** Grid refreshes with a new set of up to 50 thumbnail images. Page indicator reads "Page 2 of N". "Prev" becomes enabled.
**Why human:** Offset math and index correctness require live sidecar to confirm distinct images appear per page.

### 3. Annotation toggle controls and class chip filtering (re-test of UAT Tests 9 and 10)

**Test:** With thumbnails loaded from a COCO dataset with segmentation annotations, click "Boxes" toggle to hide bounding boxes, then click a class name chip.
**Expected:** Bounding boxes disappear from all thumbnails without page reload. Clicked class chip turns colored; grid updates to show only samples with that class.
**Why human:** Canvas redraw in response to React state changes and sidecarGet refetch require interactive verification.

### 4. HuggingFace thumbnail browsing (re-test of UAT Test 14 — requires index fix first)

**Test:** After the `list_samples` HuggingFace index fix is applied, download a HuggingFace dataset (e.g. cppe-5), wait for auto-registration, select it, and observe the thumbnail grid.
**Expected:** Thumbnail grid shows images extracted from Arrow files; progress bar reached 100%; dataset card shows source=huggingface.
**Why human:** Requires live network access and a running sidecar with Arrow files on disk. This test CANNOT be run until the `else: idx = -1` defect in `list_samples` is fixed.

---

## Gap Summary

One defect remains after Plans 03-06 and 03-07:

**Root cause:** In `sidecar/routers/datasets.py` `list_samples()`, the `idx` computation block (lines 147-159) handles COCO, VOC, and ImageNet formats explicitly, then uses `else: idx = -1` as a fallback. The HuggingFace format was not added to this block. HF samples already have their correct positional `"index": i` embedded by `parse_huggingface()` and copied into `public_sample` at line 169 — but line 171 `public_sample["index"] = idx` then unconditionally overwrites it with `-1`.

**Effect:** Every HF thumbnail request constructs URL `/datasets/{id}/samples/-1/thumbnail`. The `get_thumbnail` endpoint guards `sample_idx < 0` at line 210 and returns HTTP 422 before reaching the HF Arrow serving branch. The HF thumbnail code in `get_thumbnail` (lines 224-289) is correct but never reached.

**Fix required:** One line addition in `list_samples` — add `elif fmt == "huggingface": idx = sample.get("index", -1)` after the COCO branch (after line 157) and before the `else: idx = -1` fallback (line 158). This uses the positional index already stored in each HF sample dict by `parse_huggingface()`.

**Scope:** Only `sidecar/routers/datasets.py` requires a change. No frontend changes needed.

---

## Commits Verified

| Commit | Description | Verification |
|---|---|---|
| `60813e8` | fix(03-06): add index field to list_samples response | `public_sample["index"] = idx` at line 171 — CONFIRMED |
| `a80ac5a` | fix(03-06): add has_segmentation/has_keypoints to VOC and ImageNet parsers | Lines 284-285 (VOC) and 424-425 (ImageNet) — CONFIRMED |
| `04b231b` | feat(03-07): add HuggingFace format detection and parse_huggingface to dataset_inspector | HF detection at lines 39-52; `parse_huggingface` at lines 436-593; dispatch at lines 621-622 — CONFIRMED |
| `05466d9` | feat(03-07): add HuggingFace-aware thumbnail serving and class filter to datasets router | HF class filter at lines 134-136; HF thumbnail branch at lines 224-289 — CONFIRMED; defect in idx branch also introduced here (else: idx=-1 not extended) |

---

## Summary

Phase 03 gap closure Plans 03-06 and 03-07 are correctly implemented for COCO, VOC, and ImageNet datasets. The three primary format requirements (DATA-01, DATA-02, DATA-03) and the browse requirement (DATA-05) are fully satisfied. The HuggingFace support (DATA-04) is 80% complete: format detection, parsing, auto-registration, class filtering, and Arrow thumbnail serving are all correctly implemented. One integration defect remains: `list_samples` does not have a HuggingFace branch in its `idx` computation, causing `public_sample["index"] = -1` for all HF samples and making the HF Arrow thumbnail serving code unreachable.

The fix is a single `elif` clause addition. Once applied, all 13 truths will be verified in code, and the phase goal will be fully supported for all four dataset formats.

---

_Verified: 2026-02-20T09:00:00Z_
_Verifier: Claude (gsd-verifier)_
_Re-verification after: UAT round 2 gap closure via Plans 03-06 and 03-07 (commits 60813e8, a80ac5a, 04b231b, 05466d9)_
