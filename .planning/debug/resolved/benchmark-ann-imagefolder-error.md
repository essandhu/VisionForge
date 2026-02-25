---
status: resolved
trigger: "Investigate why a benchmark run fails immediately with: 'Inference failed -- Found no valid file for the classes ann. Supported extensions are: .jpg, .jpeg, .png, .ppm, .bmp, .pgm, .tif, .tiff, .webp'"
created: 2026-02-25T00:00:00Z
updated: 2026-02-25T23:00:00Z
symptoms_prefilled: true
goal: find_root_cause_only
---

## Current Focus

hypothesis: CONFIRMED — three distinct root causes found
test: complete code trace from user action to error
expecting: n/a — diagnosis complete
next_action: report findings

## Symptoms

expected: Benchmark run should successfully load dataset images and run inference
actual: Run fails immediately with "Inference failed -- Found no valid file for the classes ann. Supported extensions are: .jpg, .jpeg, .png, .ppm, .bmp, .pgm, .tif, .tiff, .webp"
errors: "Found no valid file for the classes ann" from torchvision ImageFolder
reproduction: Start a benchmark run on a VOC/COCO format dataset
started: Unknown — reported as current behavior

secondary_issue:
  expected: Previously loaded datasets should show sample count in UI
  actual: Count is accurate but "no samples found" is shown in the UI

## Eliminated

- hypothesis: The format detection in detect_format() misclassifies a VOC/COCO dataset as imagenet
  evidence: detect_format() correctly returns "voc" or "coco" for those datasets; the format stored in SQLite is correct. The bug is downstream — it's about what path is stored and then passed to imagenet's ImageFolder.
  timestamp: 2026-02-25

- hypothesis: The Rust start_run command performs path transformation before sending to sidecar
  evidence: runs.rs lines 180-189 and 244: Rust reads root_path directly from the datasets table with no transformation and passes it verbatim to the sidecar as dataset_root_path.
  timestamp: 2026-02-25

## Evidence

- timestamp: 2026-02-25
  checked: inference_engine.py _build_dataset_loader lines 373-376
  found: For dataset_format == "imagenet", the code does D.ImageFolder(root=dataset_root_path, transform=transform) with no path adjustment. torchvision's ImageFolder treats every subdirectory of dataset_root_path as a class.
  implication: If dataset_root_path is a top-level VOC/COCO directory (e.g., VOCdevkit/VOC2012/), the "ann" or "Annotations" subdirectory gets treated as a class directory.

- timestamp: 2026-02-25
  checked: runs.rs lines 196-199 — task_type detection
  found: task_type is hardcoded: coco/voc -> "detection", everything else -> "classification". For imagenet format, this correctly produces "classification". But the dataset_format "imagenet" is assigned at inspect time based on detect_format().
  implication: The dataset_format in SQLite determines which code path is taken. The error message ("ann" class) is specifically the ImageFolder path, so the dataset_format stored must be "imagenet" even for a dataset that has annotation directories.

- timestamp: 2026-02-25
  checked: dataset_inspector.py detect_format() lines 80-93
  found: ImageNet detection fires when "subdirectories each containing image files" exist. Critically, it only checks the FIRST 5 subdirs (subdirs[:5]) for image files. For a VOC/COCO dataset where the "images" or "JPEGImages" subdirectory contains image files, this will match BEFORE VOC or COCO detection IF: (a) the COCO json check fails (no JSON with the right keys) OR (b) the VOC xml check fails (no XML files in the first xml_files[0]). But the bigger issue: detection order is HuggingFace > COCO > VOC > ImageNet. VOC and COCO detections come first, so if a dataset IS correctly identified as VOC/COCO, format = "voc" or "coco" in SQLite.
  implication: The "ann" error is ONLY triggered when format = "imagenet" is stored. This means the dataset was inspected and classified as "imagenet", which then gets passed to ImageFolder. The user must have a dataset with image-containing subdirectories that does NOT have recognizable COCO JSON or VOC XML, causing detect_format() to fall through to the imagenet branch — but the directory also happens to have an "ann" subdirectory with no image files in it.

- timestamp: 2026-02-25
  checked: datasets.py inspect endpoint lines 84-100 and datasets.rs load_dataset lines 83-158
  found: root_path (the directory the user picked) is passed verbatim to inspect_dataset() and then stored verbatim in the SQLite datasets table as root_path. runs.rs reads this root_path from the DB and sends it to the sidecar as dataset_root_path. There is zero path transformation anywhere in this chain.
  implication: Whatever directory the user chose when loading the dataset is exactly what ImageFolder gets. If the user chose /path/to/MyDataset/ and that directory has subdirs like "images/" (with images) AND "ann/" (with annotations, no images), ImageFolder sees both as candidate classes, then fails on "ann" because it has no image files.

- timestamp: 2026-02-25
  checked: inference_engine.py _get_dataset_cache() lines 34-40
  found: The function tries to import _dataset_cache from sidecar.services.dataset_inspector. But that module (dataset_inspector.py) has NO such variable — it defines no module-level cache at all. The actual cache lives in sidecar/routers/datasets.py as _datasets_cache (plural). The import will raise AttributeError, which is silently caught, returning an empty dict {}.
  implication: For coco/voc datasets, the inference engine's cache lookup at line 381-383 ALWAYS returns an empty dict. This means cached.get("samples", []) is always []. The fallback to parse_coco/parse_voc fires (lines 386-392), so coco/voc datasets still work — but the cache shortcut is permanently broken.

- timestamp: 2026-02-25
  checked: DatasetBrowser.tsx lines 167-195, DatasetDetail.tsx lines 286-292
  found: DatasetBrowser fetches samples via sidecarGet(`/datasets/${datasetId}/samples?...`). The datasetId prop is dataset.id (from SQLite). datasets.py samples endpoint line 119: meta = _datasets_cache.get(dataset_id). The sidecar cache is only populated during the /inspect call. On sidecar restart, the cache is empty — there is no persistence.
  implication: If the sidecar restarts after a dataset was loaded (app restart, crash), the in-memory _datasets_cache is empty. The /samples endpoint returns HTTP 422 ("Dataset not found in cache. Call POST /datasets/inspect first."). DatasetBrowser catches this as an error (line 184-187) and sets samples = []. The UI shows "No samples found" while dataset.sample_count (read from SQLite) is still correct.

## Resolution

root_cause: |
  THREE distinct bugs:

  BUG 1 — ImageFolder "ann" error (primary complaint):
  The dataset_root_path passed to ImageFolder is the user-chosen top-level directory,
  which contains mixed subdirectories: image class folders AND annotation/metadata
  folders (e.g., "ann", "annotations", "Annotations"). torchvision's ImageFolder
  treats every subdirectory as a class. When it encounters the "ann" subdirectory
  (which contains XML/JSON files, not images), it raises the error. This happens
  because:
    a) detect_format() classified the dataset as "imagenet" (it fell through COCO/VOC
       detection, perhaps because the user chose a subdirectory without the JSON/XML files,
       or because the annotation files weren't in the expected location)
    b) _build_dataset_loader() for imagenet format passes dataset_root_path directly
       to ImageFolder with no filtering of non-class subdirectories

  BUG 2 — Inference cache miss (silent, secondary):
  inference_engine._get_dataset_cache() tries to import _dataset_cache from
  sidecar.services.dataset_inspector, but that symbol does not exist there. The
  actual cache is _datasets_cache in sidecar.routers.datasets. The AttributeError
  is silently caught and {} is returned. The coco/voc inference path always falls
  back to re-parsing from disk (functional but wasteful). The imagenet/huggingface
  paths do not use this cache so are unaffected.

  BUG 3 — "No samples found" after restart (secondary complaint):
  The sidecar's _datasets_cache (in routers/datasets.py) is in-memory only. On
  sidecar restart, it's empty. DatasetBrowser calls GET /datasets/{id}/samples,
  which returns HTTP 422 ("not found in cache"). DatasetBrowser catches the error
  silently and renders "No samples found" even though dataset.sample_count from
  SQLite shows a non-zero value. The dataset record and count are correct; only
  the live sidecar cache is missing.

fix:
verification:
files_changed: []
