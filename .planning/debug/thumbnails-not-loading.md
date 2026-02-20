---
status: diagnosed
trigger: "Investigate why dataset thumbnail images never load (show skeletons forever) in VisionForge Phase 3"
created: 2026-02-20T00:00:00Z
updated: 2026-02-20T00:00:00Z
---

## Current Focus

hypothesis: confirmed — five distinct bugs across API shape mismatch, cache lifecycle, toggle logic, and pagination
test: static code analysis of all relevant files
next_action: N/A — diagnosis complete, fixes needed

## Symptoms

expected: Thumbnails load, annotation overlays render, Masks/Keypoints toggles appear, class chips show class names, pagination refreshes images
actual:
  - Skeletons show forever (images never render)
  - No annotation overlays visible
  - Only "Boxes" chip visible in toggles, no Masks or Keypoints
  - Class chips strip is absent or shows nothing
  - Pagination changes page number but thumbnails don't refresh

## Evidence

- timestamp: 2026-02-20
  checked: DatasetBrowser.tsx line 88
  found: |
    imgUrl = `${SIDECAR_URL}/datasets/${datasetId}/samples/${sample.index}/thumbnail?size=${thumbnailSize}`
    The component reads `sample.index` to build the thumbnail URL.
  implication: |
    If `sample.index` is undefined, the URL becomes
    `.../samples/undefined/thumbnail` which the sidecar rejects (no integer path param).
    The image tag's onError handler hides it, leaving the background bg-gray-800 visible
    — which looks identical to a skeleton (bg-gray-800 animate-pulse).
    Actually the skeleton IS shown during loadingSamples=true. Once loading finishes,
    ThumbnailCell renders with the broken URL, which silently fails via onError.
    The bg-gray-800 parent div is always visible, making it look like skeletons never cleared.

- timestamp: 2026-02-20
  checked: sidecar/routers/datasets.py list_samples() lines 164-167
  found: |
    public_sample = {k: v for k, v in sample.items() if k != "objects"}
    The `sample` dict coming from parse_coco, parse_voc, or parse_imagenet has these keys:
      COCO:     image_id, image_path, width, height, file_name
      VOC:      image_path, width, height, xml_path, file_name, objects (stripped)
      ImageNet: image_path, class_name, file_name
    None of these parsers ever add an "index" key to the sample dict.
  implication: |
    `sample.index` is ALWAYS undefined in the frontend.
    The thumbnail endpoint URL is always malformed: `.../samples/undefined/thumbnail`.

- timestamp: 2026-02-20
  checked: sidecar/routers/datasets.py GET /{dataset_id}/samples/{sample_idx}/thumbnail (line 216)
  found: |
    `sample = samples[sample_idx]`
    The thumbnail endpoint uses sample_idx as a positional index into the original
    `meta["samples"]` list. This is an INTEGER position, not the COCO image_id.
  implication: |
    The frontend needs to pass the sample's POSITION in the original list, not
    an ID field. The API uses positional indexing. The sidecar returns idx (the
    position found by all_samples.index(sample)) for annotation lookup — this
    same positional integer is what /thumbnail expects. The frontend must receive
    this index value. Right now the sidecar never sends it.

- timestamp: 2026-02-20
  checked: DatasetBrowser.tsx Sample interface (lines 39-45)
  found: |
    interface Sample {
      index: number;       <-- expected by frontend
      file_name: string;
      width: number;
      height: number;
      annotations: SampleAnnotation[];
    }
    The frontend expects `index` as a field in the sample response.
  implication: |
    The sidecar list_samples endpoint does NOT include `index` in public_sample.
    The idx computed at lines 143-155 for annotation lookup is never written
    into result_samples. It is used only for get_sample_annotations() call.
    Fix: Add `public_sample["index"] = idx` before appending.

- timestamp: 2026-02-20
  checked: sidecar/routers/datasets.py _datasets_cache (lines 20-21, 63-64)
  found: |
    _datasets_cache: dict[str, dict] = {}
    Populated only by POST /datasets/inspect.
    The sidecar is a separate process from Tauri. The cache is in-memory only.
    There is no persistence across sidecar restarts.
  implication: |
    When VisionForge restarts (or the sidecar restarts independently), the cache is
    empty. The frontend calls GET /datasets/{id}/samples using the SQLite-persisted
    dataset_id (which is the UUID from the previous sidecar session). The sidecar
    cache does not contain that UUID → returns HTTP 422 "Dataset not found in cache.
    Call POST /datasets/inspect first."
    This means: for datasets that were loaded in a PREVIOUS session, the samples
    endpoint fails on every request → setSamples([]) → empty state (not skeleton,
    since loadingSamples becomes false). The skeleton behavior described in Tests 7/8
    suggests this is a FRESH load within the same session, where the cache IS warm.
    However for sessions where the app restarted, the 422 would also silently fall
    through (console.warn only) → shows "No samples found" instead of skeletons.
    This is a separate but related reliability issue.

- timestamp: 2026-02-20
  checked: DatasetBrowser.tsx lines 146-147 (AnnotationToggles hasMasks/hasKeypoints)
  found: |
    const hasMasks = !!(metadata.has_segmentation);
    const hasKeypoints = !!(metadata.has_keypoints);
    `metadata` is the `dataset.metadata` prop, which comes from DatasetDetail.tsx
    line 289: `metadata={dataset.metadata}`.
    `dataset.metadata` in datasets.rs (line 170) is set to the FULL sidecar response:
    `"metadata": metadata` where `metadata` is the parsed sidecar JSON.
    The sidecar response for COCO includes `has_segmentation` and `has_keypoints`
    at the top level (dataset_inspector.py lines 173-174).
    For VOC: parse_voc() does NOT return has_segmentation or has_keypoints.
    For ImageNet: parse_imagenet() does NOT return has_segmentation or has_keypoints.
  implication: |
    For COCO datasets: hasMasks and hasKeypoints are correctly derived IF the
    dataset has those annotation types.
    For VOC and ImageNet datasets: has_segmentation and has_keypoints are
    undefined in metadata → !! undefined = false → Masks and Keypoints toggles
    are always hidden. This is partially correct (VOC has no masks, ImageNet has
    no annotations) but the design depends on COCO being the test case.
    TEST 9 ("Annotation toggle buttons not visible") — even "Boxes" should always
    appear since AnnotationToggles renders it unconditionally (line 26-38).
    So if Boxes IS visible (Test 10 says it is), Masks and Keypoints are absent
    because hasMasks=false and hasKeypoints=false for whatever dataset was tested.
    This is EXPECTED BEHAVIOR for non-COCO datasets, but may be a bug if the
    tested dataset is COCO with segmentation.

- timestamp: 2026-02-20
  checked: DatasetBrowser.tsx lines 236-282 (class chip strip)
  found: |
    {classNames.length > 0 && (
      <div className="flex flex-wrap gap-1.5">
        {visibleClasses.map((cls) => { ... return <button>{cls}</button> })}
    )}
    `classNames` comes from the `classNames` prop passed by DatasetDetail.tsx:
    `classNames={dataset.class_names}` (DatasetDetail line 288).
    `dataset.class_names` in list_datasets (datasets.rs line 285):
    `class_names: serde_json::from_str(&row.class_names).unwrap_or([])`
    `class_names` was stored as JSON string: `class_names_str = class_names_json.to_string()`
    where `class_names_json = metadata.get("class_names")` from the sidecar response.
  implication: |
    If `dataset.class_names` is a non-empty array, the chip strip renders correctly.
    Test 10 says "Only a Boxes chip shows" — this refers to the ANNOTATION TOGGLE
    "Boxes" button, not the class chips. The AnnotationToggles component is in the
    same row as the "Samples" label (lines 218-233). The class chip strip (lines
    235-282) is a separate section below it. So the symptom means:
    (a) The annotation toggles only show "Boxes" (no Masks, no Keypoints) — because
        hasMasks and hasKeypoints are false for the tested dataset.
    (b) No class chip strip at all — which would mean classNames.length === 0.
    If class names ARE empty: check whether class_names is actually stored/retrieved
    correctly. For ImageNet, class_names = folder names (e.g. ["cat", "dog"]).
    For COCO, class_names = category names. Both should be non-empty.
    HOWEVER: the sidecar stores class_names_json = metadata.get("class_names") as
    a JSON array. When stored: `["cat", "dog"]`. When retrieved: parsed back. This
    should work. BUT: if the dataset was loaded in a previous sidecar session and
    the metadata stored in SQLite is the full sidecar response (which includes
    dataset_id, class_names, etc.), then dataset.metadata.class_names would exist
    but dataset.class_names (the dedicated column) should also be populated from
    class_names_json. Worth verifying at runtime.

- timestamp: 2026-02-20
  checked: DatasetBrowser.tsx pagination useEffect dependencies (lines 167-195)
  found: |
    useEffect(() => {
      ...
      sidecarGet<SamplesResponse>(path)...
    }, [datasetId, page, selectedClasses]);
    The effect re-runs when `page` changes. `page` is updated by the Prev/Next
    button handlers (lines 316-333). So pagination SHOULD trigger a re-fetch.
  implication: |
    If pagination does not work, the most likely explanation is NOT a missing
    dependency. Instead:
    (a) The re-fetch happens but the sidecar returns 422 (cache miss after
        restart) → setSamples([]) → shows "No samples found" not new thumbnails.
    (b) The re-fetch happens but sample.index is undefined → broken URLs →
        images don't render → looks like "thumbnails didn't refresh" even though
        the data changed.
    The root cause of the apparent pagination failure is the same as Tests 7/8:
    the images never actually render due to the missing `index` field.
    Note: There is a SECOND useEffect (lines 159-164) that resets page to 0
    when datasetId changes. This is correct. Pagination logic itself is sound.

- timestamp: 2026-02-20
  checked: AnnotationToggles.tsx (full file)
  found: |
    Boxes button rendered unconditionally (always visible).
    Masks button: {hasMasks && <button>Masks</button>}
    Keypoints button: {hasKeypoints && <button>Keypoints</button>}
    These are conditional on hasMasks and hasKeypoints props.
  implication: |
    "Only Boxes chip shows" = hasMasks and hasKeypoints are both false.
    This is caused by metadata.has_segmentation and metadata.has_keypoints
    being absent (undefined) for VOC/ImageNet, or false for COCO datasets
    without those annotation types.

- timestamp: 2026-02-20
  checked: DatasetBrowser.tsx ThumbnailCell component (lines 74-113)
  found: |
    The <img> onError handler (lines 97-99):
    onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
    When the thumbnail URL fails, the image is hidden but the gray bg-gray-800
    container remains. The ThumbnailCanvas (for annotations) is overlaid as
    position:absolute. So a failed image load = gray square + possible canvas overlay.
  implication: |
    The gray squares that "look like skeletons" after loading completes are
    actually ThumbnailCells with failed image loads. The SkeletonCell (lines 56-60)
    is identical visually (bg-gray-800 rounded-lg) but also has animate-pulse.
    Once loadingSamples becomes false, SkeletonCells are replaced by ThumbnailCells —
    but since images fail, users see the same gray squares without pulse animation.
    The subtle lack of pulse may be hard to notice, making it look like "skeletons forever."

## Eliminated

- hypothesis: Tauri asset protocol needed (convertFileSrc)
  evidence: |
    The thumbnail images are served by the Python sidecar over HTTP on port 8765.
    The frontend requests: http://127.0.0.1:8765/datasets/{id}/samples/{idx}/thumbnail
    This is a plain HTTP URL, not a filesystem path. The sidecar opens the local
    file with PIL.Image.open() and returns JPEG bytes via HTTP response.
    Tauri's convertFileSrc is only needed when loading file:// URIs directly in
    <img> tags. Since the sidecar proxies the image over HTTP, convertFileSrc is
    NOT needed and NOT missing.
  timestamp: 2026-02-20

- hypothesis: CORS blocking sidecar image responses
  evidence: |
    sidecar/main.py lines 24-33: CORS middleware allows tauri://localhost and
    https://tauri.localhost. The thumbnail endpoint returns a binary Response
    (not JSON), which is still covered by CORS. This is not the blocking issue.
  timestamp: 2026-02-20

- hypothesis: Tauri commands (datasets.rs) needed for serving images
  evidence: |
    There are no Tauri commands for image serving. All thumbnail serving is done
    by the sidecar HTTP endpoint GET /{dataset_id}/samples/{sample_idx}/thumbnail.
    This is the correct architecture.
  timestamp: 2026-02-20

- hypothesis: The sidecar cache miss (fresh session) causes skeleton forever
  evidence: |
    A cache miss causes HTTP 422, which is thrown by sidecarGet, caught by the
    .catch() handler, and resolves to setSamples([]) + setLoadingSamples(false).
    This shows "No samples found" text, NOT skeletons. Skeletons are shown only
    while loadingSamples=true. So cache miss alone cannot cause "skeleton forever".
    The skeleton-forever symptom requires: samples ARE fetched successfully
    (loadingSamples → false, samples array is non-empty) BUT images fail to render.
    This confirms the root cause is the missing `index` field in the sample response.
  timestamp: 2026-02-20

## Resolution

root_cause: |

  BUG 1 — PRIMARY: Missing `index` field in samples API response (Tests 7, 8, 11)
  ─────────────────────────────────────────────────────────────────────────────────
  File: sidecar/routers/datasets.py, lines 164-167

  The `list_samples` endpoint builds `public_sample` by copying sample dict keys.
  None of the format parsers (parse_coco, parse_voc, parse_imagenet) ever add an
  "index" key to their sample dicts. The `idx` variable (the positional index in
  the original samples list) is computed for annotation lookup but never included
  in the response.

  The frontend Sample interface (DatasetBrowser.tsx line 40) expects `index: number`.
  The thumbnail URL is built as:
    `${SIDECAR_URL}/datasets/${datasetId}/samples/${sample.index}/thumbnail`
  When `sample.index` is undefined, this becomes:
    `http://127.0.0.1:8765/datasets/{uuid}/samples/undefined/thumbnail`
  FastAPI parses "undefined" as the integer sample_idx path param → fails with
  HTTP 422 "value is not a valid integer" → <img> onError fires → image hidden →
  gray bg-gray-800 square remains, indistinguishable from skeleton cells.

  Effect on Test 11 (pagination): Page changes DO trigger a re-fetch (dependency
  array is correct). New samples ARE fetched. But their images also have undefined
  index → same broken URLs → still looks like nothing refreshed.

  Fix needed: In list_samples(), add `public_sample["index"] = idx` before
  appending to result_samples (after line 166, before line 167).

  BUG 2 — SECONDARY: Sidecar cache is ephemeral; SQLite IDs survive restarts (Tests 7, 8)
  ─────────────────────────────────────────────────────────────────────────────────────────
  File: sidecar/routers/datasets.py, line 20

  `_datasets_cache: dict[str, dict] = {}` is module-level, in-memory only.
  When VisionForge relaunches, the sidecar restarts and the cache is empty.
  SQLite retains dataset records with their UUID IDs. On next launch, `list_datasets`
  returns datasets from SQLite, the frontend renders them. When a user clicks a
  dataset, DatasetBrowser calls GET /datasets/{id}/samples. The sidecar cache is
  empty → 422 response → setSamples([]) → "No samples found" (not skeleton, but
  broken UX). For datasets loaded in the SAME session, the cache IS populated
  (POST /datasets/inspect was called during load_dataset) so the cache lookup succeeds.
  This explains why UAT with fresh loads within one session would show skeletons
  (Bug 1) but a restart scenario shows "No samples found".

  Fix direction: On dataset selection, call POST /datasets/inspect to re-warm the
  cache if the samples fetch returns 422, OR make the sidecar persist cache to disk
  (sqlite or file), OR have load_dataset call inspect again on startup for
  cached dataset IDs.

  BUG 3 — Tests 9/10: Masks and Keypoints toggles absent for non-COCO datasets
  ─────────────────────────────────────────────────────────────────────────────
  File: DatasetBrowser.tsx lines 146-147
  File: sidecar/services/dataset_inspector.py parse_voc() and parse_imagenet()

  `hasMasks = !!(metadata.has_segmentation)` and `hasKeypoints = !!(metadata.has_keypoints)`
  where `metadata` = `dataset.metadata` (the full sidecar inspect response).

  For COCO: `has_segmentation` and `has_keypoints` are set (lines 173-174 of dataset_inspector.py).
  For VOC: parse_voc() return dict does NOT include `has_segmentation` or `has_keypoints`.
           Result: both are undefined → false → Masks and Keypoints buttons hidden.
  For ImageNet: parse_imagenet() return dict also lacks these keys. Same result.

  For the UAT test dataset (likely COCO), the metadata DOES contain has_segmentation.
  If the dataset has no segmentation annotations, has_segmentation=False → correct.
  If the dataset has segmentation, has_segmentation=True → Masks button shown.
  If the Masks button was expected but not shown, the dataset may have been VOC/ImageNet
  OR the metadata.has_segmentation path is wrong.

  IMPORTANT PATH NOTE: `dataset.metadata` in the frontend comes from datasets.rs
  line 170: `"metadata": metadata` where `metadata` is the full sidecar response.
  The sidecar response includes `has_segmentation` at the TOP LEVEL of the response
  (not nested). So `dataset.metadata.has_segmentation` correctly accesses it for COCO.
  For VOC and ImageNet the key is simply absent → false.

  This behavior (Boxes always shown, Masks/Keypoints conditionally shown) is by design
  for COCO. The bug is that VOC and ImageNet should not be affected differently if the
  test was on a COCO dataset. If Test 9 was on a COCO dataset with segmentation data
  and toggles were still absent, that would indicate a different path issue. Most likely
  the UAT dataset was VOC or ImageNet, making this expected behavior.

  Fix needed (only if this is a real bug): Add has_segmentation and has_keypoints to
  parse_voc() return (always False for VOC, since VOC lacks polygon/mask annotations).

  BUG 4 — Test 10: Class chips absent or "only Boxes chip shows"
  ──────────────────────────────────────────────────────────────
  Clarification: The description "Only a Boxes chip shows for every dataset, no class
  name chips" most likely refers to the AnnotationToggles component showing only the
  "Boxes" button (Tests 9 and 10 are the same symptom from different angles: no Masks
  toggle, no Keypoints toggle). The class chip strip is a SEPARATE section below the
  toggles and would be controlled by `classNames.length > 0`.

  IF the class chip strip is also absent: `dataset.class_names` is empty.
  Possible cause: class_names stored as `["cat","dog"]` JSON string in SQLite;
  parsed back via `serde_json::from_str` in dataset_row_to_json → should work.
  HOWEVER: `class_names_json = metadata.get("class_names")` in load_dataset
  (datasets.rs line 119-123). If the sidecar response has class_names as a JSON
  array value, this is serialized to string correctly. This path appears correct.
  Most likely Test 10 refers solely to the annotation toggle section (Boxes button),
  not a missing class chip strip.

  BUG 5 — Test 11: Pagination appears not to refresh thumbnails
  ─────────────────────────────────────────────────────────────
  This is a DERIVED symptom of Bug 1, not an independent bug.
  The pagination useEffect dependency [datasetId, page, selectedClasses] is correct.
  Page changes DO trigger re-fetches. New samples are fetched and state is updated.
  But since every sample has `index: undefined`, every thumbnail URL is broken,
  so changing pages doesn't visibly change the displayed images — they all look
  like the same gray squares.

  No pagination logic change is needed. Fixing Bug 1 will also fix Test 11.

fix: NOT APPLIED — diagnosis only per task instructions
verification: NOT VERIFIED — diagnosis only

files_changed: []

## Artifacts

| File | Lines | Issue |
|------|-------|-------|
| sidecar/routers/datasets.py | 164-167 | `index` field never added to public_sample; the `idx` positional index is computed but discarded |
| sidecar/routers/datasets.py | 20 | In-memory `_datasets_cache` is ephemeral; wiped on sidecar restart |
| DatasetBrowser.tsx | 88 | `sample.index` is always undefined → thumbnail URL is `.../samples/undefined/thumbnail` |
| DatasetBrowser.tsx | 39-45 | Sample interface declares `index: number` but sidecar never sends it |
| DatasetBrowser.tsx | 146-147 | `metadata.has_segmentation` / `metadata.has_keypoints` are absent for VOC/ImageNet datasets |
| sidecar/services/dataset_inspector.py | 199-269 | parse_voc() does not return has_segmentation or has_keypoints |
| sidecar/services/dataset_inspector.py | 362-406 | parse_imagenet() does not return has_segmentation or has_keypoints |

## Missing Items (What Needs to Change)

1. sidecar/routers/datasets.py, list_samples() — after line 165, add:
   `public_sample["index"] = idx`
   This gives the frontend the positional index needed to construct thumbnail URLs.
   The `idx` variable is already computed correctly (lines 143-155) for all three
   formats. It just isn't included in the response.

2. sidecar/routers/datasets.py — resolve the cache-miss-on-restart problem.
   Options (pick one):
   a. Before returning 422 in list_samples, attempt to call inspect_dataset() using
      the root_path stored in the metadata DB record (requires passing root_path somehow).
   b. Add a POST /datasets/{id}/warm-cache endpoint that accepts root_path and populates
      the cache; Tauri calls this on app startup for each stored dataset.
   c. Store the dataset metadata (root_path + inspect result) in SQLite and load it
      into memory on sidecar startup (requires sidecar DB access or a seed endpoint).
   d. Simplest: detect 422 "not in cache" in the frontend and re-call load_dataset
      (POST /inspect) before retrying the samples fetch. This is already implicit
      in the load_dataset flow; the issue is that list_datasets() is called from
      SQLite without re-inspecting.

3. sidecar/services/dataset_inspector.py, parse_voc() return dict — add:
   `"has_segmentation": False, "has_keypoints": False`
   (VOC has bboxes only; no polygon masks or keypoints in the format)

4. sidecar/services/dataset_inspector.py, parse_imagenet() return dict — add:
   `"has_segmentation": False, "has_keypoints": False`
   (ImageNet has class labels only; no bboxes, no masks, no keypoints)

   Items 3 and 4 are LOW PRIORITY — the AnnotationToggles already handles the
   absence correctly (hasMasks=false → button hidden, which is correct for VOC/ImageNet).
   These are purely defensive/consistency fixes.

## Priority Order

1. CRITICAL: Add `index` to list_samples response (fixes Tests 7, 8, 11)
2. HIGH: Resolve sidecar cache eviction on restart (fixes Tests 7, 8 on relaunch)
3. LOW: Add has_segmentation/has_keypoints to VOC and ImageNet parsers (Tests 9, 10)
