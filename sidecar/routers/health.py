"""Health check endpoints for the VisionForge sidecar."""

import asyncio
import json
import os
import time

from fastapi import APIRouter
from sse_starlette.sse import EventSourceResponse

router = APIRouter(tags=["health"])

_start_time = time.time()


@router.get("/health")
async def health_check():
    """Basic health check endpoint."""
    return {"status": "ok", "timestamp": time.time()}


@router.post("/shutdown")
async def shutdown():
    """Graceful shutdown — allows the Rust restart command to cleanly stop uvicorn.

    Sends a response, then exits after a short delay so the HTTP response
    is flushed before the process terminates.
    """
    asyncio.get_event_loop().call_later(0.5, lambda: os._exit(0))
    return {"status": "shutting_down"}


@router.get("/health/stream")
async def health_stream():
    """Server-Sent Events health stream — sends periodic pings to connected clients."""

    async def event_generator():
        try:
            while True:
                uptime = time.time() - _start_time
                payload = json.dumps(
                    {
                        "status": "ok",
                        "timestamp": time.time(),
                        "uptime": round(uptime, 2),
                    }
                )
                yield {"event": "health", "data": payload}
                await asyncio.sleep(2)
        except asyncio.CancelledError:
            # Client disconnected cleanly
            pass

    return EventSourceResponse(event_generator())
