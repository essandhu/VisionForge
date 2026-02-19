"""Models router — exposes the model inspection endpoint for VisionForge sidecar."""

import os

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from sidecar.services.model_inspector import inspect_model_file

router = APIRouter(prefix="/models", tags=["models"])

_SUPPORTED_EXTENSIONS = {".pt", ".pth", ".onnx", ".safetensors"}


class InspectRequest(BaseModel):
    """Request body for POST /models/inspect."""

    file_path: str


@router.post("/inspect")
async def inspect_model(request: InspectRequest):
    """Inspect a local model file and return its metadata.

    Accepts a JSON body with ``file_path`` pointing to a local .pt, .pth,
    .onnx, or .safetensors file. Returns the unified metadata dict produced
    by :func:`sidecar.services.model_inspector.inspect_model_file`.

    Returns HTTP 422 with a descriptive error on any failure.
    """
    file_path = request.file_path

    # Validate the file exists
    if not os.path.isfile(file_path):
        return JSONResponse(
            status_code=422,
            content={"error": f"File not found: {file_path}"},
        )

    # Validate the file extension
    ext = os.path.splitext(file_path)[1].lower()
    if ext not in _SUPPORTED_EXTENSIONS:
        return JSONResponse(
            status_code=422,
            content={
                "error": (
                    f"Unsupported file extension '{ext}'. "
                    f"Supported: {', '.join(sorted(_SUPPORTED_EXTENSIONS))}"
                )
            },
        )

    try:
        metadata = inspect_model_file(file_path)
        return metadata
    except ValueError as exc:
        return JSONResponse(status_code=422, content={"error": str(exc)})
    except Exception as exc:
        return JSONResponse(
            status_code=422,
            content={"error": f"Unexpected inspection error: {exc}"},
        )
