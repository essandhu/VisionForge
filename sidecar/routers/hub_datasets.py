"""HuggingFace Datasets Hub search, info, and download endpoints for VisionForge."""

import asyncio
import json
import threading
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

router = APIRouter(prefix="/hub/datasets", tags=["hub-datasets"])

# ---------------------------------------------------------------------------
# Module-level state
# ---------------------------------------------------------------------------

# Active download progress queues keyed by job_id — cleaned up on completion/error
_download_jobs: dict[str, asyncio.Queue] = {}

# Cached loaded Dataset objects keyed by job_id (for post-processing)
_download_datasets: dict[str, Any] = {}

# ---------------------------------------------------------------------------
# Request/response models
# ---------------------------------------------------------------------------


class DatasetDownloadRequest(BaseModel):
    repo_id: str
    split: str
    config: str | None = None


# ---------------------------------------------------------------------------
# Format detection helper
# ---------------------------------------------------------------------------


def _detect_format(features: dict | None) -> str:
    """Inspect a features dict to infer the annotation format.

    Rules (applied in order):
    - "image" + "objects" with nested "bbox" → "coco"
    - "image" + "label" (or "labels") → "imagenet"
    - Otherwise → "huggingface" (generic)
    """
    if not features:
        return "huggingface"

    feature_keys = set(features.keys())

    # COCO: image + objects with bbox
    if "image" in feature_keys and "objects" in feature_keys:
        objects_val = features.get("objects", {})
        if isinstance(objects_val, dict):
            sub_keys = set(objects_val.keys())
            if "bbox" in sub_keys or "bboxes" in sub_keys:
                return "coco"

    # ImageNet: image + label(s)
    if "image" in feature_keys and ("label" in feature_keys or "labels" in feature_keys):
        return "imagenet"

    return "huggingface"


# ---------------------------------------------------------------------------
# Background download worker
# ---------------------------------------------------------------------------


def _run_dataset_download(
    repo_id: str,
    split: str,
    config: str | None,
    job_id: str,
    loop: asyncio.AbstractEventLoop,
    queue: asyncio.Queue,
) -> None:
    """Download a dataset from HuggingFace Hub in a background thread.

    MUST run in a thread (not async) — datasets.load_dataset() uses synchronous
    requests internally and would block the event loop if called in an async
    context (Research Pitfall 4).
    """
    try:
        import datasets as hf_datasets  # type: ignore

        # Post a "downloading" status to indicate the thread has started
        asyncio.run_coroutine_threadsafe(
            queue.put(
                {
                    "type": "progress",
                    "job_id": job_id,
                    "status": "downloading",
                    "progress": 0.0,
                    "message": f"Starting download of {repo_id}...",
                }
            ),
            loop,
        )

        # Load dataset — this downloads and caches the data
        load_kwargs: dict[str, Any] = {"split": split, "trust_remote_code": False}
        if config:
            load_kwargs["name"] = config

        # Heartbeat — sends a keep-alive event every 15s so the browser SSE
        # connection doesn't time out during the blocking load_dataset() call.
        _heartbeat_stop = threading.Event()

        def _send_heartbeat():
            if _heartbeat_stop.is_set():
                return
            asyncio.run_coroutine_threadsafe(
                queue.put({
                    "type": "heartbeat",
                    "job_id": job_id,
                    "status": "downloading",
                    "message": f"Downloading {repo_id}...",
                }),
                loop,
            )
            # Re-schedule until stopped
            if not _heartbeat_stop.is_set():
                threading.Timer(15.0, _send_heartbeat).start()

        # Start first heartbeat in 15s
        _heartbeat_timer = threading.Timer(15.0, _send_heartbeat)
        _heartbeat_timer.start()

        try:
            dataset = hf_datasets.load_dataset(repo_id, **load_kwargs)
        finally:
            _heartbeat_stop.set()
            _heartbeat_timer.cancel()

        # Store the dataset for potential future use
        _download_datasets[job_id] = dataset

        # Post a processing event
        asyncio.run_coroutine_threadsafe(
            queue.put(
                {
                    "type": "progress",
                    "job_id": job_id,
                    "status": "processing",
                    "progress": 90.0,
                    "message": "Processing downloaded data...",
                }
            ),
            loop,
        )

        # Determine root path from the HuggingFace cache
        root_path = _resolve_dataset_root(repo_id, dataset)

        # Detect annotation format from dataset features
        features_dict: dict | None = None
        if hasattr(dataset, "features") and dataset.features:
            try:
                features_dict = {k: str(v) for k, v in dataset.features.items()}
            except Exception:
                features_dict = None

        detected_format = _detect_format(
            dataset.features if hasattr(dataset, "features") else None
        )

        asyncio.run_coroutine_threadsafe(
            queue.put(
                {
                    "type": "complete",
                    "job_id": job_id,
                    "status": "complete",
                    "root_path": root_path,
                    "detected_format": detected_format,
                    "message": "Download complete",
                }
            ),
            loop,
        )

    except Exception as exc:
        asyncio.run_coroutine_threadsafe(
            queue.put(
                {
                    "type": "error",
                    "job_id": job_id,
                    "status": "error",
                    "error": str(exc),
                    "message": str(exc),
                }
            ),
            loop,
        )


def _resolve_dataset_root(repo_id: str, dataset: Any) -> str:
    """Resolve the local cache root directory for a downloaded dataset.

    Tries to use cache_files on the dataset object first (most accurate),
    then falls back to the standard HuggingFace cache directory pattern.
    """
    # Primary: extract from dataset cache files
    try:
        if hasattr(dataset, "cache_files") and dataset.cache_files:
            first_file = dataset.cache_files[0]
            filename = first_file.get("filename", "") if isinstance(first_file, dict) else str(first_file)
            if filename:
                cache_path = Path(filename)
                # Navigate up to find the dataset root (typically 4-5 levels up from the arrow file)
                # .../datasets/{dataset_name}/{config}/{split}/{hash}.arrow
                # We want to return the path at the dataset name level
                parts = cache_path.parts
                # Find the "datasets" component and return its parent + dataset name
                for i, part in enumerate(parts):
                    if part == "datasets" and i + 1 < len(parts):
                        return str(Path(*parts[: i + 2]))
                # Fallback: return parent directory of the cache file's parent
                return str(cache_path.parent.parent.parent)
    except Exception:
        pass

    # Fallback: standard HuggingFace cache directory
    hf_cache = Path.home() / ".cache" / "huggingface" / "datasets"
    # Sanitize repo_id to match HF directory naming
    repo_sanitized = repo_id.replace("/", "___")
    candidate = hf_cache / repo_sanitized
    if candidate.exists():
        return str(candidate)
    return str(hf_cache / repo_id.split("/")[-1])


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@router.get("/search")
async def search_datasets(
    query: str,
    task: str | None = None,
    limit: int = 20,
):
    """Search HuggingFace Hub for datasets.

    Returns datasets sorted by downloads (most popular first).
    Does NOT use the deprecated DatasetFilter class — uses keyword args directly.
    """
    try:
        from huggingface_hub import HfApi  # type: ignore
        from huggingface_hub.utils import HfHubHTTPError  # type: ignore
    except ImportError as exc:
        return {"error": f"huggingface_hub not available: {exc}"}

    try:
        api = HfApi()

        filter_args: dict[str, Any] = {}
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
            results.append(
                {
                    "id": ds.id,
                    "author": getattr(ds, "author", None),
                    "downloads": getattr(ds, "downloads", 0) or 0,
                    "tags": list(ds.tags) if hasattr(ds, "tags") and ds.tags else [],
                    "task_categories": [
                        t for t in (list(ds.tags) if hasattr(ds, "tags") and ds.tags else [])
                        if t.startswith("task_categories:")
                    ],
                    "last_modified": (
                        ds.lastModified.isoformat()
                        if hasattr(ds, "lastModified") and ds.lastModified
                        else None
                    ),
                }
            )

        return results

    except HfHubHTTPError as exc:
        from fastapi import HTTPException

        raise HTTPException(
            status_code=502,
            detail=f"HuggingFace Hub request failed: {exc}",
        )


@router.get("/{repo_id:path}/info")
async def get_dataset_info(repo_id: str):
    """Get dataset metadata without downloading the full dataset.

    Uses datasets.load_dataset_builder() to inspect available configs and splits.
    Returns description, features, configs, splits, and detected annotation format.
    """
    try:
        import datasets as hf_datasets  # type: ignore
    except ImportError as exc:
        return {"error": f"datasets library not available: {exc}"}

    try:
        # Get available configs
        try:
            configs = hf_datasets.get_dataset_config_names(repo_id, trust_remote_code=False)
        except Exception:
            configs = ["default"]

        # Use the first config (or default) to get split info
        config_to_use = configs[0] if configs else None

        # Get available splits
        splits_info: list[dict] = []
        try:
            builder = hf_datasets.load_dataset_builder(
                repo_id,
                name=config_to_use,
                trust_remote_code=False,
            )
            if builder.info.splits:
                for split_name, split_info in builder.info.splits.items():
                    splits_info.append(
                        {
                            "name": split_name,
                            "num_examples": getattr(split_info, "num_examples", None),
                        }
                    )
            elif builder.info.features:
                # We have features but no splits — list known defaults
                splits_info = [{"name": "train", "num_examples": None}]

            # Extract features
            features_raw = None
            if builder.info.features:
                try:
                    features_raw = {k: str(v) for k, v in builder.info.features.items()}
                except Exception:
                    features_raw = None

            description = getattr(builder.info, "description", None) or None

        except Exception:
            # Some datasets fail to load builder without downloading
            features_raw = None
            description = None
            # Fallback: try get_dataset_split_names
            try:
                split_names = hf_datasets.get_dataset_split_names(
                    repo_id, config_name=config_to_use, trust_remote_code=False
                )
                splits_info = [{"name": s, "num_examples": None} for s in split_names]
            except Exception:
                splits_info = [{"name": "train", "num_examples": None}]

        detected_format = _detect_format(features_raw)

        return {
            "repo_id": repo_id,
            "description": description,
            "features": features_raw,
            "configs": configs if configs else ["default"],
            "splits": splits_info,
            "detected_format": detected_format,
        }

    except Exception as exc:
        from fastapi import HTTPException

        raise HTTPException(
            status_code=500,
            detail=f"Failed to inspect dataset {repo_id}: {exc}",
        )


@router.post("/download")
async def start_dataset_download(body: DatasetDownloadRequest):
    """Start a background dataset download from HuggingFace Hub.

    Returns a job_id immediately. The client then streams progress via
    GET /hub/datasets/download/{job_id}/stream.
    """
    job_id = str(uuid.uuid4())
    loop = asyncio.get_event_loop()
    queue: asyncio.Queue = asyncio.Queue()

    _download_jobs[job_id] = queue

    thread = threading.Thread(
        target=_run_dataset_download,
        args=(body.repo_id, body.split, body.config, job_id, loop, queue),
        daemon=True,
    )
    thread.start()

    return {"job_id": job_id}


@router.get("/download/{job_id}/stream")
async def stream_dataset_download_progress(job_id: str):
    """SSE stream of dataset download progress events for a given job_id.

    Events: progress | complete | error

    Closes the stream on complete or error, cleaning up the queue.
    Timeout: 300 seconds waiting for any single queue event.
    """
    from fastapi import HTTPException

    if job_id not in _download_jobs:
        raise HTTPException(status_code=404, detail=f"Download job not found: {job_id}")

    queue = _download_jobs[job_id]

    async def event_generator():
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=300.0)
                except asyncio.TimeoutError:
                    timeout_event = {
                        "type": "error",
                        "job_id": job_id,
                        "error": "Download timed out after 300 seconds",
                    }
                    yield {"event": "error", "data": json.dumps(timeout_event)}
                    _download_jobs.pop(job_id, None)
                    return

                event_type = event.get("type", "progress")
                yield {"event": event_type, "data": json.dumps(event)}

                if event_type in ("complete", "error"):
                    _download_jobs.pop(job_id, None)
                    return

        except asyncio.CancelledError:
            # Client disconnected cleanly
            _download_jobs.pop(job_id, None)

    return EventSourceResponse(event_generator())
