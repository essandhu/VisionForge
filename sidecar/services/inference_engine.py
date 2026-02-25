"""Format-agnostic inference engine for VisionForge benchmark runs.

Runs model forward passes batch-by-batch over a dataset, accumulates metrics
via torchmetrics, checks a cancel token between batches, and posts SSE
progress events through an asyncio.Queue.

Supports:
  Model formats:  pytorch-torchscript, pytorch-state-dict, onnx, safetensors (guarded)
  Dataset formats: imagenet, coco, voc, huggingface
  Tasks:           classification, detection
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
import warnings
from pathlib import Path
from typing import Any

import psutil
import torch
import torch.nn as nn

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Internal dataset cache reference (same cache used by dataset_inspector)
# ---------------------------------------------------------------------------

def _get_dataset_cache() -> dict:
    """Import the router-level dataset cache lazily to avoid circular imports."""
    try:
        from sidecar.routers.datasets import _datasets_cache  # noqa: PLC0415
        return _datasets_cache
    except (ImportError, AttributeError):
        return {}


# ---------------------------------------------------------------------------
# Model loading
# ---------------------------------------------------------------------------


def _load_model_for_inference(
    model_path: str,
    model_format: str,
    device: str,
) -> Any:
    """Load a model from disk and return an inference-ready object.

    Returns:
      - TorchScript: torch.jit.ScriptModule in eval mode
      - PyTorch state dict: a simple nn.Module wrapper (outputs may vary — warns)
      - ONNX: onnxruntime.InferenceSession
      - SafeTensors: raises ValueError (architecture class required)

    Raises ValueError with a descriptive message on any load failure.
    """
    try:
        if model_format == "pytorch-torchscript":
            model = torch.jit.load(model_path, map_location=device)
            model.eval()
            return model

        elif model_format == "pytorch-state-dict":
            warnings.warn(
                "Loading a PyTorch state dict without an architecture class. "
                "The model will return raw state dict tensors, which may produce "
                "unexpected output shapes. Consider using a TorchScript (.pt) model.",
                stacklevel=2,
            )
            state_dict = torch.load(model_path, map_location=device, weights_only=True)

            # Wrap state dict in a passthrough module that returns first tensor value
            class _StateDictWrapper(nn.Module):
                def __init__(self, sd: dict) -> None:
                    super().__init__()
                    # Register tensors as buffers so .to(device) works
                    for k, v in sd.items():
                        if isinstance(v, torch.Tensor):
                            safe_key = k.replace(".", "_")
                            self.register_buffer(safe_key, v)
                    self._sd = sd

                def forward(self, x: torch.Tensor) -> torch.Tensor:  # type: ignore[override]
                    # Cannot run a real forward pass without architecture.
                    # Return a zero tensor with shape matching typical classifier output.
                    logger.warning(
                        "State-dict wrapper: cannot run real inference without "
                        "architecture class. Returning zero tensor."
                    )
                    return torch.zeros(x.shape[0], 1, device=x.device)

            wrapper = _StateDictWrapper(state_dict)
            wrapper.eval()
            return wrapper

        elif model_format == "onnx":
            import onnxruntime as ort

            providers: list[str]
            if device == "cuda":
                providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
            else:
                providers = ["CPUExecutionProvider"]

            session = ort.InferenceSession(model_path, providers=providers)
            return session

        elif model_format == "safetensors":
            raise ValueError(
                "SafeTensors inference not supported — architecture class required. "
                "Load a .pt or .pth (TorchScript) or .onnx model instead."
            )

        else:
            raise ValueError(
                f"Unknown model format: '{model_format}'. "
                "Supported formats: pytorch-torchscript, pytorch-state-dict, onnx, safetensors."
            )

    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(
            f"Failed to load model '{model_path}' (format={model_format}): {exc}"
        ) from exc


# ---------------------------------------------------------------------------
# Input size inference
# ---------------------------------------------------------------------------


def _infer_input_size(model_path: str, model_format: str) -> tuple[int, int]:
    """Try to detect model expected input size from model metadata.

    Returns (height, width) tuple. Defaults to (224, 224) if detection fails.
    """
    default_size = (224, 224)

    try:
        if model_format == "pytorch-torchscript":
            try:
                model = torch.jit.load(model_path, map_location="cpu")
                # Try reading input shape from graph
                graph = model.graph
                inputs = list(graph.inputs())
                # Skip self parameter (index 0)
                for inp in inputs[1:]:
                    tp = inp.type()
                    if hasattr(tp, "sizes"):
                        sizes = tp.sizes()
                        if sizes and len(sizes) == 4:
                            # NCHW format: [batch, channels, height, width]
                            h, w = sizes[2], sizes[3]
                            if h and w and h > 0 and w > 0:
                                return (int(h), int(w))
            except Exception:
                pass

        elif model_format == "onnx":
            try:
                import onnxruntime as ort
                session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
                inputs = session.get_inputs()
                if inputs:
                    shape = inputs[0].shape
                    # NCHW: [batch, channels, height, width]
                    if len(shape) == 4:
                        h, w = shape[2], shape[3]
                        if isinstance(h, int) and isinstance(w, int) and h > 0 and w > 0:
                            return (int(h), int(w))
            except Exception:
                pass

    except Exception:
        pass

    return default_size


# ---------------------------------------------------------------------------
# Dataset loader builders
# ---------------------------------------------------------------------------


def _collate_detection(batch: list) -> tuple[torch.Tensor, list[dict]]:
    """Custom collate function for detection tasks.

    Returns (stacked_images, list_of_target_dicts).
    Each target dict has keys: boxes (Tensor[N, 4]), labels (Tensor[N]).
    """
    images = []
    targets = []
    for img, target in batch:
        images.append(img)
        targets.append(target)
    return torch.stack(images, dim=0), targets


class _CocoVocDataset(torch.utils.data.Dataset):  # type: ignore[misc]
    """Torch Dataset wrapping COCO or VOC samples from the inspector cache."""

    def __init__(
        self,
        samples: list[dict],
        transform: Any,
        task_type: str,
        dataset_format: str,
        class_names: list[str],
    ) -> None:
        self._samples = samples
        self._transform = transform
        self._task_type = task_type
        self._dataset_format = dataset_format
        self._class_to_idx: dict[str, int] = {
            name: idx for idx, name in enumerate(class_names)
        }

    def __len__(self) -> int:
        return len(self._samples)

    def __getitem__(self, idx: int) -> tuple[torch.Tensor, Any]:
        from PIL import Image

        sample = self._samples[idx]
        image_path = sample.get("image_path", "")

        # Load image with fallback for missing files
        try:
            img = Image.open(image_path).convert("RGB")
        except Exception:
            img = Image.new("RGB", (224, 224), color=0)

        image_tensor = self._transform(img)

        if self._task_type == "classification":
            # For COCO/VOC used as classification: take the first object's class
            if self._dataset_format == "coco":
                objects = sample.get("annotations", [])
                class_name = objects[0]["class_name"] if objects else ""
            else:  # voc
                objects = sample.get("objects", [])
                class_name = objects[0]["class_name"] if objects else ""
            label = self._class_to_idx.get(class_name, 0)
            return image_tensor, torch.tensor(label, dtype=torch.long)

        else:
            # Detection: build target dict with boxes and labels in xyxy format
            if self._dataset_format == "coco":
                objects = sample.get("annotations", [])
                bboxes = []
                labels = []
                for ann in objects:
                    bbox = ann.get("bbox_xywh")  # [x, y, w, h]
                    if bbox and len(bbox) == 4:
                        x, y, w, h = bbox
                        bboxes.append([x, y, x + w, y + h])  # convert to xyxy
                        class_name = ann.get("class_name", "")
                        labels.append(self._class_to_idx.get(class_name, 0))
            else:  # voc
                objects = sample.get("objects", [])
                bboxes = []
                labels = []
                for obj in objects:
                    bbox = obj.get("bbox_xywh")  # [x, y, w, h]
                    if bbox and len(bbox) == 4:
                        x, y, w, h = bbox
                        bboxes.append([x, y, x + w, y + h])  # convert to xyxy
                        class_name = obj.get("class_name", "")
                        labels.append(self._class_to_idx.get(class_name, 0))

            if bboxes:
                boxes_tensor = torch.tensor(bboxes, dtype=torch.float32)
                labels_tensor = torch.tensor(labels, dtype=torch.long)
            else:
                boxes_tensor = torch.zeros((0, 4), dtype=torch.float32)
                labels_tensor = torch.zeros(0, dtype=torch.long)

            target = {"boxes": boxes_tensor, "labels": labels_tensor}
            return image_tensor, target


class _HuggingFaceDataset(torch.utils.data.Dataset):  # type: ignore[misc]
    """Torch Dataset wrapping a HuggingFace Arrow dataset."""

    def __init__(
        self,
        hf_dataset: Any,
        transform: Any,
        class_names: list[str],
    ) -> None:
        self._ds = hf_dataset
        self._transform = transform
        self._class_names = class_names

    def __len__(self) -> int:
        return len(self._ds)

    def __getitem__(self, idx: int) -> tuple[torch.Tensor, torch.Tensor]:
        from PIL import Image

        row = self._ds[idx]

        # Extract image — could be PIL.Image, bytes, or dict
        img_val = row.get("image") or row.get("img")
        if img_val is None:
            img = Image.new("RGB", (224, 224), color=0)
        elif isinstance(img_val, Image.Image):
            img = img_val.convert("RGB")
        elif isinstance(img_val, bytes):
            import io
            img = Image.open(io.BytesIO(img_val)).convert("RGB")
        elif isinstance(img_val, dict) and "bytes" in img_val:
            import io
            img = Image.open(io.BytesIO(img_val["bytes"])).convert("RGB")
        else:
            img = Image.new("RGB", (224, 224), color=0)

        image_tensor = self._transform(img)

        # Extract label
        label_val = row.get("label") or row.get("labels")
        if isinstance(label_val, list) and label_val:
            label_val = label_val[0]
        if isinstance(label_val, int):
            label = label_val
        else:
            label = 0

        return image_tensor, torch.tensor(label, dtype=torch.long)


def _build_dataset_loader(
    dataset_id: str,
    dataset_root_path: str,
    dataset_format: str,
    task_type: str,
    batch_size: int,
    class_names: list[str],
    input_size: tuple[int, int] = (224, 224),
) -> torch.utils.data.DataLoader:
    """Build a DataLoader for the given dataset format and task type.

    All loaders return batches of (image_tensor, targets).
    For classification: targets are class index tensors [B].
    For detection: targets are list[dict] with 'boxes' and 'labels' keys.

    Args:
        dataset_id:        Sidecar dataset ID (for cache lookup).
        dataset_root_path: Root directory of the dataset.
        dataset_format:    One of 'imagenet', 'coco', 'voc', 'huggingface'.
        task_type:         'classification' or 'detection'.
        batch_size:        Number of samples per batch.
        class_names:       Ordered list of class name strings.
        input_size:        (height, width) to resize/crop images to.
    """
    import torchvision.transforms as T

    h, w = input_size
    transform = T.Compose([
        T.Resize(256),
        T.CenterCrop(h),
        T.ToTensor(),
        T.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    if dataset_format == "imagenet":
        import torchvision.datasets as D

        # Only pass subdirectories that contain image files as classes.
        # Directories like ann/ (annotation dirs) contain no images and cause
        # ImageFolder to raise "Found no valid file for the classes <name>".
        root_p = Path(dataset_root_path)
        _IMAGE_EXTS_SET = {".jpg", ".jpeg", ".png", ".bmp", ".webp", ".ppm",
                           ".pgm", ".tif", ".tiff"}
        class_dirs = sorted(
            d.name for d in root_p.iterdir()
            if d.is_dir() and any(
                f.suffix.lower() in _IMAGE_EXTS_SET for f in d.iterdir() if f.is_file()
            )
        )

        # Subclass ImageFolder to override find_classes() with the filtered list.
        # This prevents ImageFolder from scanning annotation dirs (e.g. ann/) and
        # raising "Found no valid file for the classes ann" during __init__.
        class _FilteredImageFolder(D.ImageFolder):
            def find_classes(self, directory: str) -> tuple[list[str], dict[str, int]]:  # type: ignore[override]
                classes = class_dirs
                class_to_idx = {c: i for i, c in enumerate(classes)}
                return classes, class_to_idx

        dataset = _FilteredImageFolder(root=dataset_root_path, transform=transform)
        collate_fn = None

    elif dataset_format in ("coco", "voc"):
        # Try to get samples from the inspector cache first
        cache = _get_dataset_cache()
        cached = cache.get(dataset_id, {})
        samples = cached.get("samples", [])

        if not samples:
            # Fall back to fresh inspection
            if dataset_format == "coco":
                from sidecar.services.dataset_inspector import parse_coco
                meta = parse_coco(dataset_root_path)
            else:
                from sidecar.services.dataset_inspector import parse_voc
                meta = parse_voc(dataset_root_path)
            samples = meta.get("samples", [])

        dataset = _CocoVocDataset(
            samples=samples,
            transform=transform,
            task_type=task_type,
            dataset_format=dataset_format,
            class_names=class_names,
        )
        collate_fn = _collate_detection if task_type == "detection" else None

    elif dataset_format == "huggingface":
        import datasets as hf_datasets

        # Find the dataset directory with Arrow/Parquet files
        root = Path(dataset_root_path)
        arrow_files = list(root.rglob("*.arrow"))
        parquet_files = list(root.rglob("*.parquet"))

        if arrow_files:
            hf_ds = hf_datasets.Dataset.from_file(str(arrow_files[0]))
        elif parquet_files:
            hf_ds = hf_datasets.load_dataset(
                "parquet", data_files=str(parquet_files[0]), split="train"
            )
        else:
            # Try load_from_disk as fallback
            hf_ds = hf_datasets.load_from_disk(dataset_root_path)

        dataset = _HuggingFaceDataset(
            hf_dataset=hf_ds,
            transform=transform,
            class_names=class_names,
        )
        collate_fn = None

    else:
        raise ValueError(
            f"Unsupported dataset format: '{dataset_format}'. "
            "Supported: imagenet, coco, voc, huggingface."
        )

    loader: torch.utils.data.DataLoader = torch.utils.data.DataLoader(
        dataset,
        batch_size=batch_size,
        shuffle=False,
        num_workers=0,
        drop_last=False,
        collate_fn=collate_fn,
    )
    return loader


# ---------------------------------------------------------------------------
# Hardware monitoring
# ---------------------------------------------------------------------------


def _get_gpu_memory_mb() -> dict:
    """Return GPU VRAM allocation stats in MB (CUDA only).

    Returns {'allocated_mb': float, 'peak_mb': float}. Both zero on CPU.
    """
    if torch.cuda.is_available():
        return {
            "allocated_mb": torch.cuda.memory_allocated() / 1024 ** 2,
            "peak_mb": torch.cuda.max_memory_allocated() / 1024 ** 2,
        }
    return {"allocated_mb": 0.0, "peak_mb": 0.0}


def _get_cpu_percent() -> float:
    """Return non-blocking CPU percent (uses psutil's cached last interval)."""
    return psutil.cpu_percent(interval=None)


def _get_ram_mb() -> float:
    """Return system RAM currently used in MB."""
    return psutil.virtual_memory().used / 1024 ** 2


# ---------------------------------------------------------------------------
# Metrics builders
# ---------------------------------------------------------------------------


def _build_metrics(task_type: str, num_classes: int, device: str) -> Any:
    """Build torchmetrics metric objects for the given task type.

    Classification: returns MetricCollection on the given device.
    Detection: returns dict with 'map_metric' and 'iou_metric' keys.

    Args:
        task_type:   'classification' or 'detection'.
        num_classes: Number of output classes.
        device:      Torch device string ('cpu', 'cuda', 'mps').
    """
    if task_type == "classification":
        from torchmetrics import MetricCollection
        from torchmetrics.classification import (
            MulticlassAccuracy,
            MulticlassConfusionMatrix,
            MulticlassF1Score,
            MulticlassPrecision,
            MulticlassRecall,
        )

        collection = MetricCollection({
            "accuracy": MulticlassAccuracy(num_classes=num_classes, average="macro"),
            "precision": MulticlassPrecision(num_classes=num_classes, average="macro"),
            "recall": MulticlassRecall(num_classes=num_classes, average="macro"),
            "f1": MulticlassF1Score(num_classes=num_classes, average="macro"),
            "per_class_precision": MulticlassPrecision(num_classes=num_classes, average=None),
            "per_class_recall": MulticlassRecall(num_classes=num_classes, average=None),
            "per_class_f1": MulticlassF1Score(num_classes=num_classes, average=None),
            "confusion_matrix": MulticlassConfusionMatrix(num_classes=num_classes),
        }).to(device)
        return collection

    elif task_type == "detection":
        from torchmetrics.detection import MeanAveragePrecision

        map_metric = MeanAveragePrecision(
            box_format="xyxy",
            iou_type="bbox",
        )

        iou_metric = None
        try:
            from torchmetrics.detection import IntersectionOverUnion
            iou_metric = IntersectionOverUnion(iou_threshold=0.5)
        except (ImportError, AttributeError):
            logger.warning(
                "IntersectionOverUnion not available in this torchmetrics version. "
                "mean_iou will be computed from MeanAveragePrecision result dict."
            )

        return {
            "map_metric": map_metric,
            "iou_metric": iou_metric,
        }

    else:
        raise ValueError(f"Unknown task_type: '{task_type}'. Expected 'classification' or 'detection'.")


# ---------------------------------------------------------------------------
# Output postprocessing
# ---------------------------------------------------------------------------


def _postprocess_output(
    output: Any,
    task_type: str,
    model_format: str,
) -> Any:
    """Normalize raw model output to the format expected by torchmetrics.

    Classification:
      - Returns Tensor[B, num_classes] of probabilities (applies softmax if needed).
    Detection:
      - Returns list[dict] with 'boxes' (Tensor[N,4]), 'scores' (Tensor[N]),
        'labels' (Tensor[N]) — one dict per image.
    """
    if task_type == "classification":
        # ONNX returns list of numpy arrays
        if isinstance(output, list) and len(output) > 0:
            import numpy as np
            arr = output[0]
            if isinstance(arr, np.ndarray):
                output = torch.from_numpy(arr)

        if not isinstance(output, torch.Tensor):
            try:
                output = torch.tensor(output, dtype=torch.float32)
            except Exception:
                output = torch.zeros(1, 1)

        # Ensure 2D [B, C]
        if output.dim() == 1:
            output = output.unsqueeze(0)

        # Apply softmax if not already probabilities (heuristic: any value > 1 suggests logits)
        if output.max().item() > 1.0 or output.min().item() < 0.0:
            output = torch.softmax(output.float(), dim=-1)

        return output.float()

    elif task_type == "detection":
        # If already list[dict] (torchvision detection model format)
        if isinstance(output, (list, tuple)) and len(output) > 0:
            first = output[0]
            if isinstance(first, dict) and "boxes" in first:
                # Already in the expected format
                result = []
                for item in output:
                    boxes = item.get("boxes", torch.zeros((0, 4)))
                    scores = item.get("scores", torch.ones(len(boxes)))
                    labels = item.get("labels", torch.zeros(len(boxes), dtype=torch.long))
                    if not isinstance(boxes, torch.Tensor):
                        boxes = torch.tensor(boxes, dtype=torch.float32)
                    if not isinstance(scores, torch.Tensor):
                        scores = torch.tensor(scores, dtype=torch.float32)
                    if not isinstance(labels, torch.Tensor):
                        labels = torch.tensor(labels, dtype=torch.long)
                    result.append({"boxes": boxes, "scores": scores, "labels": labels})
                return result

            # ONNX: output is list of numpy arrays
            import numpy as np
            converted = []
            for arr in output:
                if isinstance(arr, np.ndarray):
                    converted.append(torch.from_numpy(arr))
                else:
                    converted.append(arr)

            # If ONNX output looks like [B, N, 5+C] or [B, N, 6]
            # Attempt heuristic parsing: [x1, y1, x2, y2, score, class_id]
            if converted and isinstance(converted[0], torch.Tensor):
                tensor = converted[0]
                if tensor.dim() == 3 and tensor.shape[-1] >= 6:
                    batch_results = []
                    for b in range(tensor.shape[0]):
                        detections = tensor[b]  # [N, 6+]
                        boxes = detections[:, :4]
                        scores = detections[:, 4]
                        labels = detections[:, 5].long()
                        batch_results.append({
                            "boxes": boxes,
                            "scores": scores,
                            "labels": labels,
                        })
                    return batch_results

        # Fallback: wrap raw tensor output as a single-image result
        if isinstance(output, torch.Tensor):
            return [{"boxes": torch.zeros((0, 4)), "scores": torch.zeros(0), "labels": torch.zeros(0, dtype=torch.long)}]

        return [{"boxes": torch.zeros((0, 4)), "scores": torch.zeros(0), "labels": torch.zeros(0, dtype=torch.long)}]

    return output


# ---------------------------------------------------------------------------
# Main inference worker
# ---------------------------------------------------------------------------


def run_inference(
    run_id: str,
    model_path: str,
    model_format: str,
    dataset_id: str,
    dataset_root_path: str,
    dataset_format: str,
    task_type: str,
    batch_size: int,
    device: str,
    class_names: list[str],
    cancel_event: threading.Event,
    loop: asyncio.AbstractEventLoop,
    queue: asyncio.Queue,
) -> None:
    """Inference worker — runs in a daemon thread, posts SSE events to queue.

    Called from sidecar/routers/runs.py in a daemon thread.
    All SSE events are posted via asyncio.run_coroutine_threadsafe().

    Events posted to queue:
      {"type": "heartbeat", "run_id": ..., "timestamp": ...}
      {"type": "progress", "run_id": ..., "batches_done": ..., ...}
      {"type": "complete", "run_id": ..., "metrics": ..., ...}
      {"type": "error", "run_id": ..., "error": ...}
    """
    heartbeat_timer: threading.Timer | None = None

    def _post_event(event: dict) -> None:
        """Post an event to the asyncio queue from the inference thread."""
        try:
            asyncio.run_coroutine_threadsafe(queue.put(event), loop)
        except Exception as exc:
            logger.warning("Failed to post SSE event: %s", exc)

    def _send_heartbeat() -> None:
        """Post a heartbeat event and reschedule every 15 seconds."""
        nonlocal heartbeat_timer
        _post_event({
            "type": "heartbeat",
            "run_id": run_id,
            "timestamp": time.time(),
        })
        heartbeat_timer = threading.Timer(15.0, _send_heartbeat)
        heartbeat_timer.daemon = True
        heartbeat_timer.start()

    def _cancel_heartbeat() -> None:
        nonlocal heartbeat_timer
        if heartbeat_timer is not None:
            heartbeat_timer.cancel()
            heartbeat_timer = None

    def _compute_partial_and_post(
        metrics: Any,
        all_predictions: list[dict],
        batches_done: int,
        total_batches: int,
        start_time: float,
        cancelled: bool,
    ) -> None:
        """Compute current metrics and post a complete/cancelled event."""
        try:
            result = _extract_final_metrics(metrics, task_type, class_names)
        except Exception as exc:
            logger.warning("Metric compute on partial results failed: %s", exc)
            result = {}

        _post_event({
            "type": "complete",
            "run_id": run_id,
            "cancelled": cancelled,
            "batches_done": batches_done,
            "total_batches": total_batches,
            "progress": (batches_done / max(total_batches, 1)) * 100,
            "duration_secs": time.time() - start_time,
            "metrics": result.get("metrics", {}),
            "per_class": result.get("per_class", []),
            "confusion_matrix": result.get("confusion_matrix", []),
            "predictions": all_predictions[:10000],
        })

    try:
        # ── 1. Start heartbeat ───────────────────────────────────────────────
        _send_heartbeat()

        # ── 2. Load model ────────────────────────────────────────────────────
        model = _load_model_for_inference(model_path, model_format, device)
        is_onnx = model_format == "onnx"

        # ── 3. Detect input size ─────────────────────────────────────────────
        input_size = _infer_input_size(model_path, model_format)

        # ── 4. Build DataLoader ──────────────────────────────────────────────
        loader = _build_dataset_loader(
            dataset_id=dataset_id,
            dataset_root_path=dataset_root_path,
            dataset_format=dataset_format,
            task_type=task_type,
            batch_size=batch_size,
            class_names=class_names,
            input_size=input_size,
        )
        total_batches = len(loader)

        # ── 5. Build metrics ─────────────────────────────────────────────────
        num_classes = max(len(class_names), 2)
        metrics = _build_metrics(task_type, num_classes, device)

        # ── 6. Initialize tracking state ─────────────────────────────────────
        start_time = time.time()
        batches_done = 0
        all_predictions: list[dict] = []
        live_accuracy_correct = 0
        live_accuracy_total = 0
        max_predictions = 10000
        sample_index_offset = 0

        # For ONNX: determine input name
        onnx_input_name: str | None = None
        if is_onnx:
            try:
                onnx_input_name = model.get_inputs()[0].name
            except Exception:
                onnx_input_name = "input"

        # ── 7. Inference loop ─────────────────────────────────────────────────
        with torch.no_grad():
            for batch_idx, batch in enumerate(loader):

                # Cancel check between every batch (BENCH-01)
                if cancel_event.is_set():
                    _compute_partial_and_post(
                        metrics=metrics,
                        all_predictions=all_predictions,
                        batches_done=batches_done,
                        total_batches=total_batches,
                        start_time=start_time,
                        cancelled=True,
                    )
                    return

                # Unpack batch (detection has list targets, classification has tensor)
                images, targets = batch

                # ── Forward pass ──────────────────────────────────────────────
                if is_onnx:
                    import numpy as np
                    images_np = images.numpy()
                    output_raw = model.run(None, {onnx_input_name: images_np})
                else:
                    images_device = images.to(device)
                    output_raw = model(images_device)

                # ── Postprocess ───────────────────────────────────────────────
                output = _postprocess_output(output_raw, task_type, model_format)

                # ── Update metrics ────────────────────────────────────────────
                if task_type == "classification":
                    targets_device = targets.to(device) if isinstance(targets, torch.Tensor) else targets
                    output_device = output.to(device) if isinstance(output, torch.Tensor) else output
                    metrics.update(output_device, targets_device)

                    # Live accuracy tracking (lightweight — no full compute)
                    preds_argmax = output.argmax(dim=-1)
                    if isinstance(targets, torch.Tensor):
                        correct = (preds_argmax == targets).sum().item()
                        batch_size_actual = len(targets)
                    else:
                        correct = 0
                        batch_size_actual = 1
                    live_accuracy_correct += correct
                    live_accuracy_total += batch_size_actual

                    # Per-sample predictions (capped at max_predictions)
                    if len(all_predictions) < max_predictions:
                        for i in range(len(preds_argmax)):
                            if len(all_predictions) >= max_predictions:
                                break
                            true_label = targets[i].item() if isinstance(targets, torch.Tensor) else 0
                            pred_label = preds_argmax[i].item()
                            confidence = output[i, pred_label].item()
                            all_predictions.append({
                                "sample_index": sample_index_offset + i,
                                "true_class": true_label,
                                "pred_class": pred_label,
                                "confidence": round(float(confidence), 4),
                            })

                else:
                    # Detection: targets is already list[dict] from _collate_detection
                    if isinstance(targets, torch.Tensor):
                        # Fallback if collate didn't fire: wrap as empty targets
                        targets_list = [{"boxes": torch.zeros((0, 4)), "labels": torch.zeros(0, dtype=torch.long)}
                                        for _ in range(images.shape[0])]
                    else:
                        targets_list = targets

                    metrics["map_metric"].update(output, targets_list)
                    if metrics["iou_metric"] is not None:
                        metrics["iou_metric"].update(output, targets_list)

                batches_done += 1
                sample_index_offset += images.shape[0] if isinstance(images, torch.Tensor) else batch_size

                # ── Progress event ────────────────────────────────────────────
                elapsed = max(time.time() - start_time, 1e-6)
                eta = (elapsed / batches_done) * (total_batches - batches_done) if batches_done < total_batches else 0.0
                live_acc = live_accuracy_correct / max(live_accuracy_total, 1)

                _post_event({
                    "type": "progress",
                    "run_id": run_id,
                    "batches_done": batches_done,
                    "total_batches": total_batches,
                    "progress": batches_done / max(total_batches, 1) * 100,
                    "eta_seconds": round(eta, 1),
                    "samples_per_sec": round((batches_done * batch_size) / elapsed, 2),
                    "gpu_memory_mb": _get_gpu_memory_mb(),
                    "cpu_percent": _get_cpu_percent(),
                    "ram_mb": round(_get_ram_mb(), 1),
                    "live_metrics": {
                        "accuracy": round(live_acc, 4),
                    },
                })

        # ── 8. Final metrics.compute() — called ONCE at end (Pitfall 3) ──────
        result = _extract_final_metrics(metrics, task_type, class_names)

        # ── 9. Post complete event ────────────────────────────────────────────
        _post_event({
            "type": "complete",
            "run_id": run_id,
            "cancelled": False,
            "batches_done": batches_done,
            "total_batches": total_batches,
            "progress": 100.0,
            "duration_secs": round(time.time() - start_time, 2),
            "metrics": result.get("metrics", {}),
            "per_class": result.get("per_class", []),
            "confusion_matrix": result.get("confusion_matrix", []),
            "predictions": all_predictions,
        })

    except Exception as exc:
        logger.exception("Inference worker error for run %s: %s", run_id, exc)
        _post_event({
            "type": "error",
            "run_id": run_id,
            "error": str(exc),
        })

    finally:
        # Always stop heartbeat timer — even on error or cancellation
        _cancel_heartbeat()


# ---------------------------------------------------------------------------
# Final metrics extraction helper
# ---------------------------------------------------------------------------


def _extract_final_metrics(
    metrics: Any,
    task_type: str,
    class_names: list[str],
) -> dict:
    """Compute and format final metrics from torchmetrics objects.

    Args:
        metrics:     Either a MetricCollection (classification) or
                     dict with 'map_metric'/'iou_metric' (detection).
        task_type:   'classification' or 'detection'.
        class_names: Ordered list of class names.

    Returns dict with keys:
        metrics       - scalar metrics dict
        per_class     - list of {class_name, class_index, precision, recall, f1}
        confusion_matrix - list[list[int]] (classification only)
    """
    if task_type == "classification":
        computed = metrics.compute()

        accuracy = computed.get("accuracy", torch.tensor(0.0)).item()
        precision = computed.get("precision", torch.tensor(0.0)).item()
        recall = computed.get("recall", torch.tensor(0.0)).item()
        f1 = computed.get("f1", torch.tensor(0.0)).item()

        # Per-class tensors
        pc_precision = computed.get("per_class_precision", torch.zeros(len(class_names)))
        pc_recall = computed.get("per_class_recall", torch.zeros(len(class_names)))
        pc_f1 = computed.get("per_class_f1", torch.zeros(len(class_names)))

        pc_precision_list = pc_precision.tolist() if isinstance(pc_precision, torch.Tensor) else []
        pc_recall_list = pc_recall.tolist() if isinstance(pc_recall, torch.Tensor) else []
        pc_f1_list = pc_f1.tolist() if isinstance(pc_f1, torch.Tensor) else []

        # Confusion matrix
        cm_tensor = computed.get("confusion_matrix", None)
        confusion_matrix_list: list[list[int]] = []
        if cm_tensor is not None and isinstance(cm_tensor, torch.Tensor):
            confusion_matrix_list = cm_tensor.tolist()

        # Build per-class breakdown
        per_class = []
        for idx, name in enumerate(class_names):
            entry: dict = {
                "class_name": name,
                "class_index": idx,
                "precision": round(float(pc_precision_list[idx]), 4) if idx < len(pc_precision_list) else 0.0,
                "recall": round(float(pc_recall_list[idx]), 4) if idx < len(pc_recall_list) else 0.0,
                "f1": round(float(pc_f1_list[idx]), 4) if idx < len(pc_f1_list) else 0.0,
            }
            # Support from confusion matrix diagonal
            if confusion_matrix_list and idx < len(confusion_matrix_list):
                row = confusion_matrix_list[idx]
                entry["support"] = int(sum(row)) if row else 0
            else:
                entry["support"] = 0
            per_class.append(entry)

        return {
            "metrics": {
                "accuracy": round(float(accuracy), 4),
                "precision": round(float(precision), 4),
                "recall": round(float(recall), 4),
                "f1": round(float(f1), 4),
            },
            "per_class": per_class,
            "confusion_matrix": confusion_matrix_list,
        }

    elif task_type == "detection":
        map_result = metrics["map_metric"].compute()

        map_val = map_result.get("map", torch.tensor(0.0)).item()
        map_50 = map_result.get("map_50", torch.tensor(0.0)).item()
        map_75 = map_result.get("map_75", torch.tensor(0.0)).item()
        mar_100 = map_result.get("mar_100", torch.tensor(0.0)).item()

        # Compute mean IoU
        mean_iou = 0.0
        if metrics.get("iou_metric") is not None:
            try:
                iou_result = metrics["iou_metric"].compute()
                iou_val = iou_result.get("iou", torch.tensor(0.0))
                if isinstance(iou_val, torch.Tensor):
                    mean_iou = iou_val.mean().item()
                else:
                    mean_iou = float(iou_val)
            except Exception as exc:
                logger.warning("IoU metric compute failed: %s", exc)
                # Fallback: compute from ious key in map_result
                ious = map_result.get("ious", {})
                if isinstance(ious, dict) and ious:
                    all_iou_vals: list[float] = []
                    for iou_tensor in ious.values():
                        if isinstance(iou_tensor, torch.Tensor):
                            all_iou_vals.extend(iou_tensor.tolist())
                    mean_iou = sum(all_iou_vals) / max(len(all_iou_vals), 1)
        else:
            # Compute from ious key in map_result
            ious = map_result.get("ious", {})
            if isinstance(ious, dict) and ious:
                all_iou_vals = []
                for iou_tensor in ious.values():
                    if isinstance(iou_tensor, torch.Tensor):
                        all_iou_vals.extend(iou_tensor.tolist())
                mean_iou = sum(all_iou_vals) / max(len(all_iou_vals), 1) if all_iou_vals else 0.0

        return {
            "metrics": {
                "map": round(float(map_val), 4),
                "map_50": round(float(map_50), 4),
                "map_75": round(float(map_75), 4),
                "mar_100": round(float(mar_100), 4),
                "mean_iou": round(float(mean_iou), 4),
            },
            "per_class": [],
            "confusion_matrix": [],
        }

    else:
        return {"metrics": {}, "per_class": [], "confusion_matrix": []}
