"""Format-aware dataset metadata extraction for COCO, VOC, and ImageNet formats."""

import io
import json
import os
import xml.etree.ElementTree as ET
from pathlib import Path

# ---------------------------------------------------------------------------
# Image extensions supported across all formats
# ---------------------------------------------------------------------------

_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


# ---------------------------------------------------------------------------
# Format detection
# ---------------------------------------------------------------------------


def detect_format(root_path: str) -> str:
    """Detect dataset annotation format from directory structure.

    Returns one of: "huggingface", "coco", "voc", "imagenet", "unknown".

    Detection order:
    1. HuggingFace — find dataset_info.json with "features" and "builder_name"
                     keys (HF Arrow cache format; must come before COCO since
                     dataset_info.json would otherwise be parsed as a JSON file).
    2. COCO  — find a JSON file with top-level "annotations", "images",
               and "categories" keys.
    3. VOC   — find XML files whose root tag is "annotation" and that
               contain at least one "object" child.
    4. ImageNet — subdirectories each containing image files
                  (class-per-folder style).
    """
    root = Path(root_path)

    # ── HuggingFace cache detection ──────────────────────────────────────────
    # Must come BEFORE COCO — dataset_info.json has different keys than COCO JSON
    for json_file in root.rglob("dataset_info.json"):
        try:
            with open(json_file, encoding="utf-8") as f:
                data = json.load(f)
            if (
                isinstance(data, dict)
                and "features" in data
                and "builder_name" in data
            ):
                return "huggingface"
        except Exception:
            pass

    # ── COCO detection ──────────────────────────────────────────────────────
    for json_file in root.rglob("*.json"):
        try:
            with open(json_file, encoding="utf-8") as f:
                data = json.load(f)
            if (
                isinstance(data, dict)
                and "annotations" in data
                and "images" in data
                and "categories" in data
            ):
                return "coco"
        except Exception:
            pass

    # ── VOC detection ───────────────────────────────────────────────────────
    xml_files = list(root.rglob("*.xml"))
    if xml_files:
        try:
            tree = ET.parse(xml_files[0])
            rt = tree.getroot()
            if rt.tag == "annotation" and rt.find("object") is not None:
                return "voc"
        except Exception:
            pass

    # ── ImageNet detection ──────────────────────────────────────────────────
    subdirs = [d for d in root.iterdir() if d.is_dir()]
    if subdirs:
        images_in_subdirs = any(
            any(
                f.suffix.lower() in _IMAGE_EXTS
                for f in sd.iterdir()
                if f.is_file()
            )
            for sd in subdirs[:5]
        )
        if images_in_subdirs:
            return "imagenet"

    return "unknown"


# ---------------------------------------------------------------------------
# COCO parser
# ---------------------------------------------------------------------------


def parse_coco(root_path: str) -> dict:
    """Parse a COCO-format dataset directory.

    Finds the annotation JSON, builds class/image/annotation indexes, and
    returns unified metadata including a samples list.

    Returns:
        {
            format, annotation_file, sample_count, class_names,
            class_counts, has_segmentation, has_keypoints,
            images_dir, samples (list of image info dicts),
            _categories_map, _ann_by_image (internal indexes for annotation
            lookup without re-loading the JSON)
        }
    """
    root = Path(root_path)

    # Find annotation JSON
    annotation_file = None
    coco = None
    for candidate in root.rglob("*.json"):
        try:
            with open(candidate, encoding="utf-8") as f:
                data = json.load(f)
            if (
                isinstance(data, dict)
                and "annotations" in data
                and "images" in data
                and "categories" in data
            ):
                annotation_file = candidate
                coco = data
                break
        except Exception:
            pass

    if annotation_file is None or coco is None:
        raise ValueError(
            f"No COCO annotation JSON found in '{root_path}'. "
            "Expected a JSON file with top-level 'annotations', 'images', "
            "and 'categories' keys."
        )

    # Build lookup maps
    categories: dict[int, str] = {c["id"]: c["name"] for c in coco.get("categories", [])}
    images: dict[int, dict] = {img["id"]: img for img in coco.get("images", [])}

    # Per-image annotation index
    ann_by_image: dict[int, list] = {}
    for ann in coco.get("annotations", []):
        ann_by_image.setdefault(ann["image_id"], []).append(ann)

    # Per-class annotation counts
    class_counts: dict[str, int] = {name: 0 for name in categories.values()}
    for ann in coco.get("annotations", []):
        cat_name = categories.get(ann.get("category_id", -1))
        if cat_name:
            class_counts[cat_name] = class_counts.get(cat_name, 0) + 1

    # Annotation type detection
    has_segmentation = any(
        ann.get("segmentation") for ann in coco.get("annotations", [])
    )
    has_keypoints = any(
        ann.get("keypoints") for ann in coco.get("annotations", [])
    )

    # Locate images directory
    images_dir = _find_coco_images_dir(root, annotation_file)

    # Build samples list (image info dicts)
    samples = []
    for img in coco.get("images", []):
        samples.append(
            {
                "image_id": img["id"],
                "image_path": str(images_dir / img.get("file_name", "")),
                "width": img.get("width", 0),
                "height": img.get("height", 0),
                "file_name": img.get("file_name", ""),
            }
        )

    return {
        "format": "coco",
        "annotation_file": str(annotation_file),
        "sample_count": len(images),
        "class_names": list(categories.values()),
        "class_counts": class_counts,
        "has_segmentation": has_segmentation,
        "has_keypoints": has_keypoints,
        "images_dir": str(images_dir),
        "samples": samples,
        # Internal indexes (kept for get_sample_annotations)
        "_categories_map": categories,
        "_ann_by_image": {str(k): v for k, v in ann_by_image.items()},
    }


def _find_coco_images_dir(root: Path, annotation_file: Path) -> Path:
    """Locate the images directory for a COCO dataset."""
    candidates = [
        root / "images",
        root / "train2017",
        root / "val2017",
        root / "test2017",
        annotation_file.parent,
        root,
    ]
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return root


# ---------------------------------------------------------------------------
# VOC parser
# ---------------------------------------------------------------------------


def parse_voc(root_path: str) -> dict:
    """Parse a Pascal VOC-format dataset directory.

    Finds XML annotation files and builds metadata.  Bounding boxes are
    normalized to COCO bbox_xywh convention [x, y, w, h] during parsing.

    Returns:
        {
            format, sample_count, class_names, class_counts,
            images_dir, annotations_dir, samples (list of sample dicts)
        }
    """
    root = Path(root_path)

    # Find XML files — prefer root/Annotations/*.xml, fall back to rglob
    annotations_dir_candidate = root / "Annotations"
    if annotations_dir_candidate.is_dir():
        xml_files = sorted(annotations_dir_candidate.glob("*.xml"))
    else:
        xml_files = sorted(root.rglob("*.xml"))

    if not xml_files:
        raise ValueError(
            f"No VOC XML annotation files found in '{root_path}'. "
            "Expected *.xml files with <annotation><object><bndbox> structure."
        )

    # Locate images directory
    images_dir = _find_voc_images_dir(root)

    # Parse all XMLs
    samples = []
    class_counts: dict[str, int] = {}

    for xml_path in xml_files:
        try:
            parsed = _parse_voc_xml(str(xml_path), images_dir)
        except Exception:
            continue  # skip malformed XMLs gracefully

        for obj in parsed.get("objects", []):
            class_name = obj["class_name"]
            class_counts[class_name] = class_counts.get(class_name, 0) + 1

        samples.append(
            {
                "image_path": parsed["image_path"],
                "width": parsed["width"],
                "height": parsed["height"],
                "xml_path": str(xml_path),
                "file_name": parsed["file_name"],
                "objects": parsed["objects"],
            }
        )

    annotations_dir = str(xml_files[0].parent) if xml_files else str(root)

    return {
        "format": "voc",
        "sample_count": len(samples),
        "class_names": sorted(class_counts.keys()),
        "class_counts": class_counts,
        "has_segmentation": False,
        "has_keypoints": False,
        "images_dir": str(images_dir),
        "annotations_dir": annotations_dir,
        "samples": samples,
    }


def _find_voc_images_dir(root: Path) -> Path:
    """Locate the images directory for a VOC dataset."""
    candidates = [
        root / "JPEGImages",
        root / "images",
        root,
    ]
    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return root


def _parse_voc_xml(xml_path: str, images_dir: Path) -> dict:
    """Parse a single VOC annotation XML file.

    Bounding boxes are converted from VOC [xmin, ymin, xmax, ymax] to COCO
    bbox_xywh [x, y, w, h] convention during parsing.
    """
    tree = ET.parse(xml_path)
    root = tree.getroot()

    # Image dimensions
    size = root.find("size")
    width = int(size.findtext("width", "0")) if size is not None else 0
    height = int(size.findtext("height", "0")) if size is not None else 0
    file_name = root.findtext("filename", "")

    # Try to find the image file
    image_path = _locate_voc_image(file_name, images_dir, Path(xml_path).parent)

    objects = []
    for obj in root.findall("object"):
        class_name = obj.findtext("name", "")
        bndbox = obj.find("bndbox")
        if bndbox is not None:
            xmin = float(bndbox.findtext("xmin", "0"))
            ymin = float(bndbox.findtext("ymin", "0"))
            xmax = float(bndbox.findtext("xmax", "0"))
            ymax = float(bndbox.findtext("ymax", "0"))
            # Convert VOC [xmin,ymin,xmax,ymax] → COCO [x,y,w,h]
            bbox_xywh = [xmin, ymin, xmax - xmin, ymax - ymin]
            objects.append(
                {
                    "class_name": class_name,
                    "class_id": None,  # VOC doesn't define numeric IDs
                    "bbox_xywh": bbox_xywh,
                    "difficult": obj.findtext("difficult", "0") == "1",
                }
            )

    return {
        "file_name": file_name,
        "image_path": image_path,
        "width": width,
        "height": height,
        "objects": objects,
    }


def _locate_voc_image(file_name: str, images_dir: Path, xml_dir: Path) -> str:
    """Try to find the image file for a VOC annotation."""
    if not file_name:
        return ""

    candidates = [
        images_dir / file_name,
        xml_dir.parent / "JPEGImages" / file_name,
        xml_dir.parent / "images" / file_name,
        xml_dir / file_name,
    ]
    for candidate in candidates:
        if candidate.exists():
            return str(candidate)

    # Fall back: search by stem name in images_dir
    stem = Path(file_name).stem
    for ext in _IMAGE_EXTS:
        candidate = images_dir / (stem + ext)
        if candidate.exists():
            return str(candidate)

    return str(images_dir / file_name)


# ---------------------------------------------------------------------------
# ImageNet parser
# ---------------------------------------------------------------------------


def parse_imagenet(root_path: str) -> dict:
    """Parse an ImageNet-style folder-per-class dataset.

    Each subdirectory of root is treated as a class.  Only subdirectories
    containing image files are counted.

    Returns:
        {
            format, sample_count, class_names, class_counts,
            images_dir, samples (list of sample dicts)
        }
    """
    root = Path(root_path)

    class_counts: dict[str, int] = {}
    samples: list[dict] = []

    for entry in sorted(root.iterdir()):
        if not entry.is_dir():
            continue
        class_name = entry.name
        class_images = sorted(
            f for f in entry.iterdir()
            if f.is_file() and f.suffix.lower() in _IMAGE_EXTS
        )
        if not class_images:
            continue
        class_counts[class_name] = len(class_images)
        for img_path in class_images:
            samples.append(
                {
                    "image_path": str(img_path),
                    "class_name": class_name,
                    "file_name": img_path.name,
                }
            )

    return {
        "format": "imagenet",
        "sample_count": len(samples),
        "class_names": list(class_counts.keys()),
        "class_counts": class_counts,
        "has_segmentation": False,
        "has_keypoints": False,
        "images_dir": str(root),
        "samples": samples,
    }


# ---------------------------------------------------------------------------
# HuggingFace parser
# ---------------------------------------------------------------------------


def parse_huggingface(root_path: str) -> dict:
    """Parse a HuggingFace datasets cache directory.

    Reads dataset_info.json for metadata (features, splits, sample counts).
    Images are stored as binary blobs in Arrow files — they are NOT individual
    files on disk. The `datasets` library is used to access sample data.

    Returns:
        {
            format, sample_count, class_names, class_counts,
            has_segmentation, has_keypoints,
            samples (list of sample dicts with positional indices),
            _hf_root (internal: root path for Arrow loading)
        }
    """
    root = Path(root_path)

    # Find dataset_info.json
    info_file = None
    info_data = None
    for candidate in root.rglob("dataset_info.json"):
        try:
            with open(candidate, encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and "features" in data:
                info_file = candidate
                info_data = data
                break
        except Exception:
            pass

    if info_file is None or info_data is None:
        raise ValueError(
            f"No HuggingFace dataset_info.json found in '{root_path}'."
        )

    # Extract class names from features
    class_names: list[str] = []
    features = info_data.get("features", {})
    # HF ClassLabel features have a "names" list
    for feat_name, feat_val in features.items():
        if isinstance(feat_val, dict):
            names = feat_val.get("names")
            if isinstance(names, list) and names:
                class_names = names
                break
            # Nested: e.g. features.label.names or features.objects.feature.category.names
            if "feature" in feat_val:
                sub = feat_val["feature"]
                if isinstance(sub, dict):
                    for sub_key, sub_val in sub.items():
                        if isinstance(sub_val, dict) and "names" in sub_val:
                            class_names = sub_val["names"]
                            break

    # Extract sample count from splits
    sample_count = 0
    splits_info = info_data.get("splits", {})
    if isinstance(splits_info, dict):
        for split_name, split_data in splits_info.items():
            if isinstance(split_data, dict):
                sample_count += split_data.get("num_examples", 0)
                sample_count += split_data.get("num_bytes", 0) if sample_count == 0 else 0
            elif isinstance(split_data, (int, float)):
                sample_count += int(split_data)

    # Build class counts (equal distribution placeholder since we can't scan Arrow without loading)
    class_counts = {name: 0 for name in class_names}

    # Try to load the actual dataset to get real samples
    samples: list[dict] = []
    try:
        import datasets as hf_datasets

        # Find Arrow files to determine which split to load
        arrow_files = list(root.rglob("*.arrow"))
        parquet_files = list(root.rglob("*.parquet"))

        if arrow_files or parquet_files:
            # Load Arrow files directly — HF cache dirs lack state.json
            # so load_from_disk() fails. Use Dataset.from_file() instead.
            if arrow_files:
                ds = hf_datasets.Dataset.from_file(str(arrow_files[0]))
            else:
                # Parquet: use load_dataset with data_files (from_parquet doesn't exist)
                ds = hf_datasets.load_dataset(
                    "parquet", data_files=str(parquet_files[0]), split="train"
                )

            sample_count = len(ds)

            # Build samples list — store indices for thumbnail serving
            # Cap at 10000 to avoid memory issues with very large datasets
            max_samples = min(len(ds), 10000)
            for i in range(max_samples):
                sample_dict: dict = {"index": i, "file_name": f"sample_{i}"}
                # Try to extract class label
                try:
                    row = ds[i]
                    if "label" in row:
                        label = row["label"]
                        if isinstance(label, int) and class_names and label < len(class_names):
                            sample_dict["class_name"] = class_names[label]
                            class_counts[class_names[label]] = class_counts.get(class_names[label], 0) + 1
                        elif isinstance(label, str):
                            sample_dict["class_name"] = label
                            class_counts[label] = class_counts.get(label, 0) + 1
                    elif "labels" in row:
                        labels = row["labels"]
                        if isinstance(labels, list) and labels:
                            first_label = labels[0]
                            if isinstance(first_label, int) and class_names and first_label < len(class_names):
                                sample_dict["class_name"] = class_names[first_label]
                except Exception:
                    pass

                sample_dict["width"] = 0
                sample_dict["height"] = 0
                # Store image_path as empty — images served from Arrow via datasets lib
                sample_dict["image_path"] = ""
                samples.append(sample_dict)

    except Exception:
        # Fallback: create placeholder samples from split counts
        for i in range(min(sample_count, 10000)):
            samples.append({
                "index": i,
                "file_name": f"sample_{i}",
                "image_path": "",
                "width": 0,
                "height": 0,
            })

    # Check for annotation types in features
    has_bbox = False
    has_segmentation = False
    has_keypoints = False
    for feat_name, feat_val in features.items():
        if feat_name in ("objects", "annotations"):
            if isinstance(feat_val, dict):
                sub_features = feat_val.get("feature", feat_val)
                if isinstance(sub_features, dict):
                    if "bbox" in sub_features or "bboxes" in sub_features:
                        has_bbox = True
                    if "segmentation" in sub_features or "mask" in sub_features or "masks" in sub_features:
                        has_segmentation = True
                    if "keypoints" in sub_features:
                        has_keypoints = True

    return {
        "format": "huggingface",
        "sample_count": sample_count,
        "class_names": class_names,
        "class_counts": class_counts,
        "has_segmentation": has_segmentation,
        "has_keypoints": has_keypoints,
        "samples": samples,
        "_hf_root": str(root),
        "_hf_info_dir": str(info_file.parent),
    }


# ---------------------------------------------------------------------------
# Unified entry point
# ---------------------------------------------------------------------------


def inspect_dataset(root_path: str) -> dict:
    """Inspect a dataset directory and return unified metadata.

    Detects format (COCO / VOC / ImageNet) then dispatches to the
    appropriate parser.  Returns a unified dict with at minimum:
        format, sample_count, class_names, class_counts

    Raises ValueError on failure.
    """
    if not os.path.isdir(root_path):
        raise ValueError(f"Path is not a directory: {root_path}")

    try:
        fmt = detect_format(root_path)
        if fmt == "coco":
            return parse_coco(root_path)
        elif fmt == "voc":
            return parse_voc(root_path)
        elif fmt == "imagenet":
            return parse_imagenet(root_path)
        elif fmt == "huggingface":
            return parse_huggingface(root_path)
        else:
            raise ValueError(
                f"Could not detect a supported dataset format in '{root_path}'. "
                "Supported formats: COCO (JSON annotations), VOC (XML annotations), "
                "ImageNet (class-per-folder images), HuggingFace (Arrow cache)."
            )
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(
            f"Unexpected error inspecting dataset '{root_path}': {exc}"
        ) from exc


# ---------------------------------------------------------------------------
# Per-sample annotation lookup
# ---------------------------------------------------------------------------


def get_sample_annotations(dataset_meta: dict, sample_idx: int) -> dict:
    """Return unified annotations for a single dataset sample.

    Normalizes all formats to a unified shape:
        {
            image_path, width, height,
            annotations: [
                {id, class_name, class_id, bbox_xywh, polygon,
                 keypoints, segmentation_type}
            ]
        }

    COCO:      bbox_xywh stays as-is [x,y,w,h]; polygon extracted from
               segmentation list; keypoints as [{x,y,v}] triples.
               RLE segmentation (iscrowd=1) is skipped with a warning.
    VOC:       bbox_xywh already converted at parse time [x,y,w,h].
    ImageNet:  No bounding boxes — only class label returned.

    Raises IndexError if sample_idx is out of range.
    """
    fmt = dataset_meta.get("format", "unknown")
    samples = dataset_meta.get("samples", [])

    if sample_idx < 0 or sample_idx >= len(samples):
        raise IndexError(
            f"sample_idx {sample_idx} out of range (dataset has {len(samples)} samples)"
        )

    sample = samples[sample_idx]

    # ── COCO ────────────────────────────────────────────────────────────────
    if fmt == "coco":
        image_id = sample.get("image_id")
        ann_by_image: dict = dataset_meta.get("_ann_by_image", {})
        categories_map: dict = dataset_meta.get("_categories_map", {})

        raw_anns = ann_by_image.get(str(image_id), [])
        annotations = []
        for i, ann in enumerate(raw_anns):
            cat_id = ann.get("category_id")
            class_name = categories_map.get(cat_id, f"class_{cat_id}")

            # Segmentation
            seg = ann.get("segmentation")
            polygon = None
            seg_type = None
            if isinstance(seg, list) and seg:
                # Polygon format: list of coordinate lists [[x,y,x,y,...], ...]
                # Convert to [[x,y], ...] pairs
                try:
                    flat = seg[0]  # Use first polygon
                    if isinstance(flat, list):
                        polygon = [[flat[j], flat[j + 1]] for j in range(0, len(flat) - 1, 2)]
                        seg_type = "polygon"
                except Exception:
                    pass
            elif isinstance(seg, dict):
                # RLE format — skip, log warning
                import warnings
                warnings.warn(
                    f"Skipping RLE-encoded segmentation for annotation id={ann.get('id')} "
                    "(iscrowd=1). Install pycocotools for RLE mask decoding.",
                    stacklevel=2,
                )
                seg_type = "rle"

            # Keypoints
            keypoints = None
            raw_kps = ann.get("keypoints")
            if raw_kps and len(raw_kps) >= 3:
                keypoints = [
                    {"x": raw_kps[j], "y": raw_kps[j + 1], "v": raw_kps[j + 2]}
                    for j in range(0, len(raw_kps) - 2, 3)
                ]

            annotations.append(
                {
                    "id": ann.get("id", i),
                    "class_name": class_name,
                    "class_id": cat_id,
                    "bbox_xywh": ann.get("bbox"),  # COCO is already [x,y,w,h]
                    "polygon": polygon,
                    "keypoints": keypoints,
                    "segmentation_type": seg_type,
                }
            )

        return {
            "image_path": sample.get("image_path", ""),
            "width": sample.get("width", 0),
            "height": sample.get("height", 0),
            "annotations": annotations,
        }

    # ── VOC ─────────────────────────────────────────────────────────────────
    elif fmt == "voc":
        objects = sample.get("objects", [])
        annotations = []
        for i, obj in enumerate(objects):
            annotations.append(
                {
                    "id": i,
                    "class_name": obj.get("class_name", ""),
                    "class_id": obj.get("class_id"),
                    "bbox_xywh": obj.get("bbox_xywh"),  # Already [x,y,w,h]
                    "polygon": None,
                    "keypoints": None,
                    "segmentation_type": None,
                }
            )

        return {
            "image_path": sample.get("image_path", ""),
            "width": sample.get("width", 0),
            "height": sample.get("height", 0),
            "annotations": annotations,
        }

    # ── ImageNet ─────────────────────────────────────────────────────────────
    elif fmt == "imagenet":
        class_name = sample.get("class_name", "")
        return {
            "image_path": sample.get("image_path", ""),
            "width": 0,
            "height": 0,
            "annotations": [
                {
                    "id": 0,
                    "class_name": class_name,
                    "class_id": None,
                    "bbox_xywh": None,
                    "polygon": None,
                    "keypoints": None,
                    "segmentation_type": None,
                }
            ],
        }

    else:
        raise ValueError(f"Unsupported dataset format for annotation lookup: {fmt}")


# ---------------------------------------------------------------------------
# Self-test
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    public_fns = [
        "detect_format",
        "inspect_dataset",
        "parse_coco",
        "parse_voc",
        "parse_imagenet",
        "get_sample_annotations",
    ]
    print("dataset_inspector public functions:")
    for fn in public_fns:
        obj = globals().get(fn)
        print(f"  {fn}: {obj}")
    print("Module loaded successfully.")
