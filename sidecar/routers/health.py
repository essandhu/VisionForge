"""Health check endpoints for the VisionForge sidecar."""

import asyncio
import json
import time

from fastapi import APIRouter
from sse_starlette.sse import EventSourceResponse

router = APIRouter(tags=["health"])

_start_time = time.time()


@router.get("/health")
async def health_check():
    """Basic health check endpoint."""
    return {"status": "ok", "timestamp": time.time()}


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
