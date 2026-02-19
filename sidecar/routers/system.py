"""System info and diagnostics endpoints for the VisionForge sidecar."""

import time

from fastapi import APIRouter, Query

from sidecar.services.gpu_detector import detect_compute_device, _clear_cache

router = APIRouter(tags=["system"])


@router.get("/info")
async def system_info(refresh: bool = Query(False, description="Force re-detection of hardware")):
    """
    Return full hardware info: GPU, CPU, RAM, and library versions.

    Pass ``?refresh=true`` to bypass the cache and re-detect hardware.
    This is useful after driver updates or when switching between hardware
    configurations.
    """
    if refresh:
        _clear_cache()

    return detect_compute_device()


@router.get("/ping")
async def ping():
    """
    End-to-end IPC test endpoint.

    React UI -> Tauri IPC -> Python sidecar -> response.
    A successful response confirms the full communication stack is healthy.
    """
    return {"pong": True, "timestamp": time.time()}
