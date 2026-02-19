# Phase 3: Dataset Registry - Research

**Researched:** 2026-02-19
**Domain:** Dataset ingestion (COCO/VOC/ImageNet/HuggingFace), annotation parsing, image serving, thumbnail grid UI
**Confidence:** HIGH (architecture patterns confirmed against existing codebase; library APIs verified via Context7 and official docs)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Browse & preview layout**
- Thumbnail grid layout for browsing dataset samples (uniform grid, not list/table)
- Annotation overlays shown on thumbnails by default — user can toggle off
- Click-to-inspect behavior: Claude's discretion on expanded detail vs lightbox
- Class filtering approach: Claude's discretion on chips vs sidebar

**Dataset registry panel**
- Loading method: folder picker + drag-drop (matching model registry pattern)
- Panel placement, card info density, and stats dashboard scope: Claude's discretion based on existing app patterns and what works best for dataset metadata

**Annotation rendering**
- Segmentation masks rendered as semi-transparent fill (~30% opacity) over segmented regions
- Per-type annotation toggles: independently show/hide bounding boxes, segmentation masks, and keypoints
- Bounding box colors and label display: Claude's discretion

**HuggingFace Datasets flow**
- Auto-detect annotation format (COCO/VOC/ImageNet) from dataset structure, show detected format for user confirmation
- Search UX, download scope (splits/subsets), and progress display: Claude's discretion based on existing HF Hub model patterns

### Claude's Discretion

- Dataset registry panel placement (tabbed sidebar vs separate panel)
- Dataset card info density (minimal vs class breakdown)
- Stats dashboard depth (full charts vs minimal counts)
- Class filtering pattern (chips/dropdown vs sidebar list)
- Click-to-inspect interaction (detail panel vs lightbox)
- Bounding box coloring strategy (per-class vs single color)
- Bounding box label display (always vs hover)
- HF Datasets search UX pattern
- HF Datasets download scope strategy (full vs splits vs subset)
- Download progress granularity (overall vs per-file)

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| DATA-01 | User can load COCO-format datasets (JSON annotations + images) | Pure Python json + PIL polygon rendering; pycocotools optional for RLE decoding |
| DATA-02 | User can load VOC-format datasets (XML annotations + images) | stdlib xml.etree.ElementTree; no extra dependency needed |
| DATA-03 | User can load ImageNet-style folder structure datasets | os.walk directory traversal; n##### synset pattern detection |
| DATA-04 | User can load datasets from HuggingFace Datasets library | HfApi.list_datasets() + load_dataset(); mirrors existing hub model flow |
| DATA-05 | User can browse dataset samples with thumbnails before running evaluation | FastAPI image thumbnail endpoint → Tauri asset protocol / convertFileSrc |
</phase_requirements>

---

## Summary

Phase 3 adds a Dataset Registry alongside the existing Model Registry. The core technical challenge is three-part: (1) parsing four distinct annotation formats into a unified schema; (2) serving thumbnail images from arbitrary filesystem paths inside a Tauri webview; and (3) rendering annotation overlays (bounding boxes, segmentation masks, keypoints) on those thumbnails in the browser.

The existing codebase provides direct, proven patterns for every structural concern: the Rust → SQLite → Tauri-command chain is already established for models and extends naturally to datasets; the SSE-based download progress from `hub.py` is directly reusable for HuggingFace Datasets downloads; and the drag-drop hook `useModelDrop` is a template for folder-drop loading. The only genuinely new technical surface is (a) image serving via Tauri's asset protocol, and (b) annotation rendering in the browser using Canvas or SVG overlays.

The annotation parsing work (COCO/VOC/ImageNet) belongs in the Python sidecar as a new `datasets` router/service. Heavy pycocotools is not required: COCO polygon segmentation can be drawn with PIL's `ImageDraw.polygon()`, bounding boxes are plain JSON floats, and keypoints are coordinate triples. VOC is pure `xml.etree.ElementTree`. ImageNet is `os.walk`. HuggingFace Datasets (`load_dataset`) handles all four format variations automatically when datasets declare their feature schema.

**Primary recommendation:** Serve thumbnails as JPEG bytes from the sidecar via `GET /datasets/{id}/samples/{idx}/thumbnail` using `FastAPI.Response(content=..., media_type="image/jpeg")`, then load them into `<img>` tags with `src={sidecarUrl + path}`. Render annotation overlays in the browser using `<canvas>` on top of each thumbnail.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Python `json` (stdlib) | — | Load COCO annotation JSON | Zero dependency; COCO is pure JSON |
| Python `xml.etree.ElementTree` (stdlib) | — | Load VOC XML annotations | Zero dependency; VOC is pure XML |
| `Pillow` (PIL) | already in env via torch | Open images, generate thumbnails, draw polygon masks | Already transitively present |
| `datasets` (HuggingFace) | ≥2.x | Load HuggingFace Datasets from Hub and local | Official library; `load_dataset` handles imagefolder, COCO-structured, and custom formats |
| `huggingface_hub` | ≥0.26.0 (already in requirements.txt) | Search and download datasets from Hub | Already used for model hub; `HfApi.list_datasets()` mirrors `list_models()` |
| `FastAPI StreamingResponse` / `Response` | already in env | Serve thumbnail JPEG bytes per sample | Sidecar pattern already established |
| `@tauri-apps/api/core` `convertFileSrc` | already installed | Convert filesystem paths to asset:// URLs for `<img src>` | Required for Tauri webview to load local files |
| `sqlx` SQLite (Rust) | already in Cargo.toml | Persist dataset registry records | Same pattern as models table |
| Tauri asset protocol | already in app | Serve arbitrary file paths inside webview | Needed for direct image loading without round-trip |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `pycocotools` | ≥2.0.8 (optional) | RLE-encoded segmentation mask decoding | Only needed if dataset uses iscrowd=1 annotations with RLE encoding; plain polygon annotations do not need it |
| `numpy` | transitively present via torch | Convert PIL arrays for RLE mask operations | Only if pycocotools is used |
| Tauri `tauri-plugin-dialog` | already installed | Folder picker dialog | Already used in ModelRegistryPanel; use `open({ directory: true })` |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Sidecar thumbnail endpoint (JPEG bytes) | Tauri asset protocol for direct file access | Asset protocol requires enabling in `tauri.conf.json` and `convertFileSrc()` on every path; sidecar endpoint gives thumbnail resizing "for free" and keeps image logic in Python. Use sidecar for thumbnails, asset protocol for large inspect views. |
| Canvas-based annotation overlay | SVG overlay | Canvas is more performant for dense keypoint / mask drawing; SVG is simpler for bounding boxes only. Canvas wins when all three annotation types must render simultaneously. |
| `pycocotools` for all COCO parsing | Pure Python json + PIL polygon | pycocotools has Windows Cython compilation issues (though PyPI wheels improved in late 2025). Pure Python approach covers 99% of use: polygon segmentation, bounding boxes, keypoints. Only add pycocotools if RLE masks are encountered. |
| `datasets` `load_dataset` for ALL formats | Per-format custom parsers | `load_dataset("imagefolder", ...)` handles imagenet-style natively. However, COCO and VOC loaded via `load_dataset` require datasets that declare those schemas. Local arbitrary COCO/VOC dirs are more reliably parsed with direct JSON/XML parsing. Use `load_dataset` only for HuggingFace Hub datasets. |

**Installation (additions to sidecar requirements.txt):**
```bash
datasets>=2.0.0
```
No additional frontend npm packages needed.

---

## Architecture Patterns

### Recommended Project Structure

```
sidecar/
├── routers/
│   ├── datasets.py          # NEW: /datasets/* endpoints (load, list, samples, thumbnail)
│   └── hub_datasets.py      # NEW: /hub/datasets/* endpoints (search, download) — mirrors hub.py
├── services/
│   └── dataset_inspector.py # NEW: format detection, annotation parsing, metadata extraction
src/
├── components/
│   ├── ModelRegistry/       # existing
│   └── DatasetRegistry/     # NEW: mirrors ModelRegistry structure
│       ├── DatasetRegistryPanel.tsx
│       ├── DatasetCard.tsx
│       ├── DatasetBrowser.tsx       # thumbnail grid + annotation overlays
│       ├── ThumbnailCanvas.tsx      # single thumbnail with canvas overlay
│       ├── AnnotationToggles.tsx    # per-type show/hide controls
│       └── HubDatasetSearchModal.tsx
├── hooks/
│   └── useDatasetRegistry.ts  # NEW: mirrors useModelRegistry.ts
│   └── useHubDatasetSearch.ts # NEW: mirrors useHubSearch.ts
├── lib/
│   └── datasets.ts            # NEW: Dataset type + Tauri invoke wrappers
src-tauri/
├── src/
│   └── datasets.rs            # NEW: load_dataset, list_datasets, delete_dataset Tauri commands
├── migrations/
│   └── 20260219000000_datasets.sql  # NEW: datasets table
```

### Pattern 1: Folder Loading (matches Model Registry)

**What:** User clicks "Load Dataset" or drags a folder onto the panel. Frontend calls a Tauri command, which calls the sidecar to detect format and extract metadata, then persists to SQLite.

**When to use:** All local dataset loading (DATA-01, DATA-02, DATA-03).

```typescript
// src/lib/datasets.ts
import { invoke } from '@tauri-apps/api/core';

export interface Dataset {
  id: string;
  display_name: string;
  source: 'local' | 'huggingface';
  format: 'coco' | 'voc' | 'imagenet' | 'huggingface';
  root_path: string;
  sample_count: number;
  class_names: string[];     // parsed from JSON
  metadata: DatasetMetadata; // parsed from JSON
  created_at: string;
  updated_at: string;
}

export async function loadDataset(rootPath: string, hubRepoId?: string): Promise<Dataset> {
  return invoke<Dataset>('load_dataset', { rootPath, hubRepoId: hubRepoId ?? null });
}
```

Tauri command follows the same pattern as `load_model`:
1. Validate path
2. POST to `http://127.0.0.1:8765/datasets/inspect` with `{ "root_path": path }`
3. Persist result to SQLite `datasets` table
4. Return the full record

### Pattern 2: Format Detection in Sidecar

**What:** The sidecar inspects a directory to determine its annotation format.

**When to use:** Every local dataset load. Drives the auto-detect flow for HuggingFace datasets too.

```python
# sidecar/services/dataset_inspector.py

import os, json
from pathlib import Path

def detect_format(root_path: str) -> str:
    """Detect dataset annotation format from directory structure."""
    root = Path(root_path)

    # COCO: has a JSON file with top-level "annotations" and "images" keys
    for json_file in root.rglob("*.json"):
        try:
            with open(json_file) as f:
                data = json.load(f)
            if "annotations" in data and "images" in data and "categories" in data:
                return "coco"
        except Exception:
            pass

    # VOC: has XML files with <annotation><object><bndbox> structure
    xml_files = list(root.rglob("*.xml"))
    if xml_files:
        import xml.etree.ElementTree as ET
        try:
            tree = ET.parse(xml_files[0])
            rt = tree.getroot()
            if rt.tag == "annotation" and rt.find("object") is not None:
                return "voc"
        except Exception:
            pass

    # ImageNet: subdirectories containing images (class-per-folder style)
    subdirs = [d for d in root.iterdir() if d.is_dir()]
    if subdirs:
        images_in_subdirs = any(
            any(f.suffix.lower() in {".jpg", ".jpeg", ".png"} for f in sd.iterdir() if f.is_file())
            for sd in subdirs[:5]
        )
        if images_in_subdirs:
            return "imagenet"

    return "unknown"
```

### Pattern 3: COCO Annotation Parsing (Pure Python)

**What:** Parse COCO JSON without pycocotools for the preview use case. Covers bounding boxes (plain floats), polygon segmentation (coordinate lists), and keypoints (x, y, visibility triples).

**When to use:** DATA-01 — all COCO local datasets.

```python
# sidecar/services/dataset_inspector.py (continued)
import json
from pathlib import Path

def parse_coco(root_path: str) -> dict:
    """Extract metadata from a COCO-format directory."""
    root = Path(root_path)
    annotation_file = None
    for candidate in root.rglob("*.json"):
        with open(candidate) as f:
            data = json.load(f)
        if "annotations" in data and "images" in data and "categories" in data:
            annotation_file = candidate
            break

    if annotation_file is None:
        raise ValueError("No COCO annotation JSON found")

    with open(annotation_file) as f:
        coco = json.load(f)

    categories = {c["id"]: c["name"] for c in coco.get("categories", [])}
    images = {img["id"]: img for img in coco.get("images", [])}

    # Build per-image annotation index
    ann_by_image: dict[int, list] = {}
    for ann in coco.get("annotations", []):
        ann_by_image.setdefault(ann["image_id"], []).append(ann)

    return {
        "format": "coco",
        "annotation_file": str(annotation_file),
        "sample_count": len(images),
        "class_names": list(categories.values()),
        "class_counts": {  # per-class sample counts
            categories[cat_id]: sum(
                1 for ann in coco["annotations"] if ann["category_id"] == cat_id
            )
            for cat_id in categories
        },
        "has_segmentation": any(
            ann.get("segmentation") for ann in coco.get("annotations", [])
        ),
        "has_keypoints": any(
            ann.get("keypoints") for ann in coco.get("annotations", [])
        ),
        "images_dir": str(root),  # or detect images/ subfolder
        "images_index": {str(img["file_name"]): img for img in coco["images"]},
        "annotations_index": ann_by_image,
    }
```

### Pattern 4: VOC Annotation Parsing

**What:** Parse Pascal VOC XML files. Bounding boxes are `xmin/ymin/xmax/ymax` (NOT COCO's `x/y/w/h`).

**When to use:** DATA-02.

```python
# sidecar/services/dataset_inspector.py (continued)
import xml.etree.ElementTree as ET
from pathlib import Path

def parse_voc_xml(xml_path: str) -> dict:
    """Parse a single VOC annotation XML file."""
    tree = ET.parse(xml_path)
    root = tree.getroot()

    # Image dimensions (may be absent in some VOC variants)
    size = root.find("size")
    width = int(size.findtext("width", "0")) if size else 0
    height = int(size.findtext("height", "0")) if size else 0
    filename = root.findtext("filename", "")

    objects = []
    for obj in root.findall("object"):
        name = obj.findtext("name", "")
        bndbox = obj.find("bndbox")
        if bndbox is not None:
            objects.append({
                "name": name,
                "bbox_xyxy": [          # VOC native: x1,y1,x2,y2
                    float(bndbox.findtext("xmin", "0")),
                    float(bndbox.findtext("ymin", "0")),
                    float(bndbox.findtext("xmax", "0")),
                    float(bndbox.findtext("ymax", "0")),
                ],
                "difficult": obj.findtext("difficult", "0") == "1",
            })
    return {"filename": filename, "width": width, "height": height, "objects": objects}
```

**IMPORTANT:** VOC bounding boxes are `[xmin, ymin, xmax, ymax]`, not COCO's `[x, y, w, h]`. Normalize to one internal format at parse time to avoid cross-format bugs in the frontend.

### Pattern 5: ImageNet Parsing

**What:** Walk the directory tree to discover class folders and count images.

**When to use:** DATA-03.

```python
# sidecar/services/dataset_inspector.py (continued)
import os
from pathlib import Path

def parse_imagenet(root_path: str) -> dict:
    """Parse an ImageNet-style folder-per-class dataset."""
    root = Path(root_path)
    IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}

    class_counts = {}
    for entry in sorted(root.iterdir()):
        if not entry.is_dir():
            continue
        count = sum(
            1 for f in entry.iterdir()
            if f.is_file() and f.suffix.lower() in IMAGE_EXTS
        )
        if count > 0:
            class_counts[entry.name] = count

    return {
        "format": "imagenet",
        "sample_count": sum(class_counts.values()),
        "class_names": list(class_counts.keys()),
        "class_counts": class_counts,
        "images_dir": str(root),
    }
```

ImageNet synset names (n01234567 format) look opaque. Recommendation: display raw folder names as class names. A synset-to-English mapping file (not bundled) is not required for the preview use case.

### Pattern 6: Thumbnail Serving (FastAPI → Browser)

**What:** Sidecar serves a resized JPEG of a dataset sample. Browser `<img src>` points to the sidecar endpoint directly via the CORS-allowed `http://127.0.0.1:8765` base URL.

**When to use:** DATA-05. This is the simplest image-serving approach: no Tauri asset protocol config needed because the sidecar already has CORS open to `http://localhost:1420`.

```python
# sidecar/routers/datasets.py

from fastapi import APIRouter
from fastapi.responses import Response
from PIL import Image
import io

router = APIRouter(prefix="/datasets", tags=["datasets"])

@router.get("/{dataset_id}/samples/{sample_idx}/thumbnail")
async def get_thumbnail(
    dataset_id: str,
    sample_idx: int,
    size: int = 224,
):
    """Return a JPEG thumbnail of dataset sample at index sample_idx.

    The sidecar looks up dataset metadata from in-memory registry (or DB),
    finds the image path, opens it with Pillow, resizes to (size x size),
    and returns JPEG bytes.

    No Tauri asset protocol configuration required — sidecar CORS already
    allows the Tauri frontend origin.
    """
    # Look up image path from in-memory dataset state
    image_path = _get_sample_path(dataset_id, sample_idx)

    img = Image.open(image_path).convert("RGB")
    img.thumbnail((size, size), Image.LANCZOS)

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    buf.seek(0)

    return Response(content=buf.read(), media_type="image/jpeg")
```

Frontend loads thumbnails as:
```tsx
<img
  src={`${SIDECAR_URL}/datasets/${datasetId}/samples/${idx}/thumbnail?size=224`}
  loading="lazy"
  className="w-full h-full object-cover"
/>
```

**Note on Tauri asset protocol:** For the "click to inspect" expanded view, if the user wants to see the full-resolution image, use `convertFileSrc` from `@tauri-apps/api/core` together with enabling `assetProtocol` in `tauri.conf.json`. The thumbnail grid does NOT need this. This defers the more complex Tauri config to the inspect view only.

### Pattern 7: Annotation Overlay Rendering (Canvas)

**What:** Each thumbnail has a `<canvas>` absolutely positioned on top of the `<img>`. Overlays are drawn in JavaScript using the Canvas 2D API.

**When to use:** DATA-05 annotation overlays. Avoids any annotation-rendering library dependency.

```tsx
// src/components/DatasetRegistry/ThumbnailCanvas.tsx

import { useEffect, useRef } from 'react';

interface Annotation {
  type: 'bbox' | 'polygon' | 'keypoints';
  bbox?: [number, number, number, number];    // [x, y, w, h] COCO-normalized
  bbox_xyxy?: [number, number, number, number]; // [x1,y1,x2,y2] after VOC conversion
  polygon?: number[][];                          // [[x,y], ...] pairs
  keypoints?: Array<{ x: number; y: number; v: number }>; // visibility 0,1,2
  color: string;
  label?: string;
}

interface ThumbnailCanvasProps {
  annotations: Annotation[];
  imageWidth: number;
  imageHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  showBboxes: boolean;
  showMasks: boolean;
  showKeypoints: boolean;
}

export function ThumbnailCanvas({
  annotations, imageWidth, imageHeight,
  canvasWidth, canvasHeight,
  showBboxes, showMasks, showKeypoints,
}: ThumbnailCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scaleX = canvasWidth / imageWidth;
    const scaleY = canvasHeight / imageHeight;

    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    for (const ann of annotations) {
      ctx.strokeStyle = ann.color;
      ctx.fillStyle = ann.color;

      // Bounding boxes
      if (showBboxes && ann.bbox) {
        const [x, y, w, h] = ann.bbox;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x * scaleX, y * scaleY, w * scaleX, h * scaleY);
      }

      // Segmentation polygon masks at 30% opacity
      if (showMasks && ann.polygon && ann.polygon.length > 0) {
        ctx.beginPath();
        ctx.moveTo(ann.polygon[0][0] * scaleX, ann.polygon[0][1] * scaleY);
        for (let i = 1; i < ann.polygon.length; i++) {
          ctx.lineTo(ann.polygon[i][0] * scaleX, ann.polygon[i][1] * scaleY);
        }
        ctx.closePath();
        ctx.globalAlpha = 0.30;
        ctx.fill();
        ctx.globalAlpha = 1.0;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Keypoints
      if (showKeypoints && ann.keypoints) {
        for (const kp of ann.keypoints) {
          if (kp.v === 0) continue; // not labeled
          ctx.beginPath();
          ctx.arc(kp.x * scaleX, kp.y * scaleY, 3, 0, Math.PI * 2);
          ctx.globalAlpha = kp.v === 1 ? 0.5 : 1.0; // occluded vs visible
          ctx.fill();
          ctx.globalAlpha = 1.0;
        }
      }
    }
  }, [annotations, imageWidth, imageHeight, canvasWidth, canvasHeight, showBboxes, showMasks, showKeypoints]);

  return (
    <canvas
      ref={canvasRef}
      width={canvasWidth}
      height={canvasHeight}
      className="absolute inset-0 pointer-events-none"
    />
  );
}
```

### Pattern 8: HuggingFace Datasets Hub Search

**What:** Mirrors the existing `hub.py` model search but uses `HfApi.list_datasets()` with `task_categories` filter and `search` parameter.

**When to use:** DATA-04 HuggingFace Hub dataset loading.

```python
# sidecar/routers/hub_datasets.py

from fastapi import APIRouter
from huggingface_hub import HfApi

router = APIRouter(prefix="/hub/datasets", tags=["hub-datasets"])

@router.get("/search")
async def search_hub_datasets(query: str, task: str | None = None, limit: int = 20):
    """Search HuggingFace Hub for datasets.

    Uses list_datasets() with search + optional task_categories filter.
    Mirrors /hub/search endpoint for models.
    """
    api = HfApi()
    filter_args = {}
    if task:
        filter_args["filter"] = [f"task_categories:{task}"]

    datasets = api.list_datasets(
        search=query,
        sort="downloads",
        direction=-1,
        limit=limit,
        **filter_args,
    )

    results = []
    for ds in datasets:
        results.append({
            "id": ds.id,
            "author": getattr(ds, "author", None),
            "downloads": getattr(ds, "downloads", 0) or 0,
            "tags": list(ds.tags) if hasattr(ds, "tags") and ds.tags else [],
            "task_categories": [
                t for t in (ds.tags or []) if t.startswith("task_categories:")
            ],
            "last_modified": (
                ds.lastModified.isoformat()
                if hasattr(ds, "lastModified") and ds.lastModified else None
            ),
        })
    return results
```

HuggingFace Datasets download for DATA-04 uses the existing SSE download infrastructure from `hub.py`, adapted to use `datasets.load_dataset()` in a background thread. The downloaded files land in `~/.cache/huggingface/datasets/`. After download, the sidecar inspects the cached path to detect format (or reads the dataset's feature schema) and reports back.

### Pattern 9: Dataset SQLite Schema

```sql
-- src-tauri/migrations/YYYYMMDDHHMMSS_datasets.sql
CREATE TABLE datasets (
    id              TEXT PRIMARY KEY NOT NULL,
    display_name    TEXT NOT NULL,
    source          TEXT NOT NULL CHECK (source IN ('local', 'huggingface')),
    format          TEXT NOT NULL CHECK (format IN ('coco', 'voc', 'imagenet', 'huggingface', 'unknown')),
    root_path       TEXT NOT NULL,
    sample_count    INTEGER NOT NULL DEFAULT 0,
    class_names     TEXT NOT NULL DEFAULT '[]',    -- JSON array
    metadata        TEXT NOT NULL DEFAULT '{}',    -- JSON object
    hub_repo_id     TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_datasets_format ON datasets(format);
CREATE INDEX IF NOT EXISTS idx_datasets_source ON datasets(source);
```

The Rust `datasets.rs` module follows the exact same pattern as `models.rs`: `load_dataset`, `list_datasets`, `delete_dataset` Tauri commands using `sqlx` queries.

### Pattern 10: Unified Internal Annotation Format

Normalize all annotation types to one JSON shape before returning from the sidecar. This prevents the frontend Canvas renderer from needing to know which format was loaded.

```python
# Unified annotation shape (sidecar output, per sample)
{
  "image_path": "/abs/path/to/image.jpg",
  "width": 640,
  "height": 480,
  "annotations": [
    {
      "id": 0,
      "class_name": "cat",
      "class_id": 3,
      "bbox_xywh": [100, 50, 200, 150],   # always COCO-style [x,y,w,h]
      "polygon": [[100,50], [300,50], [300,200], [100,200]],  # null if absent
      "keypoints": null,                   # null if absent
      "segmentation_type": "polygon",      # "polygon" | "rle" | null
    }
  ]
}
```

VOC's `xmin/ymin/xmax/ymax` must be converted to `[xmin, ymin, xmax-xmin, ymax-ymin]` at parse time.

### Anti-Patterns to Avoid

- **Loading all images into memory at startup:** Use lazy thumbnail loading — only fetch thumbnails for the visible grid viewport. `loading="lazy"` on `<img>` handles this.
- **Decoding entire HuggingFace dataset to get metadata:** Use `load_dataset_builder()` or `get_dataset_infos()` to inspect feature schemas before downloading the full dataset.
- **Serving images via Tauri asset protocol for thumbnails:** Requires `tauri.conf.json` changes and `convertFileSrc` wrapping for every path. Simpler to serve JPEG bytes from the sidecar for thumbnails; reserve asset protocol for full-resolution inspect view only.
- **Blocking the FastAPI event loop during annotation parsing:** Parsing large COCO JSON files (100k+ annotations) can take 1-5 seconds. Run in `asyncio.run_in_executor` or a thread (same pattern as `hub.py`'s `_run_download`).
- **Per-class random colors computed at render time:** Compute and memoize class→color mapping once per dataset load so annotation colors stay stable across renders.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| COCO polygon → binary mask | Custom polygon fill algorithm | `PIL.ImageDraw.polygon()` | Handles concave polygons, subpixel precision, correct winding |
| VOC XML parsing | Custom string scanner | `xml.etree.ElementTree` (stdlib) | Handles attributes, namespaces, malformed XML gracefully |
| HF Datasets Hub search | Custom HTTP client to HF API | `HfApi.list_datasets()` | Already wrapped by huggingface_hub; authentication, pagination, error handling included |
| Thumbnail resizing | Manual PIL resize calculation | `Image.thumbnail((w,h), Image.LANCZOS)` | Correctly maintains aspect ratio; LANCZOS is the quality-correct filter |
| SSE download progress | New WebSocket or polling approach | Existing `hub.py` SSE pattern | Already proven in the codebase; identical queue/thread model works for datasets |
| Dataset registry persistence | In-memory list or JSON file | SQLite via sqlx (same as models) | Survives app restarts; consistent query interface |

**Key insight:** Every "hard" problem in this phase has an established solution in either the stdlib, Pillow, or the existing codebase patterns. The work is primarily integration, not invention.

---

## Common Pitfalls

### Pitfall 1: Coordinate System Mismatch Between Formats

**What goes wrong:** COCO uses `[x, y, width, height]`. VOC uses `[xmin, ymin, xmax, ymax]`. If the frontend Canvas renderer receives mixed formats, bounding boxes appear in wrong locations or with negative sizes.

**Why it happens:** Developers copy-paste bounding box arrays without normalizing, assuming all formats use the same convention.

**How to avoid:** Normalize to `bbox_xywh` (COCO convention) in the sidecar at parse time. VOC conversion: `[xmin, ymin, xmax-xmin, ymax-ymin]`. All sidecar endpoints return `bbox_xywh` only; the frontend never sees raw VOC coordinates.

**Warning signs:** Bounding boxes appear offset by their own width/height, or appear at the image corner.

### Pitfall 2: COCO Segmentation RLE vs Polygon

**What goes wrong:** COCO segmentation field can be a polygon (list of `[x,y,...]` flat coordinate lists) OR run-length encoded (RLE dict with `counts` and `size`). Code that assumes polygon format breaks on crowd annotations.

**Why it happens:** Most tutorials only show polygon format. RLE appears for `iscrowd=1` annotations.

**How to avoid:** Check `isinstance(ann["segmentation"], list)` for polygon vs `isinstance(ann["segmentation"], dict)` for RLE. For the thumbnail preview use case, skip RLE rendering (display bounding box only) unless pycocotools is available. Log a clear warning.

**Warning signs:** `TypeError` when trying to iterate `ann["segmentation"]` as coordinate pairs.

### Pitfall 3: Tauri Webview Can't Load file:// URLs

**What goes wrong:** Setting `<img src="file:///absolute/path/image.jpg">` fails silently with a blank image in Tauri's webview (Content Security Policy blocks direct file:// access).

**Why it happens:** Tauri's webview CSP blocks direct filesystem access by default. `csp: null` in the current `tauri.conf.json` uses Tauri's default CSP which does not include `file:`.

**How to avoid:** Use the sidecar thumbnail endpoint (`http://127.0.0.1:8765/...`) for thumbnail grid. For full-res inspect view, enable asset protocol in `tauri.conf.json`:
```json
"security": {
  "csp": "default-src 'self' ipc: http://ipc.localhost; img-src 'self' asset: http://asset.localhost http://127.0.0.1:8765",
  "assetProtocol": { "enable": true, "scope": ["**"] }
}
```
Then use `convertFileSrc(absolutePath)` from `@tauri-apps/api/core` to produce a proper `asset://` URL.

**Warning signs:** `<img>` elements render as broken images; no network request visible in dev tools for the image URL.

### Pitfall 4: HuggingFace `load_dataset` Blocking the Event Loop

**What goes wrong:** `load_dataset("owner/dataset-name")` can take 30-300 seconds for large datasets. If called in an `async` FastAPI endpoint without offloading to a thread, it blocks the entire sidecar's event loop, freezing all other API calls.

**Why it happens:** `load_dataset` uses synchronous requests internally (same issue as `hf_hub_download` documented in hub.py's existing comments).

**How to avoid:** Mirror the `hub.py` pattern exactly: start download in a background thread with `threading.Thread`, report progress via an `asyncio.Queue`, stream events via SSE. This is already proven architecture.

**Warning signs:** Sidecar becomes unresponsive to health checks during a dataset download.

### Pitfall 5: Dataset Browser Rendering All Thumbnails at Once

**What goes wrong:** Loading a dataset with 10,000 samples and rendering all thumbnails immediately causes 10,000 simultaneous requests to the sidecar thumbnail endpoint, saturating the server.

**Why it happens:** Thumbnail grid doesn't implement virtualization or lazy loading.

**How to avoid:** Use `loading="lazy"` on `<img>` tags (natively supported, defers off-screen requests). For very large datasets (>1000 samples), add a "page size" limit (e.g., show 100 at a time). Implement a simple pagination or "load more" control.

**Warning signs:** App hangs on dataset open; sidecar log shows hundreds of simultaneous thumbnail requests.

### Pitfall 6: pycocotools Windows Installation

**What goes wrong:** `pip install pycocotools` fails on Windows due to Cython compilation errors if Visual C++ Build Tools are not present.

**Why it happens:** pycocotools has a C extension for RLE mask encoding/decoding. Pre-built wheels are available on PyPI as of late 2025, but the compilation path is still fragile.

**How to avoid:** Do not add pycocotools to `requirements.txt` as a hard dependency. Make it optional: `try: import pycocotools; HAS_PYCOCOTOOLS = True except ImportError: HAS_PYCOCOTOOLS = False`. Fall back to pure-Python polygon rendering for segmentation. RLE-encoded masks gracefully degrade to bounding-box-only display with a UI note.

---

## Code Examples

Verified patterns from official sources and the existing codebase:

### Loading a Dataset from HuggingFace Hub (inspect before download)

```python
# Source: Context7 /huggingface/datasets — get_dataset_infos, load_dataset_builder
from datasets import load_dataset_builder, get_dataset_config_names, get_dataset_split_names

# Inspect without downloading
builder = load_dataset_builder("cppe-5")
print(builder.info.description)
print(builder.info.features)
# {'image': Image(mode=None, decode=True, id=None), 'objects': Sequence({...})}
print(builder.info.splits)  # train/validation/test

# Get available configs (subsets)
configs = get_dataset_config_names("nyu-mll/glue")

# Get splits for a dataset
splits = get_dataset_split_names("cppe-5")
```

### Loading HuggingFace Object Detection Dataset

```python
# Source: Context7 /huggingface/datasets — object_detection.mdx
from datasets import load_dataset

ds = load_dataset("cppe-5")
example = ds['train'][0]
# example = {'image': <PIL.JpegImagePlugin...>, 'objects': {'id': [...], 'area': [...],
#             'bbox': [[...], ...], 'category': [...]}}

# Image is a PIL.Image, decoded on access
image = example['image']  # PIL.Image.Image
bboxes = example['objects']['bbox']   # List of [x, y, w, h]
categories = example['objects']['category']  # List of int category IDs
```

### ImageFolder loading (local)

```python
# Source: Context7 /huggingface/datasets — image_dataset.mdx
from datasets import load_dataset

# ImageNet-style local folder
dataset = load_dataset("imagefolder", data_dir="/path/to/imagenet/train")
# Automatically creates 'label' column from subfolder names
```

### FastAPI Return JPEG Response

```python
# Source: FastAPI official docs — custom-response
from fastapi.responses import Response
from PIL import Image
import io

@router.get("/{dataset_id}/samples/{idx}/thumbnail")
async def thumbnail(dataset_id: str, idx: int, size: int = 224):
    image_path = _lookup_image_path(dataset_id, idx)
    img = Image.open(image_path).convert("RGB")
    img.thumbnail((size, size), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return Response(content=buf.getvalue(), media_type="image/jpeg")
```

### convertFileSrc for Tauri Asset Protocol (Full-res Inspect View)

```typescript
// Source: Tauri v2 official docs — core namespace
// Only needed for full-resolution image view, NOT thumbnail grid
import { convertFileSrc } from '@tauri-apps/api/core';

const assetUrl = convertFileSrc('/absolute/path/to/image.jpg');
// Returns: "asset:///absolute/path/to/image.jpg" (on Windows: "https://asset.localhost/...")
// Use in: <img src={assetUrl} />
// Requires tauri.conf.json assetProtocol.enable = true
```

### HfApi Dataset Search

```python
# Source: HuggingFace Hub official docs — Search the Hub guide
from huggingface_hub import HfApi

api = HfApi()
datasets = list(api.list_datasets(
    search="coco object detection",
    filter=["task_categories:object-detection"],
    sort="downloads",
    direction=-1,
    limit=20,
))
# Each item: DatasetInfo with .id, .author, .downloads, .tags, .lastModified
```

### Folder Drag-Drop (adapt from existing useModelDrop.ts)

```typescript
// Source: existing src/hooks/useModelDrop.ts — extend for directories
import { getCurrentWebview } from '@tauri-apps/api/webview';

// In useDatasetDrop hook:
const unlistenFn = await webview.onDragDropEvent((event) => {
  if (event.payload.type === 'drop') {
    const paths = event.payload.paths as string[];
    // For datasets, accept directories (no extension filter)
    // The sidecar will validate and detect format
    const validPaths = paths; // or filter by isDirectory if Tauri exposes that
    onFoldersDropped(validPaths);
  }
});
```

Note: Tauri's `onDragDropEvent` does not expose `isDirectory` on drop paths. Accept all dropped paths and let the sidecar's `detect_format()` return `"unknown"` for non-dataset directories, which the frontend reports as an error.

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `pycocotools` required for all COCO parsing | Pure Python JSON + PIL polygon sufficient for preview | Gradual; always true, but often overlooked | No Cython dependency for the common case |
| `ModelFilter` class for HF Hub search | Keyword args directly to `list_models()`/`list_datasets()` | huggingface_hub ~0.14.x | `ModelFilter` deprecated; avoid it (already avoided in hub.py) |
| `datasets` download to working directory | Cached in `~/.cache/huggingface/datasets/` | Current default | Downloads persist across app launches; only download once |
| `file://` URLs for local images in Electron/Tauri v1 | Asset protocol + `convertFileSrc` in Tauri v2 | Tauri v2 | Requires explicit configuration; `file://` silently fails |
| `load_dataset(streaming=True)` for all datasets | Load normally for small datasets, stream for large | Current best practice | Streaming creates `IterableDataset` which doesn't support random index access needed for thumbnail browsing |

**Deprecated/outdated:**
- `ModelFilter` class: Removed/deprecated in huggingface_hub; use keyword `filter=` list arg directly (already done in existing hub.py).
- `datasets.load_dataset` with `streaming=True` for thumbnail browsing: Streaming IterableDatasets do not support `dataset[idx]` random access. Use regular (non-streaming) load for datasets where thumbnail browsing is needed. For large Hub datasets, load a single split with a row limit.

---

## Recommendations for Claude's Discretion Areas

Based on existing codebase patterns and the nature of the data:

**Dataset registry panel placement:** Add a second tab to the existing left sidebar (alongside Model Registry), not a separate panel. The sidebar already uses `react-resizable-panels`. Add a tab bar at the top of the left panel to switch between "Models" and "Datasets". This keeps the familiar layout and avoids restructuring App.tsx significantly.

**Dataset card info density:** Show format badge + sample count + class count inline on each card. Class breakdown (per-class counts) goes in a collapsible section or the click-to-inspect detail view. Mirrors the ModelCard pattern.

**Click-to-inspect interaction:** Detail panel in the right main area (same as ModelDetail), NOT a lightbox. The main panel already switches based on `selectedModel` — add `selectedDataset` alongside it. Lightboxes are harder to dismiss and don't fit the panel-based layout.

**Class filtering:** Chip strip above the thumbnail grid. Chips are simpler to implement than a sidebar and work well when class counts are ≤ 50. For ImageNet (1000 classes), add a search input above the chips or use a scrollable chip list.

**Bounding box coloring:** Per-class colors using a deterministic hash of the class name. Same approach as most annotation tools. Provides visual differentiation without requiring a stored color map.

**Bounding box label display:** On hover only for the thumbnail grid (avoids clutter at small sizes). Always visible in the expanded inspect view.

**HF Datasets search UX:** Reuse the existing HubSearchModal pattern exactly. Same search box + debounce + direct-model-ID paste. Replace model file browser with a split/config selector. Show detected annotation format after the user selects a dataset.

**HF Datasets download scope:** Download by split (train/validation/test). Let the user select which split via checkboxes. Default to "train" only for large datasets.

**Download progress:** Per-file progress within a split (mirrors existing model download SSE). Show overall percentage (files complete / total files in split).

---

## Open Questions

1. **HuggingFace Datasets caching and the registered path**
   - What we know: `load_dataset` caches to `~/.cache/huggingface/datasets/`. The cached path returned by the datasets library includes a hash-based subdirectory.
   - What's unclear: The exact path structure varies by dataset version and script version. Reliably locating individual image files in the HF cache for thumbnail serving requires either reading the Arrow files via the datasets library itself, or using the `dataset[idx]["image"]` PIL decode path (which is always reliable but requires the datasets library loaded in-process).
   - Recommendation: For HF Hub datasets, serve thumbnails by loading the dataset in-sidecar (`load_dataset(repo_id, split=split, streaming=False)`) and indexing with `dataset[idx]["image"]`. This is reliable but requires keeping the dataset in memory (or reloading). Cache the dataset object in a sidecar-level dict keyed by dataset_id.

2. **ImageNet synset → human-readable name mapping**
   - What we know: ILSVRC synset IDs are `n########` strings. The human-readable mapping (e.g., n01440764 → "tench") is a separate file (`LOC_synset_mapping.txt` or `imagenet_class_index.json`) not bundled with the dataset.
   - What's unclear: Whether to bundle a synset mapping file or display raw synset IDs.
   - Recommendation: Display raw folder names (synset IDs). If the folder is a dataset downloaded via HuggingFace Datasets, the `label` feature will already provide human-readable names. This avoids bundling a 50KB mapping file.

3. **VOC datasets without consistent image path conventions**
   - What we know: Standard VOC has `JPEGImages/` and `Annotations/` directories. But community VOC datasets vary the directory structure.
   - What's unclear: How to reliably locate the image for a given XML annotation file when the directory structure is non-standard.
   - Recommendation: Try standard VOC paths first (`root/JPEGImages/`, `root/images/`). Fall back to searching for the filename from the XML's `<filename>` tag within the root directory using `glob`. Log a warning if image not found.

---

## Sources

### Primary (HIGH confidence)

- Context7 `/huggingface/datasets` — `load_dataset` API, imagefolder, object detection features, streaming, `load_dataset_builder`, `get_dataset_infos`
- Tauri v2 official docs (v2.tauri.app/reference/javascript/api/namespacecore/) — `convertFileSrc` function signature, asset protocol configuration
- FastAPI official docs (fastapi.tiangolo.com/advanced/custom-response/) — `Response`, `StreamingResponse`, `FileResponse` patterns
- Existing codebase (`hub.py`, `models.rs`, `useModelDrop.ts`, `HubSearchModal.tsx`) — all IPC patterns, SSE download, drag-drop, SQLite schema

### Secondary (MEDIUM confidence)

- HuggingFace Hub search guide (huggingface.co/docs/huggingface_hub/en/guides/search) — `HfApi.list_datasets()` with `filter`, `search`, `sort` params
- Tauri GitHub Discussion #11498 — Asset protocol scope configuration and CSP for Tauri v2
- pycocotools PyPI page (pypi.org/project/pycocotools/) — Windows wheel availability as of December 2025

### Tertiary (LOW confidence)

- WebSearch: pycocotools Windows installation alternatives — multiple sources agree on the compilation issue; wheels improving; pure-Python fallback strategy confirmed reasonable
- WebSearch: VOC XML bndbox coordinate convention — multiple tutorials agree `xmin/ymin/xmax/ymax`; coordinate confusion with COCO is well-documented

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all libraries verified against Context7 or official docs; existing codebase confirms FastAPI/SQLite/HF Hub patterns
- Architecture: HIGH — patterns directly derived from existing code; no speculative design
- Annotation parsing: HIGH for COCO/VOC/ImageNet (stdlib + Pillow); MEDIUM for HF Datasets caching path details
- Image serving: HIGH for sidecar thumbnail endpoint; MEDIUM for Tauri asset protocol (confirmed via official docs, not tested locally)
- Pitfalls: HIGH — coordinate mismatch, RLE vs polygon, and Tauri file:// all independently confirmed across multiple sources

**Research date:** 2026-02-19
**Valid until:** 2026-03-19 (HuggingFace Hub API is stable; Tauri v2 is stable; 30-day window reasonable)
