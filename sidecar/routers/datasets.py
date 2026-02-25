"""Datasets router — exposes dataset inspection, sample listing, and thumbnail endpoints."""

import io
import uuid
from functools import lru_cache

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

from sidecar.services.dataset_inspector import (
    get_sample_annotations,
    inspect_dataset,
)

router = APIRouter(prefix="/datasets", tags=["datasets"])

# Module-level cache: keyed by dataset_id → dataset metadata dict.
# Populated by POST /datasets/inspect.  Consumed by samples and thumbnail
# endpoints to avoid re-parsing annotation files on every request.
_datasets_cache: dict[str, dict] = {}


@lru_cache(maxsize=4)
def _load_hf_dataset(info_dir: str):
    """Cache-friendly HF dataset loader. Memory-maps Arrow files once.

    HF cache directories (created by load_dataset) do NOT have state.json,
    so load_from_disk() fails. Use Dataset.from_file() with Arrow files instead.
    """
    import datasets as hf_datasets
    from pathlib import Path

    d = Path(info_dir)
    arrow_files = sorted(d.glob("*.arrow"))
    if arrow_files:
        # Pick the first split's Arrow file (e.g., train, test)
        return hf_datasets.Dataset.from_file(str(arrow_files[0]))

    # Try parquet files
    parquet_files = sorted(d.glob("*.parquet"))
    if parquet_files:
        return hf_datasets.load_dataset(
            "parquet", data_files=str(parquet_files[0]), split="train"
        )

    # Fallback: try load_from_disk for directories created by save_to_disk
    ds = hf_datasets.load_from_disk(info_dir)
    if hasattr(ds, "keys"):
        ds = ds[list(ds.keys())[0]]
    return ds


# ---------------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------------


class InspectRequest(BaseModel):
    """Request body for POST /datasets/inspect."""

    root_path: str
    dataset_id: str | None = None


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@router.post("/inspect")
def inspect_dataset_endpoint(request: InspectRequest):
    """Inspect a local dataset directory and return its metadata.

    Accepts a JSON body with ``root_path`` pointing to a local directory.
    Detects format (COCO / VOC / ImageNet), parses annotations, and returns
    unified metadata including sample_count, class_names, class_counts,
    and a dataset_id for subsequent samples/thumbnail requests.

    Returns HTTP 422 with ``{"error": ...}`` on any failure.
    """
    root_path = request.root_path

    try:
        meta = inspect_dataset(root_path)
    except ValueError as exc:
        return JSONResponse(status_code=422, content={"error": str(exc)})
    except Exception as exc:
        return JSONResponse(
            status_code=422,
            content={"error": f"Unexpected inspection error: {exc}"},
        )

    # Use client-provided dataset_id (cache warm-up) or generate a new one
    dataset_id = request.dataset_id or str(uuid.uuid4())
    _datasets_cache[dataset_id] = meta

    # Build response — exclude internal index fields (prefixed with _)
    public_meta = {k: v for k, v in meta.items() if not k.startswith("_")}
    return {"dataset_id": dataset_id, **public_meta}


@router.get("/{dataset_id}/samples")
async def list_samples(
    dataset_id: str,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=1000),
    class_filter: str | None = Query(default=None),
    root_path: str | None = Query(default=None),
):
    """Return a paginated list of dataset samples with annotations.

    Query parameters:
        offset       — starting index (default 0)
        limit        — max samples to return (default 100, max 1000)
        class_filter — optional class name to filter samples by
        root_path    — optional dataset root path; used to re-inspect on cache miss
                       (e.g. after sidecar restart when in-memory cache is empty)

    Returns HTTP 422 if dataset_id is not in cache and root_path is not provided.
    """
    meta = _datasets_cache.get(dataset_id)
    if meta is None and root_path:
        # Cache miss after restart — re-inspect using the provided root_path.
        # This mirrors POST /datasets/inspect behavior and repopulates the cache
        # so subsequent thumbnail/sample requests also succeed.
        try:
            meta = inspect_dataset(root_path)
            _datasets_cache[dataset_id] = meta
        except Exception as exc:
            return JSONResponse(
                status_code=422,
                content={"error": f"Cache miss and re-inspection failed: {exc}"},
            )
    if meta is None:
        return JSONResponse(
            status_code=422,
            content={
                "error": (
                    f"Dataset '{dataset_id}' not found in cache. "
                    "Call POST /datasets/inspect first or provide root_path query param."
                )
            },
        )

    samples = meta.get("samples", [])
    fmt = meta.get("format", "unknown")

    # Apply class filter for ImageNet (class is stored per sample)
    if class_filter and fmt == "imagenet":
        samples = [s for s in samples if s.get("class_name") == class_filter]

    # Apply class filter for VOC (look at objects within each sample)
    elif class_filter and fmt == "voc":
        filtered = []
        for s in samples:
            if any(
                obj.get("class_name") == class_filter
                for obj in s.get("objects", [])
            ):
                filtered.append(s)
        samples = filtered

    # Apply class filter for COCO (look up annotations by category name)
    elif class_filter and fmt == "coco":
        categories_map = meta.get("_categories_map", {})
        # Build reverse: class_name → category_id
        name_to_cat_id: dict[str, set] = {}
        for cat_id, cat_name in categories_map.items():
            name_to_cat_id.setdefault(cat_name, set()).add(cat_id)
        target_ids = name_to_cat_id.get(class_filter, set())
        ann_by_image = meta.get("_ann_by_image", {})
        filtered = []
        for s in samples:
            image_id = str(s.get("image_id"))
            anns = ann_by_image.get(image_id, [])
            if any(ann.get("category_id") in target_ids for ann in anns):
                filtered.append(s)
        samples = filtered

    # Apply class filter for HuggingFace (class_name stored per sample, like ImageNet)
    elif class_filter and fmt == "huggingface":
        samples = [s for s in samples if s.get("class_name") == class_filter]

    total = len(samples)
    page = samples[offset : offset + limit]

    # Attach annotations for each sample in the page
    result_samples = []
    all_samples = meta.get("samples", [])  # original index for annotation lookup
    for sample in page:
        # Find actual index in original samples list for annotation lookup
        try:
            if fmt == "imagenet":
                idx = all_samples.index(sample)
            elif fmt == "voc":
                idx = all_samples.index(sample)
            elif fmt == "coco":
                # Match by image_id
                image_id = sample.get("image_id")
                idx = next(
                    (i for i, s in enumerate(all_samples) if s.get("image_id") == image_id),
                    -1,
                )
            elif fmt == "huggingface":
                # HF samples already have "index" set by parse_huggingface()
                idx = sample.get("index", -1)
            else:
                idx = -1

            if idx >= 0:
                ann_info = get_sample_annotations(meta, idx)
            else:
                ann_info = {"annotations": []}
        except Exception:
            ann_info = {"annotations": []}

        # Build public sample dict (exclude internal fields)
        public_sample = {k: v for k, v in sample.items() if k != "objects"}
        public_sample["annotations"] = ann_info.get("annotations", [])
        public_sample["index"] = idx
        result_samples.append(public_sample)

    return {
        "dataset_id": dataset_id,
        "format": fmt,
        "total": total,
        "offset": offset,
        "limit": limit,
        "samples": result_samples,
    }


@router.get("/{dataset_id}/samples/{sample_idx}/thumbnail")
async def get_thumbnail(
    dataset_id: str,
    sample_idx: int,
    size: int = Query(default=224, ge=16, le=1024),
):
    """Return a JPEG thumbnail for the dataset sample at index sample_idx.

    Opens the image with Pillow, resizes with Image.thumbnail((size, size),
    LANCZOS) to preserve aspect ratio, and returns JPEG bytes at quality=85.

    Returns HTTP 422 if dataset_id or sample_idx is invalid.
    """
    meta = _datasets_cache.get(dataset_id)
    if meta is None:
        return JSONResponse(
            status_code=422,
            content={
                "error": (
                    f"Dataset '{dataset_id}' not found in cache. "
                    "Call POST /datasets/inspect first."
                )
            },
        )

    samples = meta.get("samples", [])
    if sample_idx < 0 or sample_idx >= len(samples):
        return JSONResponse(
            status_code=422,
            content={
                "error": (
                    f"sample_idx {sample_idx} out of range "
                    f"(dataset has {len(samples)} samples)"
                )
            },
        )

    sample = samples[sample_idx]
    image_path = sample.get("image_path", "")

    # HuggingFace: images are in Arrow files, not on disk
    if not image_path and meta.get("format") == "huggingface":
        try:
            hf_info_dir = meta.get("_hf_info_dir", "")
            if not hf_info_dir:
                return JSONResponse(
                    status_code=422,
                    content={"error": "HuggingFace dataset info directory not found in cache"},
                )

            ds = _load_hf_dataset(hf_info_dir)

            if sample_idx >= len(ds):
                return JSONResponse(
                    status_code=422,
                    content={"error": f"sample_idx {sample_idx} out of range for HF dataset ({len(ds)} samples)"},
                )

            row = ds[sample_idx]

            # Find the image column — check features schema first, then scan values
            img = None
            from PIL import Image

            # Build priority list: Image-typed feature columns first, then common names
            image_cols: list[str] = []
            if hasattr(ds, "features"):
                for fname, ftype in ds.features.items():
                    if "Image" in type(ftype).__name__:
                        image_cols.append(fname)
            # Append common fallback names not already found
            for name in ("image", "img", "pixel_values", "photo", "picture"):
                if name not in image_cols and name in row:
                    image_cols.append(name)

            for col_name in image_cols:
                if col_name not in row:
                    continue
                val = row[col_name]
                if isinstance(val, Image.Image):
                    img = val
                    break
                elif isinstance(val, bytes):
                    img = Image.open(io.BytesIO(val)).convert("RGB")
                    break
                elif isinstance(val, dict) and "bytes" in val:
                    img = Image.open(io.BytesIO(val["bytes"])).convert("RGB")
                    break

            # Last resort: scan all columns for PIL Image instances
            if img is None:
                for col_name, val in row.items():
                    if isinstance(val, Image.Image):
                        img = val
                        break

            if img is None:
                col_names = list(row.keys()) if isinstance(row, dict) else []
                return JSONResponse(
                    status_code=422,
                    content={"error": f"No image column found in HF sample {sample_idx}. Columns: {col_names}"},
                )

            img = img.convert("RGB")
            img.thumbnail((size, size), Image.LANCZOS)
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=85)
            buf.seek(0)
            return Response(content=buf.read(), media_type="image/jpeg")

        except ImportError as exc:
            return JSONResponse(
                status_code=422,
                content={"error": f"datasets library not available: {exc}"},
            )
        except Exception as exc:
            return JSONResponse(
                status_code=422,
                content={"error": f"Failed to load HF thumbnail: {exc}"},
            )

    if not image_path:
        return JSONResponse(
            status_code=422,
            content={"error": f"No image path for sample {sample_idx}"},
        )

    try:
        from PIL import Image

        img = Image.open(image_path).convert("RGB")
        img.thumbnail((size, size), Image.LANCZOS)

        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=85)
        buf.seek(0)

        return Response(content=buf.read(), media_type="image/jpeg")

    except FileNotFoundError:
        return JSONResponse(
            status_code=422,
            content={"error": f"Image file not found: {image_path}"},
        )
    except Exception as exc:
        return JSONResponse(
            status_code=422,
            content={"error": f"Failed to generate thumbnail: {exc}"},
        )
