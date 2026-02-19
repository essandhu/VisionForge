"""HuggingFace Hub search and download endpoints for VisionForge."""

import asyncio
import json
import threading
import uuid

from fastapi import APIRouter
from pydantic import BaseModel
from sse_starlette.sse import EventSourceResponse

router = APIRouter(prefix="/hub", tags=["hub"])

# ---------------------------------------------------------------------------
# Module-level state
# ---------------------------------------------------------------------------

# Active download queues keyed by job_id — cleaned up on completion/error
_download_queues: dict[str, asyncio.Queue] = {}

# ---------------------------------------------------------------------------
# Request/response models
# ---------------------------------------------------------------------------


class DownloadRequest(BaseModel):
    repo_id: str
    filename: str


# ---------------------------------------------------------------------------
# Progress reporter — custom tqdm subclass that posts to asyncio queue
# ---------------------------------------------------------------------------


def _make_progress_reporter(job_id: str, loop: asyncio.AbstractEventLoop, queue: asyncio.Queue):
    """Return a tqdm-compatible class that posts progress events to the queue.

    Per Research Pattern 5: tqdm_class on hf_hub_download must be a callable
    that returns a tqdm-like instance. We subclass the HF tqdm to keep all
    the existing internals intact while intercepting update().
    """
    try:
        from huggingface_hub.utils import tqdm as hf_tqdm  # type: ignore
    except ImportError:
        from tqdm.auto import tqdm as hf_tqdm  # type: ignore

    class _ProgressReporter(hf_tqdm):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.disable = False  # Force enable — tqdm disables in non-TTY (sidecar has no TTY)
            self._job_id = job_id
            self._loop = loop
            self._queue = queue

        def update(self, n=1):
            super().update(n)
            if self._queue and self._loop and self.total:
                progress = min(1.0, self.n / self.total)
                asyncio.run_coroutine_threadsafe(
                    self._queue.put(
                        {
                            "type": "progress",
                            "job_id": self._job_id,
                            "progress": round(progress * 100, 1),
                            "downloaded_bytes": self.n,
                            "total_bytes": self.total,
                        }
                    ),
                    self._loop,
                )

    return _ProgressReporter


# ---------------------------------------------------------------------------
# Background download worker
# ---------------------------------------------------------------------------


def _run_download(
    repo_id: str,
    filename: str,
    job_id: str,
    loop: asyncio.AbstractEventLoop,
    queue: asyncio.Queue,
) -> None:
    """Download a file from HF Hub in a background thread.

    MUST run in a thread (not async) — hf_hub_download() uses synchronous
    requests under the hood and would block the event loop if awaited.
    (Research Pitfall 4)
    """
    try:
        from huggingface_hub import hf_hub_download  # type: ignore

        progress_cls = _make_progress_reporter(job_id, loop, queue)
        tqdm_cls = lambda *a, **kw: progress_cls(*a, **kw)  # noqa: E731

        local_path = hf_hub_download(
            repo_id=repo_id,
            filename=filename,
            tqdm_class=tqdm_cls,
        )

        asyncio.run_coroutine_threadsafe(
            queue.put(
                {
                    "type": "complete",
                    "job_id": job_id,
                    "path": str(local_path),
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
                    "message": str(exc),
                }
            ),
            loop,
        )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@router.get("/search")
async def search_hub(query: str, library: str | None = None, limit: int = 20):
    """Search HuggingFace Hub for models.

    Returns models sorted by downloads (most popular first).
    Does NOT use the deprecated ModelFilter class — uses keyword args directly
    per Research State of the Art.
    """
    try:
        from huggingface_hub import HfApi  # type: ignore
        from huggingface_hub.utils import HfHubHTTPError  # type: ignore
    except ImportError as exc:
        return {"error": f"huggingface_hub not available: {exc}"}

    try:
        api = HfApi()

        filter_args = {}
        if library:
            filter_args["filter"] = [library]

        models = api.list_models(
            search=query,
            sort="downloads",
            direction=-1,
            limit=limit,
            full=True,
            **filter_args,
        )

        results = []
        for model in models:
            files = []
            if hasattr(model, "siblings") and model.siblings:
                for sibling in model.siblings:
                    files.append(
                        {
                            "name": sibling.rfilename,
                            "size": getattr(sibling, "size", None),
                        }
                    )

            results.append(
                {
                    "id": model.modelId or model.id,
                    "author": getattr(model, "author", None),
                    "downloads": getattr(model, "downloads", 0) or 0,
                    "likes": getattr(model, "likes", 0) or 0,
                    "pipeline_tag": getattr(model, "pipeline_tag", None),
                    "tags": list(model.tags) if hasattr(model, "tags") and model.tags else [],
                    "library_name": getattr(model, "library_name", None),
                    "last_modified": (
                        model.lastModified.isoformat()
                        if hasattr(model, "lastModified") and model.lastModified
                        else None
                    ),
                    "files": files,
                }
            )

        return results

    except HfHubHTTPError as exc:
        from fastapi import HTTPException

        raise HTTPException(
            status_code=502,
            detail=f"HuggingFace Hub request failed: {exc}",
        )


@router.get("/models/{repo_id:path}/files")
async def get_model_files(repo_id: str):
    """Fetch file list with sizes for a specific model using model_info().

    list_models() never populates sibling.size. model_info() with
    files_metadata=True is the only way to get actual file sizes from HF Hub.
    """
    try:
        from huggingface_hub import HfApi
        from huggingface_hub.utils import HfHubHTTPError
    except ImportError as exc:
        return {"error": f"huggingface_hub not available: {exc}"}

    try:
        api = HfApi()
        info = api.model_info(repo_id, files_metadata=True)

        files = []
        if info.siblings:
            for sibling in info.siblings:
                files.append({
                    "name": sibling.rfilename,
                    "size": sibling.size,  # Now populated thanks to files_metadata=True
                })

        return files

    except HfHubHTTPError as exc:
        from fastapi import HTTPException
        raise HTTPException(
            status_code=502,
            detail=f"HuggingFace Hub request failed: {exc}",
        )
    except Exception as exc:
        from fastapi import HTTPException
        raise HTTPException(
            status_code=404,
            detail=f"Model not found: {repo_id} — {exc}",
        )


@router.post("/download")
async def start_download(body: DownloadRequest):
    """Start a background download from HuggingFace Hub.

    Returns a job_id immediately. The client then streams progress via
    GET /hub/download/{job_id}/stream.

    Downloads to the HF default cache directory (~/.cache/huggingface/hub/).
    """
    job_id = str(uuid.uuid4())
    loop = asyncio.get_event_loop()
    queue: asyncio.Queue = asyncio.Queue()

    _download_queues[job_id] = queue

    thread = threading.Thread(
        target=_run_download,
        args=(body.repo_id, body.filename, job_id, loop, queue),
        daemon=True,
    )
    thread.start()

    return {"job_id": job_id}


@router.get("/download/{job_id}/stream")
async def stream_download_progress(job_id: str):
    """SSE stream of download progress events for a given job_id.

    Events: progress | complete | error

    Closes the stream on complete or error, cleaning up the queue.
    Timeout: 300 seconds waiting for any single queue event.
    """
    from fastapi import HTTPException

    if job_id not in _download_queues:
        raise HTTPException(status_code=404, detail=f"Download job not found: {job_id}")

    queue = _download_queues[job_id]

    async def event_generator():
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=300.0)
                except asyncio.TimeoutError:
                    timeout_event = {
                        "type": "error",
                        "job_id": job_id,
                        "message": "Download timed out after 300 seconds",
                    }
                    yield {"event": "error", "data": json.dumps(timeout_event)}
                    _download_queues.pop(job_id, None)
                    return

                event_type = event.get("type", "progress")
                yield {"event": event_type, "data": json.dumps(event)}

                if event_type in ("complete", "error"):
                    _download_queues.pop(job_id, None)
                    return

        except asyncio.CancelledError:
            # Client disconnected cleanly
            _download_queues.pop(job_id, None)

    return EventSourceResponse(event_generator())
